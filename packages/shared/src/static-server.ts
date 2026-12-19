// This source is copied into self-hosted and Docker exports; it has no npm dependencies.
export const staticServer = `import http from 'node:http';
import {createReadStream} from 'node:fs';
import {stat,realpath} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=await realpath(path.dirname(fileURLToPath(import.meta.url)));
const types={'.svg':'image/svg+xml; charset=utf-8','.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.avif':'image/avif','.mp3':'audio/mpeg','.ogg':'audio/ogg','.wav':'audio/wav','.mp4':'video/mp4','.webm':'video/webm','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.otf':'font/otf'};
http.createServer(async(req,res)=>{try{
 const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
 if(name.split('/').some(p=>p.startsWith('.'))||name.includes('\\\\'))throw Error();
 const file=await realpath(path.resolve(root,'.'+(name==='/'?'/index.html':name)));
 if(!file.startsWith(root+path.sep))throw Error();
 const info=await stat(file);if(!info.isFile())throw Error();
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');
 res.setHeader('Content-Length',info.size);res.setHeader('Accept-Ranges','bytes');
 let start=0,end=info.size-1;
 if(req.headers.range){const m=/^bytes=(\\d+)-(\\d*)$/.exec(req.headers.range);if(!m){res.writeHead(416).end();return;}start=Number(m[1]);end=m[2]?Number(m[2]):end;if(start>end||end>=info.size){res.writeHead(416,{'Content-Range':'bytes */'+info.size}).end();return;}res.statusCode=206;res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+info.size);res.setHeader('Content-Length',end-start+1);}
 if(req.method==='HEAD'){res.end();return;}createReadStream(file,{start,end}).on('error',()=>res.destroy()).pipe(res);
 }catch{res.writeHead(404).end('Not found');}}).listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>console.log('Website ready. HOST defaults to 127.0.0.1; set HOST=0.0.0.0 intentionally for public access.'));
`;
