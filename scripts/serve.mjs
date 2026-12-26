import http from 'node:http';
import {stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.mp4':'video/mp4','.png':'image/png','.svg':'image/svg+xml'};

export function createStaticServer({root=path.resolve('web'),basePath='/'}={}){
 root=path.resolve(root);
 if(!basePath.startsWith('/')||!basePath.endsWith('/')||basePath.includes('..'))throw Error('Base path must start and end with /');
 return http.createServer(async(req,res)=>{
  try{
   if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
   const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
   if(!pathname.startsWith(basePath)){res.writeHead(404).end('Not found');return;}
   const relative=pathname.slice(basePath.length)+(pathname.endsWith('/')?'index.html':'');
   const file=path.resolve(root,relative);
   if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
   const info=await stat(file);if(!info.isFile()){res.writeHead(404).end();return;}
   const size=info.size;
   res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');
   res.setHeader('Accept-Ranges','bytes');
   // Dev server: never let WebKitGTK cache a stale wizard frontend
   // across desktop:dev restarts (old JS + new Rust = insecure canvas).
   res.setHeader('Cache-Control','no-store');
   let start=0,end=size-1;
   if(req.headers.range){
    const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
    if(!m){res.writeHead(416,{'Content-Range':`bytes */${size}`}).end();return;}
    start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),size-1):size-1;
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=size){res.writeHead(416,{'Content-Range':`bytes */${size}`}).end();return;}
    res.statusCode=206;res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);
   }
   res.setHeader('Content-Length',Math.max(0,end-start+1));
   if(req.method==='HEAD'||size===0){res.end();return;}
   await pipeline(createReadStream(file,{start,end}),res);
  }catch{if(!res.headersSent)res.writeHead(404).end('Not found');else res.destroy();}
 });
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const basePath=process.env.BASE_PATH||'/';
 createStaticServer({root:path.resolve(process.env.WEB_ROOT||'web'),basePath}).listen(Number(process.env.PORT)||1420,'127.0.0.1',()=>console.log(`Local web server ready: http://127.0.0.1:${Number(process.env.PORT)||1420}${basePath}`));
}
