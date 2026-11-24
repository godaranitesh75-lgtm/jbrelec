import type { DeliveryStatus, OrderStatus } from '@prisma/client';
import { Router } from 'express';
import type { AuthenticatedRequest } from '../types.js';
import { prisma } from '../libs/prisma.js';
import { authenticate } from '../middleware/auth.js';
import { createAudit } from '../services/audit.js';
import { io } from '../libs/socket.js';

export const deliveryRouter = Router();

deliveryRouter.use(authenticate);

const deliveryStatuses = ['UNASSIGNED', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ON_THE_WAY', 'ARRIVED', 'DELIVERED', 'FAILED', 'CANCELLED'] as const;
const orderStatusByDeliveryStatus: Partial<Record<DeliveryStatus, OrderStatus>> = {
  PICKED_UP: 'PICKED_UP',
  ON_THE_WAY: 'OUT_FOR_DELIVERY',
  ARRIVED: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
};
const allowedDeliveryTransitions: Record<DeliveryStatus, readonly DeliveryStatus[]> = {
  UNASSIGNED: ['ASSIGNED'],
  ASSIGNED: ['ACCEPTED', 'FAILED'],
  ACCEPTED: ['PICKED_UP', 'FAILED'],
  PICKED_UP: ['ON_THE_WAY', 'FAILED'],
  ON_THE_WAY: ['ARRIVED', 'DELIVERED', 'FAILED'],
  ARRIVED: ['ON_THE_WAY', 'DELIVERED', 'FAILED'],
  DELIVERED: [],
  FAILED: [],
  CANCELLED: [],
};

class DeliveryStatusConflict extends Error {}

function isDeliveryStatus(value: unknown): value is DeliveryStatus {
  return typeof value === 'string' && deliveryStatuses.includes(value as (typeof deliveryStatuses)[number]);
}

deliveryRouter.get('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ message: 'Unauthorized' });

    const delivery = await prisma.delivery.findUnique({
      where: { id: req.params.id },
      include: { order: true, assignedDeliveryBoy: true, locations: { orderBy: { recordedAt: 'asc' } } },
    });
    if (!delivery) return res.status(404).json({ message: 'Delivery not found' });

    const belongsToCustomer = user.role === 'CUSTOMER' && delivery.order.customerId === (await prisma.customerProfile.findUnique({ where: { userId: user.id } }))?.id;
    const belongsToDeliveryBoy = user.role === 'DELIVERY_BOY' && delivery.deliveryBoyId === (await prisma.deliveryBoyProfile.findUnique({ where: { userId: user.id } }))?.id;
    const hasAdminAccess = ['ADMIN', 'STAFF'].includes(user.role);

    if (!belongsToCustomer && !belongsToDeliveryBoy && !hasAdminAccess) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    return res.json(delivery);
  } catch (error) {
    next(error);
  }
});

deliveryRouter.post('/:id/accept', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'DELIVERY_BOY') return res.status(403).json({ message: 'Forbidden' });

    const deliveryBoy = await prisma.deliveryBoyProfile.findUnique({ where: { userId: user.id } });
    if (!deliveryBoy) return res.status(404).json({ message: 'Delivery boy profile not found' });

    const delivery = await prisma.delivery.findUnique({ where: { id: req.params.id } });
    if (!delivery || delivery.deliveryBoyId !== deliveryBoy.id) {
      return res.status(403).json({ message: 'Delivery not assigned to you' });
    }

    const updated = await prisma.delivery.update({
      where: { id: delivery.id },
      data: { status: 'ACCEPTED', assignedAt: new Date() },
    });

    io?.to(`order:${delivery.orderId}`).emit('deliveryStatusUpdated', {
      orderId: delivery.orderId,
      deliveryId: updated.id,
      status: updated.status,
    });

    await createAudit({ actorId: user.id, actorRole: user.role, action: 'ACCEPT_DELIVERY', entityType: 'Delivery', entityId: updated.id });
    return res.json(updated);
  } catch (error) {
    next(error);
  }
});

