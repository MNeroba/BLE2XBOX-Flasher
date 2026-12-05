import {ESPLoader,Transport} from "esptool-js";
import {loadFirmware} from "./archive.js";
import {bindFirmwareDrop,singleFirmware} from "./drop.js";
import {inspectDevice,recommendMode} from "./device.js";
import {stepStates} from "./steps.js";
import {need,equal,checkTable,bootSlot,securityOK,updatePlan,checkedImage,FLASH,TABLE,META,SLOT,OTA} from "./policy.js";
const $=id=>document.getElementById(id);
let firmware=[],device=null,busy=false,plan=null;
let activeStep=1,verified=false,failedStep=0,finishedSummary="",finishedDevice="",finishedFirmware="";
const fmt=n=>"0x"+n.toString(16).toUpperCase();
const log=(s,newline=true)=>{const el=$("log");el.textContent=(el.textContent+String(s)+(newline?"\n":"")).slice(-40000);el.scrollTop=el.scrollHeight;};
const status=(s,error=false)=>{$("status").textContent=s;$("status").dataset.error=String(error);};
const progress=(p,s)=>{$("progress").value=p;$("progressText").textContent=s;};
const deviceStatus=(s,error=false)=>{$("deviceStatus").textContent=s;$("deviceStatus").dataset.error=String(error);};
function drawDeviceInfo(info){
  $("deviceInfo").hidden=!device;
  if(!device)return;
  $("layoutInfo").textContent=!info?"Reading…":info.layout==="compatible"?"BLE2Xbox · compatible":info.layout==="blank"?"Blank partition table":"Unsupported partition layout";
  const boot=info?.slots.find(s=>s.address===info.selected);
  $("installedInfo").textContent=boot?.state==="header"?boot.project+" · "+boot.version:info?.layout==="blank"?"No firmware detected":boot?.state==="empty"?"Boot-selected slot empty":info?"Unknown / not identified":"Reading…";
  $("bootInfo").textContent=info?.selected!=null?(info.selected===OTA[0]?"ota_0":"ota_1")+" · "+fmt(info.selected):"Undetermined";
  $("idfInfo").textContent=boot?.idf||"—";
  const host=$("slotInfo");host.replaceChildren();
  for(const s of info?.slots||[]){
    const row=document.createElement("div");row.className="slot";
    const title=document.createElement("strong");title.textContent="ota_"+s.index+" · "+fmt(s.address)+(s.address===info.selected?" · boot-selected":"");
    const detail=document.createElement("span");detail.textContent=s.state==="header"?s.project+" "+s.version+(s.compatible?"":" · unsupported")+(s.date?" · "+s.date+" "+s.time:""):s.state==="empty"?"Empty":"Unrecognized image";
    row.append(title,detail);host.append(row);
  }
  $("deviceWarning").textContent=info?.warning||"";$("deviceWarning").hidden=!info?.warning;
}
function applyRecommendation(){const recommendation=device?.info?recommendMode(device.info):null;$("mode").value=recommendation||"";invalidate();}
const mode=()=>$("mode").value;
const selected=()=>$("image").value===""?undefined:firmware[Number($("image").value)];
function renderSteps(ready,valid,item){
  const s=stepStates({deviceReady:ready,firmwareReady:valid,busy,active:activeStep,verified,failed:failedStep});
  activeStep=s.open;
  const summary=[
    verified?finishedDevice:ready?$("device").textContent+" · "+$("installedInfo").textContent:"Connect your ESP32-S3",
    verified?finishedFirmware:item?item.app.version+(mode()?" · "+(mode()==="update"?"Update":"Install"):""):"Choose a local BIN or ZIP",
    verified?finishedSummary:plan?"Write plan prepared":"Prepare, flash and verify"
  ];
  for(let i=1;i<=3;i++){
    const section=$("step"+i),button=$("stepToggle"+i),body=$("stepBody"+i);
    const open=s.open===i,state=s.states[i-1];
    section.dataset.open=String(open);section.dataset.state=state;
    button.setAttribute("aria-expanded",String(open));button.disabled=busy||!s.unlocked[i-1]||(verified&&i!==3);
    body.inert=!open;body.setAttribute("aria-hidden",String(!open));
    $("stepSummary"+i).textContent=summary[i-1];
    $("stepBadge"+i).textContent=state==="ok"?"OK":state==="error"?"ERROR":state==="busy"?"WORKING":state==="active"?"ACTIVE":"PENDING";
  }
}
function goStep(n){
  activeStep=n;render();
}
function resetResult(){
  verified=false;failedStep=0;finishedSummary="";finishedDevice="";finishedFirmware="";
}
for(let n=1;n<=3;n++)$("stepToggle"+n).addEventListener("click",()=>{
  if(!busy)goStep(n);
});
function render(){
  const item=selected(),install=mode()==="install",info=device?.info,ready=!!info;
  const canUpdate=ready&&recommendMode(info)==="update";
  const valid=!!item&&ready&&(install?item.kind!=="app":mode()==="update"&&canUpdate);
  $("file").disabled=busy;$("browseFirmware").disabled=busy;$("dropZone").setAttribute("aria-disabled",String(busy));$("image").disabled=busy||!firmware.length;
  $("mode").disabled=busy||!ready||!firmware.length;$("manual").disabled=busy||!!device;
  $("mode").querySelector('[value="update"]').disabled=!canUpdate;
  $("mode").querySelector('[value="install"]').disabled=!!item&&item.kind==="app";
  $("refreshDevice").disabled=busy||!device;
  $("connect").disabled=busy||!!device||!navigator.serial||!isSecureContext;
  $("disconnect").disabled=busy||!device;$("inspect").disabled=busy||verified||!device||!valid;
  $("backup").disabled=busy||!device;$("flash").disabled=busy||verified||!plan||!$("confirm").checked||
    (!install&&$("slotConfirm").value!==String(plan?.[0]?.address));
  $("confirm").disabled=busy||!plan;$("slotConfirm").disabled=busy||!plan;
  $("slotRow").hidden=install||!plan;
  $("fileInfo").textContent=item?item.app.project+" · "+item.app.version+" · "+
    (item.app.size/1048576).toFixed(2)+" MiB app · "+item.kind+
    (item.verified?" · ZIP SHA-256 matched":" · no archive checksum claim"):"No firmware selected";
  renderSteps(ready,valid,item);
  $("nextFirmware").disabled=busy||!valid||verified;
  $("newSession").hidden=!verified;$("newSession").disabled=busy;
  $("hint").textContent=!ready?"Connect and inspect your device first.":install?
    "First installation or deliberate recovery. A merged image overwrites settings. Back up first.":
    canUpdate?"Only the verified boot-selected app slot is written. NVS, bootloader, partition table and OTA metadata stay untouched.":"Safe update unavailable. For recovery choose a complete installer explicitly.";
}
function invalidate(){plan=null;$("confirm").checked=false;$("slotConfirm").value="";$("plan").textContent="Inspect device to prepare a write plan.";render();}
async function run(fn,scope="install"){
  if(busy)return;busy=true;failedStep=0;render();
  try{await fn();}catch(e){failedStep=scope==="device"?1:activeStep;(scope==="device"?deviceStatus:status)(e.message||String(e),true);log("ERROR: "+(e.message||e));invalidate();}
  finally{busy=false;render();}
}
async function close(reset=false){
  if(!device)return;const d=device;device=null;drawDeviceInfo(null);invalidate();
  try{if(reset)await d.loader.after("hard_reset");}
  finally{await d.transport.disconnect().catch(e=>log("Disconnect: "+e.message));}
}
function fileStatus(message,error=false){
  $("fileStatus").textContent=message;
  $("fileStatus").dataset.error=String(error);
}
function pickFirmware(file){
  if(busy)return;
  resetResult();activeStep=device?.info?2:1;
  return run(async()=>{
    invalidate();firmware=[];$("image").replaceChildren();render();
    $("dropFileName").textContent=file.name;
    fileStatus("Inspecting firmware…");
    try{
      firmware=await loadFirmware(file);
      for(const [i,x] of firmware.entries()){
        const o=document.createElement("option");o.value=String(i);o.textContent=x.name+" — "+x.kind;$("image").append(o);
      }
      $("image").value="0";applyRecommendation();
      fileStatus(firmware.length+" compatible image(s) found.");
      status(device?.info?"Firmware ready. Review the operation.":"Firmware ready. Connect and inspect your device.");
      render();
    }catch(e){fileStatus(e.message||String(e),true);throw e;}
  });
}
$("browseFirmware").addEventListener("click",()=>$("file").click());
$("dropZone").addEventListener("click",e=>{
  if(e.target.closest("button,input"))return;
  if(!busy)$("file").click();
});
$("file").addEventListener("change",()=>{
  const files=Array.from($("file").files||[]);
  $("file").value="";
  if(!files.length||busy)return;
  try{pickFirmware(singleFirmware(files));}
  catch(e){fileStatus(e.message,true);}
});
const clearDrag=bindFirmwareDrop(window,{
  isBusy:()=>busy,
  onHighlight:active=>{document.body.classList.toggle("file-drag",active);},
  onFile:file=>{pickFirmware(file);$("step"+(device?.info?2:1)).scrollIntoView({block:"nearest",behavior:"smooth"});},
  onError:message=>{fileStatus(message,true);if(device?.info)goStep(2);else deviceStatus(message,true);}
});
window.addEventListener("blur",clearDrag);
for(const id of ["image","mode"])$(id).addEventListener("change",()=>{resetResult();activeStep=2;invalidate();});
$("nextFirmware").addEventListener("click",()=>goStep(3));
$("newSession").addEventListener("click",()=>{resetResult();activeStep=1;invalidate();});
$("confirm").addEventListener("change",render);$("slotConfirm").addEventListener("change",render);
async function scan(){
  const d=device;need(d,"Connect device first");
  resetResult();activeStep=1;d.info=null;drawDeviceInfo(null);invalidate();
  deviceStatus("Connected · reading partition table and application headers…");
  try{
    const info=await inspectDevice((address,size)=>d.loader.readFlash(address,size));
    need(device===d,"USB connection lost");
    d.info=info;drawDeviceInfo(info);applyRecommendation();activeStep=2;
    deviceStatus(info.warning?"Connected · inspection warning: "+info.warning:"Connected · device inspected",!!info.warning);
    status(firmware.length?"Device inspected. Review the selected firmware and recommended operation.":"Device inspected. Choose firmware and review the recommended operation.");
  }catch(e){if(device===d){d.info=null;drawDeviceInfo(null);}throw e;}
}
$("refreshDevice").addEventListener("click",()=>run(scan,"device"));
$("connect").addEventListener("click",()=>run(async()=>{
  resetResult();activeStep=1;render();deviceStatus("Select the board's USB serial port…");
  const port=await navigator.serial.requestPort();
  deviceStatus("Opening USB serial port · entering bootloader…");
  const transport=new Transport(port,false);
  const loader=new ESPLoader({transport,baudrate:460800,terminal:{clean:()=>{},writeLine:s=>log(s),write:s=>log(s,false)}});
  try{
    const chip=await loader.main($("manual").checked?"no_reset":"default_reset");
    deviceStatus("Chip detected · checking security and flash capacity…");
    securityOK(await loader.getSecurityInfo());
    need(await loader.detectFlashSize()==="16MB","Expected 16 MB flash");
    device={port,transport,loader,info:null};
    const usb=port.getInfo();
    $("device").textContent=chip+" · 16 MB flash"+(usb.usbVendorId!=null?" · USB "+usb.usbVendorId.toString(16).padStart(4,"0")+":"+(usb.usbProductId??0).toString(16).padStart(4,"0"):"");
    drawDeviceInfo(null);
  }catch(e){await transport.disconnect().catch(()=>{});$("device").textContent="Not connected";throw e;}
  await scan();
},"device"));
$("disconnect").addEventListener("click",()=>run(async()=>{try{resetResult();activeStep=1;await close(true);deviceStatus("Disconnected.");}finally{$("device").textContent="Not connected";}},"device"));
navigator.serial?.addEventListener("disconnect",e=>{
  if(device&&(e.target===device.port||e.port===device.port)){device=null;resetResult();activeStep=1;drawDeviceInfo(null);invalidate();$("device").textContent="Disconnected";deviceStatus("USB device disconnected.",true);status("USB device disconnected.",true);}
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
  const item=selected();need(device?.info&&item,"Connect and inspect a device, then choose firmware");
  invalidate();
  const d=device.loader;
  securityOK(await d.getSecurityInfo());
  if(mode()==="install"){
    need(item.kind!=="app","First install requires merged BIN or a complete ZIP bundle");
    plan=item.kind==="merged"?[{address:0,data:item.full}]:item.parts;
  }else{
    need(mode()==="update"&&recommendMode(device.info)==="update","Safe update unavailable");
    status("Rechecking installed partition table and OTA metadata…");
    const table=await d.readFlash(TABLE,4096);checkTable(table);
    const address=bootSlot(await d.readFlash(META,8192));
    need(address===device.info.selected,"Boot slot changed; refresh device information");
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
  finishedDevice=$("device").textContent;
  finishedFirmware=selected()?.app.version+" · "+(operation==="update"?"Update":"Install");
  finishedSummary="Flash written and read-back verified";verified=true;activeStep=3;
  status("Flash verified. Resetting device…");
  try{await close(true);status("Flash verified. Reboot requested; check LCD and controller connection.");}
  catch(e){status("Flash verified; automatic reset failed. Press RESET manually. "+e.message,true);}
  $("device").textContent="Not connected";deviceStatus("Reconnect to inspect the installed firmware.");
}));
window.addEventListener("beforeunload",e=>{if(busy){e.preventDefault();e.returnValue="";}});
if(!navigator.serial||!isSecureContext)deviceStatus("Use desktop Chrome or Edge over HTTPS (or localhost).",true);
render();
