// Run the readable project files instead of the packed build.
// Scripts come from recovered-runtime/, data and art from game-assets/.
// Anything not found there falls back to the installed copy.
const fs = require('fs');
const path = require('path');
const SRC = path.join(__dirname, '..', 'recovered-runtime');
const ASSETS = path.join(__dirname, '..', 'game-assets', 'recovered-web-build');
const TYPES = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.json': 'application/json',
  '.png': 'image/png', '.ogg': 'audio/ogg', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml', '.css': 'text/css', '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8' };

function send(res, data, ext) {
  res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(data);
  return true;
}

module.exports = function serveSource(res, file) {
  try {
    if (file === 'index.html') {
      const page = fs.readdirSync(SRC).find(f => f.endsWith('.html'));
      const html = fs.readFileSync(path.join(SRC, page), 'utf8')
        .replace(/__RBC27_PACK_(p[0-9a-f]+)__/g, '/__src/$1.js')
        ;
      return send(res, html, '.html');
    }
    const script = /^__src\/(p[0-9a-f]+\.js)$/.exec(file);
    const full = script ? path.join(SRC, script[1]) : path.resolve(ASSETS, file);
    if (!script && !full.startsWith(ASSETS + path.sep)) return false;
    return send(res, fs.readFileSync(full), path.extname(full).toLowerCase());
  } catch (_) { return false; }
};
