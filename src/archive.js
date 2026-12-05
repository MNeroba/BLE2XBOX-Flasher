import {unzipSync} from "fflate";
import {need,sha256,recognize,checkedImage,checkTable,bootSlot,OTA,FLASH,equal} from "./policy.js";
const MAX=48*1024*1024;
const base=p=>p.split("/").pop();
export async function loadFirmware(file){
  need(file&&file.size>0&&file.size<=MAX,"Select a BIN or ZIP up to 48 MiB");
  const raw=new Uint8Array(await file.arrayBuffer());
  if(!/\.zip$/i.test(file.name)){
    need(/\.bin$/i.test(file.name),"Only BIN and ZIP are supported");
    return [await recognize(raw,file.name)];
  }
  let total=0,count=0;
  const seen=new Set();
  const entries=unzipSync(raw,{filter:f=>{
    need(++count<=256,"Too many ZIP entries");
    need(!seen.has(f.name),"Duplicate ZIP entry: "+f.name);seen.add(f.name);
    need(!f.name.includes("\\")&&!f.name.startsWith("/")&&!f.name.split("/").includes(".."),"Unsafe ZIP path");
    if(!/\.(bin|txt)$/i.test(f.name)&&!/(^|\/)SHA256SUMS$/.test(f.name))return false;
    total+=f.originalSize;
    need(f.originalSize<=FLASH&&total<=MAX,"ZIP exceeds extraction limit");
    return true;
  }});
  const names=Object.keys(entries), verified=new Set();
  for(const path of names.filter(n=>base(n)==="SHA256SUMS")){
    const dir=path.slice(0,path.length-base(path).length);
    for(const line of new TextDecoder().decode(entries[path]).split(/\r?\n/)){
      if(!line.trim())continue;
      const m=line.match(/^([0-9a-f]{64})\s+\*?(.+)$/i);
      need(m,"Malformed SHA256SUMS");
      const key=dir+m[2].replace(/^\.\//,"");
      if(entries[key]){
        need(await sha256(entries[key])===m[1].toLowerCase(),"Archive checksum mismatch: "+key);
        verified.add(key);
      }else if(/\.bin$/i.test(key))throw new Error("Missing manifest binary: "+key);
    }
  }
  const candidates=[], failures=[];
  for(const name of names.filter(n=>/\.bin$/i.test(n))){
    try{const item=await recognize(entries[name],name);item.verified=verified.has(name);candidates.push(item);}
    catch(e){failures.push(name+": "+e.message);}
  }
  for(const name of names.filter(n=>base(n)==="partition-table.bin")){
    const dir=name.slice(0,-"partition-table.bin".length), boot=dir+"bootloader.bin", meta=dir+"ota_data_initial.bin";
    if(!entries[boot]||!entries[meta])continue;
    try{
      checkTable(entries[name]);
      const bootImage=await checkedImage(entries[boot],false);
      need(bootImage.size<=0x8000,"Bootloader exceeds boot region");
      need(bootSlot(entries[meta])===OTA[0],"Initial OTA metadata must select ota_0");
      for(const app of candidates.filter(c=>c.kind==="app"&&c.name.slice(0,c.name.length-base(c.name).length)===dir)){
        if(candidates.some(c=>c.kind==="merged"&&equal(c.app.data,app.app.data)))continue;
        candidates.push({name:app.name+" (full bundle)",kind:"bundle",app:app.app,
          verified:[name,boot,meta,app.name].every(n=>verified.has(n)),
          parts:[{address:0,data:entries[boot]},{address:0x8000,data:entries[name]},
            {address:0x10000,data:entries[meta]},{address:OTA[0],data:app.app.data}]});
      }
    }catch(e){failures.push(name+": "+e.message);}
  }
  need(candidates.length>0,"No compatible image found. "+failures.slice(0,4).join("; "));
  return candidates.sort((a,b)=>(a.kind==="app")-(b.kind==="app")||a.name.localeCompare(b.name));
}
