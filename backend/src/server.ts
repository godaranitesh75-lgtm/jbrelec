import dotenv from 'dotenv';
import { createServer } from 'http';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });

const { app } = await import('./app.js');
const { initSocket } = await import('./libs/socket.js');
const port = Number(process.env.PORT ?? 4000);
const server = createServer(app);
const io = initSocket(server);

io.on('connection', (socket) => {
  console.log(`Socket connected: ${socket.id}`);
});

server.listen(port, () => {
  console.log(`JBR Electrical backend running on http://localhost:${port}`);
});
