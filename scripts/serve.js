'use strict';
/** npm run serve: menyajikan docs/ di http://localhost:8080 untuk uji lokal (alamat ini harus ada di ALLOWED_ORIGINS). */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const file = path.join(__dirname, '..', 'docs', 'index.html');
http.createServer((req, res) => {
  if (req.url !== '/' && !req.url.startsWith('/?') && req.url !== '/index.html') { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
}).listen(8080, '127.0.0.1', () => console.log('Buka http://localhost:8080'));
