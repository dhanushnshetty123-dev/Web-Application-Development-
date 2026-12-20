/**
 * Minimal zero-dependency static HTTP server for Linux Terminal Command Coach.
 * Serves ONLY static files inside this project directory — NEVER executes user commands.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const ALLOWED_ROOTS = [
  path.join(__dirname, 'public'),
  path.join(__dirname, 'src'),
];

function resolveSafePath(urlPath) {
  const clean = decodeURIComponent((urlPath || '/').split('?')[0]);
  if (clean === '/' || clean === '/index.html') {
    return path.join(__dirname, 'public', 'index.html');
  }
  let target;
  if (clean.startsWith('/src/')) {
    target = path.resolve(__dirname, '.' + clean);
  } else {
    target = path.resolve(__dirname, 'public', clean.replace(/^\/+/, ''));
  }
  const allowed = ALLOWED_ROOTS.some((root) => target === root || target.startsWith(root + path.sep));
  return allowed ? target : null;
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }
  const filePath = resolveSafePath(req.url);
  if (!filePath) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Linux Terminal Command Coach running at http://${HOST}:${PORT}`);
  console.log('Safe mode: all commands run strictly in-memory inside the browser.');
});
