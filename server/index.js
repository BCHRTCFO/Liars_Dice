import { createServer } from 'node:http';
import { attachSocketServer } from './socket.js';

const port = Number.parseInt(process.env.PORT ?? '3001', 10);

const httpServer = createServer((_req, res) => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ ok: true, service: 'BoneDice multiplayer server' }));
});

attachSocketServer(httpServer);

httpServer.listen(port, () => {
  console.log(`BoneDice multiplayer server listening on http://localhost:${port}`);
});
