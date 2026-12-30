// Local, dependency-free preview with seeking for both media players.
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const types = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.vtt': 'text/vtt; charset=utf-8',
  '.wav': 'audio/wav', '.mp4': 'video/mp4', '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'
}));

function findAsset(url) {
  const name = decodeURIComponent(url.split('?')[0]);
  const asset = name === '/' ? '/index.html' : name;
  if (!/^\/(?:[\w-][\w.-]*\/)*[\w-][\w.-]*$/.test(asset)) return;
  const file = fs.realpathSync(path.join(__dirname, asset));
  const relative = path.relative(__dirname, file);
  const parts = relative.split(path.sep);
  if (path.isAbsolute(relative) || parts.some(part => part.startsWith('.'))) return;
  if (parts.length > 1 && !['css', 'js', 'media', 'fonts'].includes(parts[0])) return;
  const type = types.get(path.extname(file).toLowerCase());
  if (!type) return;
  const stat = fs.statSync(file);
  if (stat.isFile()) return { file, type, size: stat.size };
}

function serve(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
  }
  let asset;
  try {
    asset = findAsset(req.url);
  } catch {
    // Missing file or malformed URL.
  }
  if (!asset) return res.writeHead(404).end();
  const { file, type, size } = asset;
  let start = 0;
  let end = size - 1;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
    } else {
      start = Math.max(0, size - Number(range[2]));
    }
    if (start > end) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Length', end - start + 1);
  res.setHeader('Cache-Control', 'no-cache');
  if (req.method === 'HEAD' || !size) return res.end();
  const stream = fs.createReadStream(file, { start, end });
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

const server = http.createServer(serve);
server.listen(0, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${server.address().port}/`;
  console.log(url);
  if (process.platform === 'win32' && !process.argv.includes('--no-open')) {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], { windowsHide: true });
  }
});
