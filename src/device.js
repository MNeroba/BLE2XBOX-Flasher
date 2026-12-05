import {checkTable,bootSlot,OTA,TABLE,META,need} from "./policy.js";
const field=b=>new TextDecoder().decode(b.subarray(0,b.indexOf(0)<0?b.length:b.indexOf(0))).trim();
export function describeApp(bytes){
  need(bytes.length>=288,"Short application header read");
  if(bytes.every(x=>x===255))return {state:"empty"};
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(bytes[0]!==0xe9||bytes[1]===0||bytes[1]>16||v.getUint16(12,true)!==9||
      v.getUint32(28,true)<256||v.getUint32(32,true)!==0xabcd5432)return {state:"unknown"};
  const version=field(bytes.subarray(48,80)),project=field(bytes.subarray(80,112));
  if(!project||!version)return {state:"unknown"};
  return {state:"header",project,version,time:field(bytes.subarray(112,128)),
    date:field(bytes.subarray(128,144)),idf:field(bytes.subarray(144,176)),
    compatible:/^(ble2xbox|steam2xbox)$/i.test(project)&&/^pro[-_]/i.test(version)};
}
export async function inspectDevice(read){
  const result={layout:"unknown",selected:null,slots:[],warning:""};
  const table=await read(TABLE,4096);
  need(table.length===4096,"Short partition table read");
  if(table.every(x=>x===255)){result.layout="blank";return result;}
  try{checkTable(table);result.layout="compatible";}
  catch(e){result.layout="unsupported";result.warning=e.message;return result;}
  try{result.selected=bootSlot(await read(META,8192));}
  catch(e){result.warning=e.message;}
  for(const [index,address] of OTA.entries()){
    result.slots.push({index,address,...describeApp(await read(address,288))});
  }
  return result;
}
export function recommendMode(info){
  if(info.layout==="blank")return "install";
  const selected=info.slots.find(s=>s.address===info.selected);
  return info.layout==="compatible"&&selected?.compatible?"update":null;
}
