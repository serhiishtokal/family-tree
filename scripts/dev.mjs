import { createServer } from 'node:http';
import { compile } from './build.mjs';

// Rebuild in memory on refresh. Never expose a filesystem or reload unsaved work.
const server = createServer(async (req, res) => {
  if (req.url !== '/' || req.method !== 'GET') return res.writeHead(404).end();
  try {
    const html = await compile(true);
    res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8', 'Cache-Control': 'no-store' }).end(html);
  } catch (error) {
    console.error(error);
    res.writeHead(500).end('Build failed. See the terminal.');
  }
});
server.listen(4173, '127.0.0.1', () =>
  console.log('Open http://127.0.0.1:4173 and refresh after editing sources.'),
);
