import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
const root = resolve('dist');
const types = {'.json':'application/json','.md':'text/markdown; charset=utf-8','.html':'text/html','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.zip':'application/zip','.txt':'text/plain'};
const port = Number(process.env.PORT || 4173);
createServer(async (req,res) => {
  try {
    const path = decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const file = resolve(root, '.' + (path.endsWith('/') ? path+'index.html' : path));
    if (!file.startsWith(root + sep)) throw new Error();
    const body = await readFile(file);
    res.writeHead(200,{'Content-Type':types[extname(file)] || 'application/octet-stream'}).end(body);
  } catch { res.writeHead(404).end('File unavailable'); }
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:' + port));
