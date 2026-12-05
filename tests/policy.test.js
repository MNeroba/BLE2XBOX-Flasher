import test from "node:test";
import assert from "node:assert/strict";
import {bootSlot,otaCrc,checkTable,updatePlan,securityOK,recognize,checkedImage,sha256,OTA} from "../src/policy.js";
import {loadFirmware} from "../src/archive.js";
import {zipSync} from "fflate";
function table(){
  const b=new Uint8Array(4096).fill(255),v=new DataView(b.buffer);
  [[1,2,0x9000,0x6000,"nvs"],[1,1,0xf000,0x1000,"phy_init"],[1,0,0x10000,8192,"otadata"],[0,16,OTA[0],0x400000,"ota_0"],[0,17,OTA[1],0x400000,"ota_1"]].forEach(([t,s,o,n,l],i)=>{
    const p=i*32;b.fill(0,p,p+32);v.setUint16(p,0x50aa,true);b[p+2]=t;b[p+3]=s;v.setUint32(p+4,o,true);v.setUint32(p+8,n,true);b.set(new TextEncoder().encode(l),p+12);
  });return b;
}
function meta(seq,state=2){
  const b=new Uint8Array(8192).fill(255),v=new DataView(b.buffer);
  v.setUint32(0,seq,true);v.setUint32(24,state,true);v.setUint32(28,otaCrc(seq),true);return b;
}
function image(app=true){
  const b=new Uint8Array(144),v=new DataView(b.buffer);b[0]=0xe9;b[1]=1;v.setUint16(12,9,true);v.setUint32(28,96,true);
  if(app){v.setUint32(32,0xabcd5432,true);b.set(new TextEncoder().encode("pro-1.2.0-dev"),48);b.set(new TextEncoder().encode("ble2xbox"),80);}
  let c=0xef;for(let p=32;p<128;p++)c^=b[p];b[143]=c;return b;
}
const file=(name,b)=>({name,size:b.length,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)});
test("OTA CRC and stable slot selection",()=>{
  assert.equal(otaCrc(1),0x4743989a);assert.equal(bootSlot(meta(1)),OTA[0]);assert.equal(bootSlot(meta(2)),OTA[1]);
  assert.equal(bootSlot(new Uint8Array(8192).fill(255)),OTA[0]);assert.throws(()=>bootSlot(meta(2,1)));
  const bad=meta(1);bad[28]^=1;assert.throws(()=>bootSlot(bad));assert.throws(()=>bootSlot(meta(1,3)));
});
test("partition validation and update range",()=>{
  const b=table();assert.equal(checkTable(b),true);
  const digest=Uint8Array.from("65f086e48c124230f3b6653be66a0bdc".match(/../g),x=>parseInt(x,16));
  b[160]=b[161]=0xeb;b.set(digest,176);assert.equal(checkTable(b),true);
  b[176]^=1;assert.throws(()=>checkTable(b));b[176]^=1;
  b[4]^=1;assert.throws(()=>checkTable(b));
  const oversized=new Uint8Array(8192).fill(255);oversized.set(table());assert.throws(()=>checkTable(oversized));
  assert.equal(updatePlan(image(),OTA[1])[0].address,OTA[1]);assert.throws(()=>updatePlan(image(),0));assert.throws(()=>updatePlan(new Uint8Array(0x400001),OTA[0]));
});
test("security checks",()=>{
  const s={chipId:9,flashCryptCnt:0,parsedFlags:{SECURE_BOOT_EN:false,SECURE_DOWNLOAD_ENABLE:false}};
  securityOK(s);assert.throws(()=>securityOK({...s,flashCryptCnt:1}));assert.throws(()=>securityOK({...s,chipId:5}));
});
test("application and merged recognition",async()=>{
  const app=image(),full=new Uint8Array(OTA[0]+app.length).fill(255);
  full.set(image(false),0);full.set(table(),0x8000);full.set(meta(1),0x10000);full.set(app,OTA[0]);
  assert.equal((await recognize(app,"renamed.bin")).kind,"app");assert.equal((await recognize(full,"other.bin")).kind,"merged");
  full[0x9000]=0;await assert.rejects(recognize(full,"not-clean.bin"));
  app[100]^=1;await assert.rejects(checkedImage(app));
});
test("ZIP auto detection and full split bundle",async()=>{
  const z=zipSync({"pro/ble2xbox-pro.bin":image(),"pro/bootloader.bin":image(false),"pro/partition-table.bin":table(),"pro/ota_data_initial.bin":meta(1)});
  const found=await loadFirmware(file("bundle.zip",z));assert.equal(found.length,2);assert.equal(found[0].kind,"bundle");assert.equal(found[1].kind,"app");
  await assert.rejects(loadFirmware(file("empty.zip",zipSync({"readme.txt":new Uint8Array(2)}))));
  await assert.rejects(loadFirmware(file("bad.zip",zipSync({"../app.bin":image()}))));
});

test("archive manifest checksums",async()=>{
  const app=image(),h=await sha256(app),encode=s=>new TextEncoder().encode(s);
  const ok=zipSync({"pro/app.bin":app,"pro/SHA256SUMS":encode(h+"  ./app.bin\n")});
  assert.equal((await loadFirmware(file("valid.zip",ok)))[0].verified,true);
  const bad=zipSync({"pro/app.bin":app,"pro/SHA256SUMS":encode("0".repeat(64)+"  ./app.bin\n")});
  await assert.rejects(loadFirmware(file("invalid.zip",bad)),/checksum mismatch/);
});
