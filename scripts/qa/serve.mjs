// GitHub Pages 흉내 서버: /word3000/* 를 dist에서 주고, 없는 파일은 404.html(상태 404)로 응답한다.
// 사용: node scripts/qa/serve.mjs [포트=5057]   (먼저 npm run build:web)
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

// W3000_DIST: 시험용 빌드 폴더를 서비스할 때 (기본은 dist)
const dist = process.env.W3000_DIST || fileURLToPath(new URL('../../dist', import.meta.url));
const port = Number(process.argv[2] || 5057);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
};

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/word3000') {
    res.writeHead(301, { Location: '/word3000/' });
    return res.end();
  }
  if (!path.startsWith('/word3000/')) {
    res.writeHead(404);
    return res.end('not found');
  }
  let file = normalize(join(dist, path.slice('/word3000/'.length)));
  if (!file.startsWith(normalize(dist))) {
    res.writeHead(403);
    return res.end();
  }
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) {
    res.writeHead(404, { 'Content-Type': types['.html'] });
    return res.end(readFileSync(join(dist, '404.html')));
  }
  const body = readFileSync(file);
  const gz = /gzip/.test(req.headers['accept-encoding'] || '') && /\.(js|html|json)$/.test(file);
  res.writeHead(200, {
    'Content-Type': types[extname(file)] || 'application/octet-stream',
    ...(gz ? { 'Content-Encoding': 'gzip' } : {}),
  });
  res.end(gz ? gzipSync(body) : body);
}).listen(port, () => console.log(`http://localhost:${port}/word3000/`));