deliveryRouter.post('/:id/status', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ message: 'Unauthorized' });

    const status: unknown = req.body?.status;
    if (!isDeliveryStatus(status)) return res.status(400).json({ message: 'Invalid delivery status' });

    const delivery = await prisma.delivery.findUnique({ where: { id: req.params.id } });
    if (!delivery) return res.status(404).json({ message: 'Delivery not found' });

    const deliveryBoy = await prisma.deliveryBoyProfile.findUnique({ where: { userId: user.id } });
    const isAssignedDeliveryBoy = deliveryBoy?.id === delivery.deliveryBoyId;
    const canUpdate = isAssignedDeliveryBoy || ['ADMIN', 'STAFF'].includes(user.role);
    if (!canUpdate) return res.status(403).json({ message: 'Forbidden' });

    if (delivery.status === status) return res.json(delivery);
    if (!allowedDeliveryTransitions[delivery.status].includes(status)) {
      return res.status(400).json({ message: `Cannot change delivery status from ${delivery.status} to ${status}.` });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const deliveryUpdate = await tx.delivery.updateMany({
        where: { id: delivery.id, status: delivery.status },
        data: {
          status,
          updatedAt: new Date(),
          ...(status === 'PICKED_UP' ? { pickedUpAt: new Date() } : {}),
          ...(status === 'DELIVERED' ? { deliveredAt: new Date() } : {}),
        },
      });
      if (deliveryUpdate.count !== 1) {
        throw new DeliveryStatusConflict('Delivery status changed. Refresh and try again.');
      }

      const orderStatus = orderStatusByDeliveryStatus[status];
      if (orderStatus) {
        const order = await tx.order.findUnique({
          where: { id: delivery.orderId },
          include: { items: true },
        });
        if (!order || order.status === 'CANCELLED') {
          throw new DeliveryStatusConflict('A cancelled order cannot progress through delivery.');
        }

        await tx.order.update({
          where: { id: order.id },
          data: {
            status: orderStatus,
            statusHistory: {
              create: {
                status: orderStatus,
                changedById: user.id,
                note: `Delivery status changed to ${status}`,
              },
            },
          },
        });

        if (status === 'DELIVERED') {
          for (const item of order.items) {
            const inventoryUpdate = await tx.inventory.updateMany({
              where: { productId: item.productId, reserved: { gte: item.quantity } },
              data: { reserved: { decrement: item.quantity }, sold: { increment: item.quantity } },
            });
            if (inventoryUpdate.count !== 1) {
              throw new Error(`Reserved inventory for ${item.productId} could not be finalized.`);
            }
          }
        }
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          actorRole: user.role,
          action: 'UPDATE_DELIVERY_STATUS',
          entityType: 'Delivery',
          entityId: delivery.id,
          metadata: { status },
        },
      });

      const currentDelivery = await tx.delivery.findUnique({ where: { id: delivery.id } });
      if (!currentDelivery) throw new Error('Updated delivery could not be loaded.');
      return currentDelivery;
    });

    io?.to(`order:${delivery.orderId}`).emit('deliveryStatusUpdated', {
      orderId: delivery.orderId,
      deliveryId: updated.id,
      status: updated.status,
    });
    io?.to(`delivery:${delivery.id}`).emit('deliveryStatusUpdated', {
      orderId: delivery.orderId,
      deliveryId: updated.id,
      status: updated.status,
    });

    return res.json(updated);
  } catch (error) {
    if (error instanceof DeliveryStatusConflict) {
      return res.status(409).json({ message: error.message });
    }
    next(error);
  }
});

deliveryRouter.post('/:id/location', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'DELIVERY_BOY') return res.status(403).json({ message: 'Forbidden' });

    const deliveryBoy = await prisma.deliveryBoyProfile.findUnique({ where: { userId: user.id } });
    if (!deliveryBoy) return res.status(404).json({ message: 'Delivery boy profile not found' });

    const delivery = await prisma.delivery.findUnique({ where: { id: req.params.id } });
    if (!delivery || delivery.deliveryBoyId !== deliveryBoy.id) {
      return res.status(403).json({ message: 'Delivery not assigned to you' });
    }

    const { latitude, longitude, accuracy } = req.body;
    if (typeof latitude !== 'number' || typeof longitude !== 'number') {
      return res.status(400).json({ message: 'Invalid location payload' });
    }

    const created = await prisma.deliveryLocation.create({
      data: {
        deliveryId: delivery.id,
        deliveryBoyId: deliveryBoy.id,
        latitude,
        longitude,
        accuracy: accuracy ?? undefined,
      },
    });

    await prisma.deliveryBoyProfile.update({ where: { id: deliveryBoy.id }, data: { currentLatitude: latitude, currentLongitude: longitude, lastLocationAt: new Date() } });

    io?.to(`order:${delivery.orderId}`).emit('deliveryLocationUpdated', {
      orderId: delivery.orderId,
      deliveryId: delivery.id,
      location: created,
    });
    io?.to(`delivery:${delivery.id}`).emit('deliveryLocationUpdated', {
      orderId: delivery.orderId,
      deliveryId: delivery.id,
      location: created,
    });

    return res.status(201).json(created);
  } catch (error) {
    next(error);
  }
});

deliveryRouter.get('/:id/locations', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ message: 'Unauthorized' });

    const delivery = await prisma.delivery.findUnique({ where: { id: req.params.id }, include: { order: true } });
    if (!delivery) return res.status(404).json({ message: 'Delivery not found' });

    const customer = await prisma.customerProfile.findUnique({ where: { userId: user.id } });
    const deliveryBoy = await prisma.deliveryBoyProfile.findUnique({ where: { userId: user.id } });
    const hasAdminAccess = ['ADMIN', 'STAFF'].includes(user.role);
    const belongsToCustomer = customer?.id === delivery.order.customerId;
    const belongsToDeliveryBoy = deliveryBoy?.id === delivery.deliveryBoyId;

    if (!belongsToCustomer && !belongsToDeliveryBoy && !hasAdminAccess) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const locations = await prisma.deliveryLocation.findMany({ where: { deliveryId: delivery.id }, orderBy: { recordedAt: 'asc' } });
    return res.json(locations);
  } catch (error) {
    next(error);
  }
});


