import test from "node:test";
import assert from "node:assert/strict";
import {isFileDrag,singleFirmware,bindFirmwareDrop} from "../src/drop.js";
const file={name:"BLE2Xbox-Pro.zip",size:1234};
test("local file validation",()=>{
  assert.equal(singleFirmware([file]),file);
  assert.equal(singleFirmware([{name:"APP.BIN",size:1}]).name,"APP.BIN");
  for(const files of [[],[file,file],[{name:"bad.exe",size:1}],[{name:"empty.bin",size:0}],[{name:"large.zip",size:49*1024*1024}]])assert.throws(()=>singleFirmware(files));
});
test("whole page drop blocks default navigation and only loads once",()=>{
  const listeners={},target={addEventListener:(name,fn)=>listeners[name]=fn};
  let busy=false,highlight=false,accepted=[],errors=[];
  bindFirmwareDrop(target,{isBusy:()=>busy,onHighlight:v=>highlight=v,onFile:f=>accepted.push(f),onError:e=>errors.push(e)});
  const event=(files=[file],types=["Files"])=>({dataTransfer:{files,types},prevented:false,preventDefault(){this.prevented=true;}});
  const e=event();listeners.dragenter(e);assert.equal(highlight,true);assert.ok(e.prevented);
  listeners.dragenter(e);listeners.dragleave(e);assert.equal(highlight,true);
  listeners.dragover(e);assert.equal(e.dataTransfer.dropEffect,"copy");
  listeners.drop(e);assert.equal(highlight,false);assert.deepEqual(accepted,[file]);assert.ok(e.prevented);
  busy=true;const during=event();listeners.dragover(during);assert.equal(during.dataTransfer.dropEffect,"none");listeners.drop(during);assert.ok(during.prevented);assert.equal(accepted.length,1);
  busy=false;listeners.drop(event([file,file]));assert.equal(errors.length,1);assert.equal(accepted.length,1);
  const text=event([],["text/plain"]);listeners.drop(text);assert.equal(text.prevented,false);
  assert.equal(isFileDrag(null),false);
});
