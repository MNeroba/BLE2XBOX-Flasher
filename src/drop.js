// File drops are accepted anywhere on the page, without triggering navigation.
export function isFileDrag(transfer){
  return !!transfer&&(Array.from(transfer.types||[]).includes("Files")||
    Array.from(transfer.items||[]).some(item=>item.kind==="file")||
    (transfer.files?.length||0)>0);
}
export function singleFirmware(files){
  if(files.length!==1)throw new Error("Drop one BIN or ZIP file at a time.");
  const file=files[0];
  if(!/\.(bin|zip)$/i.test(file.name))throw new Error("Only BIN and ZIP firmware files are supported.");
  if(!file.size)throw new Error("The selected file is empty.");
  if(file.size>48*1024*1024)throw new Error("Firmware file exceeds the 48 MiB limit.");
  return file;
}
export function bindFirmwareDrop(target,{isBusy,onHighlight,onFile,onError}){
  let depth=0;
  const clear=()=>{depth=0;onHighlight(false);};
  target.addEventListener("dragenter",e=>{
    if(!isFileDrag(e.dataTransfer))return;
    e.preventDefault();depth++;
    onHighlight(!isBusy());
  });
  target.addEventListener("dragover",e=>{
    if(!isFileDrag(e.dataTransfer))return;
    e.preventDefault();
    e.dataTransfer.dropEffect=isBusy()?"none":"copy";
    onHighlight(!isBusy());
  });
  target.addEventListener("dragleave",e=>{
    if(!depth)return;
    depth=Math.max(0,depth-1);
    if(!depth)clear();
  });
  target.addEventListener("dragend",clear);
  target.addEventListener("drop",e=>{
    if(!isFileDrag(e.dataTransfer)){clear();return;}
    e.preventDefault();clear();
    if(isBusy())return;
    let file;
    try{file=singleFirmware(Array.from(e.dataTransfer.files||[]));}
    catch(e){onError(e.message);return;}
    onFile(file);
  });
  return clear;
}
