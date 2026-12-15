import dotenv from 'dotenv';
import { createServer } from 'http';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });

const { app } = await import('./app.js');
const { initSocket } = await import('./libs/socket.js');
const isProduction = process.env.NODE_ENV === 'production';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL must be configured.');
}

if (isProduction && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  throw new Error('JWT_SECRET must be set to a strong secret in production.');
}

const port = Number(process.env.PORT ?? 4000);
const server = createServer(app);
const io = initSocket(server);

io.on('connection', (socket) => {
  if (!isProduction) {
    console.log(`Socket connected: ${socket.id}`);
  }
});

server.listen(port, '0.0.0.0', () => {
  console.log(`JBR Electrical backend listening on port ${port}`);
});

function shutDown(signal: string) {
  console.log(`Received ${signal}. Closing server gracefully.`);
  server.close(() => {
    io.close();
    process.exit(0);
  });

  setTimeout(() => process.exit(1), 10_000).unref();
}

process.once('SIGTERM', () => shutDown('SIGTERM'));
process.once('SIGINT', () => shutDown('SIGINT'));
