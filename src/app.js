import {ESPLoader,Transport} from "esptool-js";
import {loadFirmware} from "./archive.js";
import {need,equal,checkTable,bootSlot,securityOK,updatePlan,checkedImage,FLASH,TABLE,META,SLOT} from "./policy.js";
const $=id=>document.getElementById(id);
let firmware=[],device=null,busy=false,plan=null;
const fmt=n=>"0x"+n.toString(16).toUpperCase();
const log=(s,newline=true)=>{const el=$("log");el.textContent=(el.textContent+String(s)+(newline?"\n":"")).slice(-40000);el.scrollTop=el.scrollHeight;};
const status=(s,error=false)=>{$("status").textContent=s;$("status").dataset.error=String(error);};
const progress=(p,s)=>{$("progress").value=p;$("progressText").textContent=s;};
const mode=()=>$("mode").value;
const selected=()=>firmware[Number($("image").value)];
function render(){
  const item=selected(),install=mode()==="install",valid=!!item&&(!install||item.kind!=="app");
  $("file").disabled=busy;$("image").disabled=busy||!firmware.length;$("mode").disabled=busy;$("manual").disabled=busy||!!device;
  $("connect").disabled=busy||!!device||!navigator.serial||!isSecureContext;
  $("disconnect").disabled=busy||!device;$("inspect").disabled=busy||!device||!valid;
  $("backup").disabled=busy||!device;$("flash").disabled=busy||!plan||!$("confirm").checked||
    (!install&&$("slotConfirm").value!==String(plan?.[0]?.address));
  $("confirm").disabled=busy||!plan;$("slotConfirm").disabled=busy||!plan;
  $("slotRow").hidden=install||!plan;
  $("fileInfo").textContent=item?item.app.project+" · "+item.app.version+" · "+
    (item.app.size/1048576).toFixed(2)+" MiB app · "+item.kind+
    (item.verified?" · ZIP SHA-256 matched":" · no archive checksum claim"):"No firmware selected";
  $("hint").textContent=install?
    "First installation or deliberate recovery. A merged image overwrites settings. Back up first.":
    "Only the verified boot-selected app slot is written. NVS, bootloader, partition table and OTA metadata stay untouched.";
}
function invalidate(){plan=null;$("confirm").checked=false;$("slotConfirm").value="";$("plan").textContent="Inspect device to prepare a write plan.";render();}
async function run(fn){
  if(busy)return;busy=true;render();
  try{await fn();}catch(e){status(e.message||String(e),true);log("ERROR: "+(e.message||e));invalidate();}
  finally{busy=false;render();}
}
async function close(reset=false){
  if(!device)return;const d=device;device=null;invalidate();
  try{if(reset)await d.loader.after("hard_reset");}
  finally{await d.transport.disconnect().catch(e=>log("Disconnect: "+e.message));}
}
$("file").addEventListener("change",()=>run(async()=>{
  invalidate();firmware=[];$("image").replaceChildren();render();
  const file=$("file").files[0];if(!file)return;
  status("Inspecting local firmware…");
  firmware=await loadFirmware(file);
  for(const [i,x] of firmware.entries()){
    const o=document.createElement("option");o.value=String(i);o.textContent=x.name+" — "+x.kind;$("image").append(o);
  }
  $("image").value="0";$("mode").value="update";
  status(firmware.length+" compatible image(s) found. Choose operation.");render();
}));
$("image").addEventListener("change",invalidate);$("mode").addEventListener("change",invalidate);
$("confirm").addEventListener("change",render);$("slotConfirm").addEventListener("change",render);
$("connect").addEventListener("click",()=>run(async()=>{
  status("Select the board's USB serial port…");
  const port=await navigator.serial.requestPort();
  const transport=new Transport(port,false);
  const loader=new ESPLoader({transport,baudrate:460800,terminal:{clean:()=>{},writeLine:s=>log(s),write:s=>log(s,false)}});
  try{
    const chip=await loader.main($("manual").checked?"no_reset":"default_reset");
    securityOK(await loader.getSecurityInfo());
    need(await loader.detectFlashSize()==="16MB","Expected 16 MB flash");
    device={port,transport,loader};
    $("device").textContent=chip+" · 16 MB flash · USB connected";
    status("Connected. Inspect the selected firmware before writing.");
  }catch(e){await transport.disconnect().catch(()=>{});throw e;}
}));
$("disconnect").addEventListener("click",()=>run(async()=>{try{await close(true);status("Disconnected.");}finally{$("device").textContent="Not connected";}}));
navigator.serial?.addEventListener("disconnect",e=>{
  if(device&&(e.target===device.port||e.port===device.port)){device=null;invalidate();$("device").textContent="Disconnected";status("USB device disconnected.",true);}
});
async function readRange(loader,address,size,label){
  const out=new Uint8Array(size);
  for(let i=0;i<size;i+=0x40000){
    const chunk=await loader.readFlash(address+i,Math.min(0x40000,size-i));
    need(chunk.length===Math.min(0x40000,size-i),"Short flash read");
    out.set(chunk,i);progress((i+chunk.length)/size*100,label);
  }
  return out;
}
async function inspect(){
  const item=selected();need(device&&item,"Connect a device and choose firmware");
  invalidate();
  const d=device.loader;
  securityOK(await d.getSecurityInfo());
  if(mode()==="install"){
    need(item.kind!=="app","First install requires merged BIN or a complete ZIP bundle");
    plan=item.kind==="merged"?[{address:0,data:item.full}]:item.parts;
  }else{
    status("Reading installed partition table and OTA metadata…");
    const table=await d.readFlash(TABLE,4096);checkTable(table);
    const address=bootSlot(await d.readFlash(META,8192));
    status("Validating installed application; this can take a minute.");
    const old=await readRange(d,address,SLOT,"Reading current app");
    const existing=await checkedImage(old,true,true);
    log("Existing application: "+existing.project+" "+existing.version+" at "+fmt(address));
    plan=updatePlan(item.app.data,address);
  }
  $("plan").textContent=plan.map(p=>fmt(p.address)+"  ·  "+p.data.length.toLocaleString("en-US")+" bytes").join("\n");
  $("confirmText").textContent=mode()==="install"?"I understand this is a full installation and may destroy saved settings.":"I have a backup or accept the risk of an interrupted app update. Firmware schema compatibility is my responsibility.";
  progress(0,"Plan prepared");status("Review the write plan and confirm.");
}
$("inspect").addEventListener("click",()=>run(inspect));
$("backup").addEventListener("click",()=>run(async()=>{
  need(device,"Connect device first");
  status("Reading 16 MiB flash. Backup contains credentials: store it securely.");
  const backup=await readRange(device.loader,0,FLASH,"Reading flash backup");
  const url=URL.createObjectURL(new Blob([backup],{type:"application/octet-stream"}));
  const link=document.createElement("a");link.href=url;link.download="ble2xbox-flash-backup.bin";link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  status("Backup prepared for local download. Do not share it.");
}));
$("flash").addEventListener("click",()=>run(async()=>{
  need(device&&plan&&$("confirm").checked,"No confirmed plan");
  const writing=plan,operation=mode(),d=device.loader;
  securityOK(await d.getSecurityInfo());
  if(operation==="update"){
    need($("slotConfirm").value===String(writing[0].address),"Confirm the running slot from the boot log");
    checkTable(await d.readFlash(TABLE,4096));
    need(bootSlot(await d.readFlash(META,8192))===writing[0].address,"Boot slot changed; inspect again");
  }
  plan=null;render();
  status("Writing firmware. Do not unplug the board or close this tab.");
  const bytes=writing.reduce((n,p)=>n+p.data.length,0);
  await d.writeFlash({fileArray:writing,flashMode:"keep",flashFreq:"keep",flashSize:"keep",
    eraseAll:false,compress:true,reportProgress:(i,n,total)=>{
      const before=writing.slice(0,i).reduce((s,p)=>s+p.data.length,0);
      progress(Math.min(100,(before+n/total*writing[i].data.length)/bytes*100),"Writing "+fmt(writing[i].address));
    }});
  status("Verifying flash contents…");
  let done=0;
  for(const part of writing){
    for(let i=0;i<part.data.length;i+=0x40000){
      const want=part.data.subarray(i,i+0x40000),got=await d.readFlash(part.address+i,want.length);
      need(equal(got,want),"Read-back mismatch at "+fmt(part.address+i));done+=want.length;
      progress(done/bytes*100,"Verifying");
    }
  }
  progress(100,"Write and read-back verified");
  status("Flash verified. Resetting device…");
  try{await close(true);status("Flash verified. Reboot requested; check LCD and controller connection.");}
  catch(e){status("Flash verified; automatic reset failed. Press RESET manually. "+e.message,true);}
  $("device").textContent="Not connected";
}));
window.addEventListener("beforeunload",e=>{if(busy){e.preventDefault();e.returnValue="";}});
if(!navigator.serial||!isSecureContext)status("Use desktop Chrome or Edge over HTTPS (or localhost).",true);
render();
