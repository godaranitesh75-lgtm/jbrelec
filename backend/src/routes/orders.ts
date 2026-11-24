import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { AuthenticatedRequest } from '../types.js';
import { prisma } from '../libs/prisma.js';
import { authenticate } from '../middleware/auth.js';
import { validateOrderItems } from '../services/orderValidation.js';
import { clearProductCache } from './products.js';

export const orderRouter = Router();

orderRouter.use(authenticate);

const canCancelStatus = ['PENDING', 'CONFIRMED', 'PROCESSING'] as const;

class OrderRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

orderRouter.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ message: 'Unauthorized' });

    const body = req.body && typeof req.body === 'object'
      ? req.body as { shippingAddressId?: unknown; items?: unknown }
      : {};
    const items = validateOrderItems(body.items);
    if (typeof body.shippingAddressId !== 'string' || !body.shippingAddressId.trim() || !items) {
      return res.status(400).json({ message: 'Provide a shipping address and between 1 and 100 valid order items.' });
    }

    const customer = await prisma.customerProfile.findUnique({ where: { userId: user.id } });
    if (!customer) {
      return res.status(403).json({ message: 'A customer account is required to place an order.' });
    }

    const address = await prisma.address.findUnique({ where: { id: body.shippingAddressId } });
    if (!address || address.customerId !== customer.id) {
      return res.status(400).json({ message: 'Invalid shipping address' });
    }

    const productItems = await prisma.product.findMany({
      where: { id: { in: items.map((item) => item.productId) }, status: 'ACTIVE' },
      include: { inventory: true },
    });
    if (productItems.length !== items.length) {
      return res.status(400).json({ message: 'One or more products are unavailable.' });
    }

    const orderItems = items.map((item) => {
      const product = productItems.find((product) => product.id === item.productId);
      if (!product) {
        throw new OrderRequestError('One or more products are unavailable.', 400);
      }
      if (
        product.inventory?.available == null ||
        product.inventory.available < item.quantity ||
        product.stock < item.quantity
      ) {
        throw new OrderRequestError(`Insufficient stock for ${product.name}.`, 409);
      }
      const unitPrice = Number((product.salePrice ?? product.price).toFixed(2));
      return {
        product,
        quantity: Number(item.quantity),
        unitPrice,
        total: Number((item.quantity * unitPrice).toFixed(2)),
      };
    });

    const subtotal = Number(orderItems.reduce((sum, item) => sum + item.total, 0).toFixed(2));
    const tax = Number((subtotal * 0.12).toFixed(2));
    const deliveryFee = 49.0;
    const total = Number((subtotal + tax + deliveryFee).toFixed(2));
    const stockUpdateOrder = [...orderItems].sort((left, right) =>
      left.product.id.localeCompare(right.product.id)
    );

    const result = await prisma.$transaction(async (tx) => {
      for (const item of stockUpdateOrder) {
        const inventoryUpdate = await tx.inventory.updateMany({
          where: { productId: item.product.id, available: { gte: item.quantity } },
          data: { available: { decrement: item.quantity }, reserved: { increment: item.quantity } },
        });
        if (inventoryUpdate.count !== 1) {
          throw new OrderRequestError(`Insufficient stock for ${item.product.name}.`, 409);
        }

        const productUpdate = await tx.product.updateMany({
          where: { id: item.product.id, status: 'ACTIVE', stock: { gte: item.quantity } },
          data: { stock: { decrement: item.quantity } },
        });
        if (productUpdate.count !== 1) {
          throw new OrderRequestError(`${item.product.name} is no longer available.`, 409);
        }
      }

      const order = await tx.order.create({
        data: {
          orderNumber: `JBR-ORD-${randomUUID().toUpperCase()}`,
          customerId: customer.id,
          subtotal,
          tax,
          deliveryFee,
          total,
          shippingAddressId: address.id,
          items: {
            create: orderItems.map((item) => ({
              productId: item.product.id,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              total: item.total,
            })),
          },
          statusHistory: {
            create: {
              status: 'PENDING',
              changedById: user.id,
              note: 'Order placed by customer',
            },
          },
          payment: {
            create: {
              provider: 'MANUAL',
              amount: total,
              status: 'PENDING',
            },
          },
          delivery: {
            create: {
              status: 'UNASSIGNED',
              deliveryLocation: {
                city: address.city,
                state: address.state,
                postalCode: address.postalCode,
                latitude: address.latitude,
                longitude: address.longitude,
              },
            },
          },
        },
        include: { items: true, delivery: true, payment: true },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          actorRole: user.role,
          action: 'CREATE_ORDER',
          entityType: 'Order',
          entityId: order.id,
          metadata: { orderNumber: order.orderNumber },
        },
      });

      return order;
    });

    clearProductCache();
    return res.status(201).json(result);
  } catch (error) {
    if (error instanceof OrderRequestError) {
      return res.status(error.status).json({ message: error.message });
    }
    next(error);
  }
});

orderRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ message: 'Unauthorized' });

    const customer = await prisma.customerProfile.findUnique({ where: { userId: user.id } });
    if (!customer) return res.status(404).json({ message: 'Customer profile not found' });

    const orders = await prisma.order.findMany({ where: { customerId: customer.id }, include: { items: true, delivery: true }, orderBy: { createdAt: 'desc' } });
    return res.json(orders);
  } catch (error) {
    next(error);
  }
});

orderRouter.get('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ message: 'Unauthorized' });

    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: { items: { include: { product: true } }, shippingAddress: true, delivery: { include: { assignedDeliveryBoy: true } }, payment: true, refund: true, statusHistory: true },
    });
    if (!order) return res.status(404).json({ message: 'Order not found' });

    const customer = await prisma.customerProfile.findUnique({ where: { userId: user.id } });
    if (!customer || order.customerId !== customer.id) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    return res.json(order);
  } catch (error) {
    next(error);
  }
});

orderRouter.post('/:id/cancel', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ message: 'Unauthorized' });

    const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { items: { include: { product: { include: { inventory: true } } } }, delivery: true } });
    if (!order) return res.status(404).json({ message: 'Order not found' });

    const customer = await prisma.customerProfile.findUnique({ where: { userId: user.id } });
    if (!customer || order.customerId !== customer.id) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const reason = typeof req.body?.reason === 'string'
      ? req.body.reason.trim().slice(0, 500)
      : 'Cancelled by customer';

    await prisma.$transaction(async (tx) => {
      const cancellation = await tx.order.updateMany({
        where: { id: order.id, status: { in: [...canCancelStatus] } },
        data: { status: 'CANCELLED' },
      });
      if (cancellation.count !== 1) {
        throw new OrderRequestError(`Cannot cancel order in status ${order.status}.`, 409);
      }

      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          status: 'CANCELLED',
          changedById: user.id,
          note: reason || 'Cancelled by customer',
        },
      });

      for (const item of order.items) {
        const inventoryUpdate = await tx.inventory.updateMany({
          where: { productId: item.productId, reserved: { gte: item.quantity } },
          data: { available: { increment: item.quantity }, reserved: { decrement: item.quantity } },
        });
        if (inventoryUpdate.count !== 1) {
          throw new Error(`Inventory reservation for ${item.productId} could not be restored.`);
        }

        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity } },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          actorRole: user.role,
          action: 'CANCEL_ORDER',
          entityType: 'Order',
          entityId: order.id,
          metadata: { reason: reason || 'Cancelled by customer' },
        },
      });
    });

    clearProductCache();
    return res.json({ message: 'Order cancelled' });
  } catch (error) {
    if (error instanceof OrderRequestError) {
      return res.status(error.status).json({ message: error.message });
    }
    next(error);
  }
});

orderRouter.get('/:id/tracking', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ message: 'Unauthorized' });

    const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { delivery: { include: { locations: { orderBy: { recordedAt: 'desc' }, take: 10 }, assignedDeliveryBoy: true } }, shippingAddress: true } });
    if (!order) return res.status(404).json({ message: 'Order not found' });

    const customer = await prisma.customerProfile.findUnique({ where: { userId: user.id } });
    if (!customer || order.customerId !== customer.id) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    return res.json({ orderId: order.id, delivery: order.delivery, shippingAddress: order.shippingAddress, status: order.status });
  } catch (error) {
    next(error);
  }
});


