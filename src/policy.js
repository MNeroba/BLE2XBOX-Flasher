// Public firmware format and partition contract, independent of private firmware.
export const FLASH = 0x1000000, SLOT = 0x400000, OTA = [0x20000,0x420000];
export const TABLE = 0x8000, META = 0x10000;
const view = b => new DataView(b.buffer,b.byteOffset,b.byteLength);
const str = b => new TextDecoder().decode(b.subarray(0,b.indexOf(0)>=0?b.indexOf(0):b.length));
export function need(ok,message){if(!ok)throw new Error(message);}
export async function sha256(b){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");}
export function equal(a,b){return a.length===b.length&&a.every((v,i)=>v===b[i]);}
export function imageInfo(b, app=true){
  need(b.length>=32&&b[0]===0xe9,"Not an ESP image");
  const v=view(b); need(v.getUint16(12,true)===9,"Image is not ESP32-S3");
  const count=b[1];need(count>=1&&count<=16,"Invalid segment count");
  let p=24,checksum=0xef;
  for(let i=0;i<count;i++){
    need(p+8<=b.length,"Truncated segment header");
    const n=v.getUint32(p+4,true); p+=8;
    need(n<=b.length-p,"Truncated segment");
    if(i===0&&app)need(n>=80,"Missing application descriptor");
    for(let k=p;k<p+n;k++)checksum^=b[k]; p+=n;
  }
  const aligned=(p+16)&~15;
  need(aligned<=b.length&&b[aligned-1]===checksum,"ESP image checksum mismatch");
  need(b[23]===0||b[23]===1,"Unsupported ESP image format");
  const size=aligned+(b[23]===1?32:0);
  need(size<=b.length,"Truncated SHA-256");
  let project="",version="";
  if(app){
    need(b.length>=112&&v.getUint32(32,true)===0xabcd5432,"Not an application image");
    version=str(b.subarray(48,80));project=str(b.subarray(80,112));
    need(/^(ble2xbox|steam2xbox)$/i.test(project),"Not a recognized BLE2Xbox application: "+project);
    need(/^pro[-_]/i.test(version),"Only the Pro board image is supported");
    need(size<=SLOT,"Application exceeds slot size");
  }
  return {project,version,size,hash:b[23]===1,hashStart:aligned};
}
export async function checkedImage(b,app=true,allowPadding=false){
  const i=imageInfo(b,app);
  need(allowPadding||i.size===b.length,"Unexpected data after image (signed or merged image?)");
  if(i.hash){
    const h=await sha256(b.subarray(0,i.hashStart));
    const actual=Array.from(b.subarray(i.hashStart,i.size),x=>x.toString(16).padStart(2,"0")).join("");
    need(h===actual,"ESP image SHA-256 mismatch");
  }
  return {...i,data:b.slice(0,i.size)};
}
const expected=[
  [1,2,0x9000,0x6000,"nvs"],[1,1,0xf000,0x1000,"phy_init"],
  [1,0,0x10000,0x2000,"otadata"],[0,0x10,0x20000,SLOT,"ota_0"],
  [0,0x11,0x420000,SLOT,"ota_1"]
];
export function checkTable(b){
  need(b.length>=192&&b.length<=4096,"Partition table must fit its single 4 KiB sector");const v=view(b);
  expected.forEach(([t,s,o,n,label],i)=>{
    const p=i*32;
    need(v.getUint16(p,true)===0x50aa&&b[p+2]===t&&b[p+3]===s&&
      v.getUint32(p+4,true)===o&&v.getUint32(p+8,true)===n&&
      str(b.subarray(p+12,p+28))===label&&
      b.subarray(p+12+label.length,p+28).every(x=>x===0)&&v.getUint32(p+28,true)===0,
      "Incompatible partition layout at "+label);
  });
  const end=160, magic=v.getUint16(end,true);
  need(magic===0xffff||magic===0xebeb,"Unexpected extra partition");
  const tail=magic===0xebeb?192:160;
  need(b.subarray(tail).every(x=>x===255),"Unexpected partition table data");
  if(magic===0xebeb){
    need(b.subarray(end+2,end+16).every(x=>x===255),"Malformed partition digest");
    // All five records are canonical and checked byte-for-byte above. This
    // MD5 is the digest of the 160 canonical ESP-IDF partition entry bytes.
    const expectedDigest="65f086e48c124230f3b6653be66a0bdc";
    const actual=Array.from(b.subarray(end+16,end+32),x=>x.toString(16).padStart(2,"0")).join("");
    need(actual===expectedDigest,"Partition table MD5 mismatch");
  }
  return true;
}
// ESP ROM crc32_le(UINT32_MAX, seq, 4): complemented input/output.
export function otaCrc(seq){
  let c=0;
  for(let i=0;i<4;i++){c^=(seq>>>(8*i))&255;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}
  return (~c)>>>0;
}
export function bootSlot(b){
  need(b.length===8192,"OTA metadata size mismatch");const v=view(b);
  const items=[];
  for(const p of [0,4096]){
    const seq=v.getUint32(p,true),state=v.getUint32(p+24,true),crc=v.getUint32(p+28,true);
    if(b.subarray(p,p+32).every(x=>x===255))continue;
    need(seq>0&&seq<0xffffffff&&crc===otaCrc(seq),"Invalid OTA metadata; use recovery/CLI");
    need([0,1,2,3,4,0xffffffff].includes(state),"Unknown OTA state");
    if(state===3||state===4)continue;
    need(state===2||state===0xffffffff,"Pending or new OTA image; boot and confirm it first");
    items.push(seq);
  }
  if(!items.length){
    need(b.every(x=>x===255),"No stable boot slot");return OTA[0];
  }
  need(items.length!==2||items[0]!==items[1],"Ambiguous OTA sequence");
  return OTA[(Math.max(...items)-1)%2];
}
export function securityOK(s){
  need(s&&s.chipId===9&&Number.isInteger(s.flashCryptCnt)&&s.flashCryptCnt>=0&&s.flashCryptCnt<=7&&s.parsedFlags&&
    s.parsedFlags.SECURE_BOOT_EN===false&&s.parsedFlags.SECURE_DOWNLOAD_ENABLE===false,
    "Protected or unknown device security state; unsupported");
  let n=s.flashCryptCnt,parity=0;while(n){parity^=n&1;n>>>=1;}
  need(!parity,"Flash encryption is enabled");
}
export function updatePlan(app,address){
  need(OTA.includes(address)&&app.length>0&&app.length<=SLOT,"Unsafe app write range");
  return [{address,data:app}];
}
export async function recognize(b,name){
  if(b.length>OTA[0]+112&&b[0]===0xe9&&b[TABLE]===0xaa&&b[TABLE+1]===0x50){
    checkTable(b.subarray(TABLE,TABLE+4096));
    const boot=await checkedImage(b.subarray(0,TABLE),false,true);
    need(b.subarray(boot.size,TABLE).every(x=>x===255),"Unexpected data after bootloader");
    need(b.subarray(0x9000,META).every(x=>x===255),"Merged file contains NVS or PHY data; not a clean installer");
    need(b.subarray(META+8192,OTA[0]).every(x=>x===255),"Unexpected data before application");
    const app=await checkedImage(b.subarray(OTA[0]),true,true);
    need(b.length<=OTA[0]+SLOT&&b.subarray(OTA[0]+app.size).every(x=>x===255),"Unexpected merged image tail");
    need(bootSlot(b.subarray(META,META+8192))===OTA[0],"Merged image does not select ota_0");
    return {name,kind:"merged",app,full:b};
  }
  const app=await checkedImage(b);
  return {name,kind:"app",app};
}
