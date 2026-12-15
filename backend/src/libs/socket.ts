import type { Server as HttpServer } from 'http';
import { Server as SocketServer } from 'socket.io';
import { verifyJwt } from '../services/auth.js';

export let io: SocketServer | null = null;

export function initSocket(server: HttpServer) {
  const isProduction = process.env.NODE_ENV === 'production';
  const configuredOrigins = (process.env.CORS_ORIGIN ?? process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const allowedOrigins = new Set([
    'https://jbr-electrical.vercel.app',
    'capacitor://localhost',
    'https://localhost',
    ...(isProduction ? [] : [
      'http://localhost:5173',
      'http://localhost:3000',
      'http://127.0.0.1:5173',
      'capacitor://localhost',
      'http://localhost',
      'https://localhost',
    ]),
    ...configuredOrigins,
  ]);

  io = new SocketServer(server, {
    cors: {
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin is not allowed by CORS'));
      },
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) {
      return next(new Error('Authentication error'));
    }

    try {
      const payload = verifyJwt(token);
      if (!payload || typeof payload.sub !== 'string') {
        throw new Error('Invalid token');
      }
      socket.data.userId = payload.sub;
      next();
    } catch {
      next(new Error('Authentication error'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('joinOrder', (orderId: string) => {
      socket.join(`order:${orderId}`);
    });

    socket.on('joinDelivery', (deliveryId: string) => {
      socket.join(`delivery:${deliveryId}`);
    });

    socket.on('disconnect', () => {
      // noop
    });
  });

  return io;
}


