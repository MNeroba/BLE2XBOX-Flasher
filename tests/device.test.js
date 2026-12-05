import test from "node:test";
import assert from "node:assert/strict";
import {describeApp,inspectDevice,recommendMode} from "../src/device.js";
import {OTA,otaCrc} from "../src/policy.js";
function header(project="ble2xbox",version="pro-1.2.0-dev"){
  const b=new Uint8Array(288),v=new DataView(b.buffer),enc=new TextEncoder();
  b[0]=0xe9;b[1]=1;v.setUint16(12,9,true);v.setUint32(28,256,true);v.setUint32(32,0xabcd5432,true);
  b.set(enc.encode(version),48);b.set(enc.encode(project),80);b.set(enc.encode("v5.5.3"),144);
  return b;
}
function table(){
  const b=new Uint8Array(4096).fill(255),v=new DataView(b.buffer);
  [[1,2,0x9000,0x6000,"nvs"],[1,1,0xf000,0x1000,"phy_init"],[1,0,0x10000,8192,"otadata"],[0,16,OTA[0],0x400000,"ota_0"],[0,17,OTA[1],0x400000,"ota_1"]].forEach(([t,s,o,n,l],i)=>{
    const p=i*32;b.fill(0,p,p+32);v.setUint16(p,0x50aa,true);b[p+2]=t;b[p+3]=s;v.setUint32(p+4,o,true);v.setUint32(p+8,n,true);b.set(new TextEncoder().encode(l),p+12);
  });return b;
}
test("read IDF descriptor and classify app header",()=>{
  assert.equal(describeApp(header()).version,"pro-1.2.0-dev");
  assert.equal(describeApp(header()).idf,"v5.5.3");
  assert.equal(describeApp(header("steam2xbox")).compatible,true);
  assert.equal(describeApp(header("unrelated")).compatible,false);
  assert.equal(describeApp(header("ble2xbox","mini-1.1")).compatible,false);
  assert.equal(describeApp(new Uint8Array(288).fill(255)).state,"empty");
  assert.equal(describeApp(new Uint8Array(288)).state,"unknown");
  assert.throws(()=>describeApp(new Uint8Array(20)));
});
test("blank device recommends install",async()=>{
  const info=await inspectDevice(async(a,n)=>{assert.equal(a,0x8000);return new Uint8Array(n).fill(255);});
  assert.equal(recommendMode(info),"install");
});
test("inspect both slots and recommend update for boot-selected app",async()=>{
  const meta=new Uint8Array(8192).fill(255),v=new DataView(meta.buffer);
  v.setUint32(0,2,true);v.setUint32(24,2,true);v.setUint32(28,otaCrc(2),true);
  const info=await inspectDevice(async(a,n)=>{
    if(a===0x8000)return table();if(a===0x10000)return meta;
    if(a===OTA[0])return new Uint8Array(n).fill(255);
    assert.equal(a,OTA[1]);return header();
  });
  assert.equal(info.selected,OTA[1]);assert.equal(info.slots[0].state,"empty");assert.equal(recommendMode(info),"update");
  meta[28]^=1;
  const invalid=await inspectDevice(async(a,n)=>a===0x8000?table():a===0x10000?meta:header());
  assert.equal(invalid.selected,null);assert.ok(invalid.warning);assert.equal(recommendMode(invalid),null);
});
test("unknown layout or unknown boot app never recommends update",async()=>{
  const info=await inspectDevice(async(a,n)=>new Uint8Array(n));
  assert.equal(info.layout,"unsupported");assert.equal(recommendMode(info),null);
  assert.equal(recommendMode({layout:"compatible",selected:OTA[0],slots:[{address:OTA[0],...describeApp(header("other"))}]}),null);
});
