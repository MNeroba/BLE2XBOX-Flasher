import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
const types={"/":"text/html","/index.html":"text/html","/app.js":"text/javascript","/style.css":"text/css","/app.js.LEGAL.txt":"text/plain"};
createServer(async(req,res)=>{
  const path=new URL(req.url,"http://localhost").pathname;
  if(!types[path]){res.writeHead(404);res.end();return;}
  try{const data=await readFile("dist"+(path==="/"?"/index.html":path));res.writeHead(200,{"Content-Type":types[path]});res.end(data);}
  catch{res.writeHead(404);res.end("Run npm run build first.");}
}).listen(8080,"127.0.0.1",()=>console.log("http://127.0.0.1:8080"));
