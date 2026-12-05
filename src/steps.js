// UI-only state. It cannot authorize any USB write.
export function stepStates({deviceReady,firmwareReady,busy=false,active=1,verified=false,failed=0}){
  const done=verified?[true,true,true]:[deviceReady,deviceReady&&firmwareReady,false];
  const unlocked=verified?[true,true,true]:[true,deviceReady,deviceReady&&firmwareReady];
  const next=verified?3:!deviceReady?1:!firmwareReady?2:3;
  const open=unlocked[active-1]?active:next;
  return {open,done,unlocked,states:done.map((ok,i)=>failed===i+1?"error":ok?"ok":busy&&open===i+1?"busy":open===i+1?"active":"pending")};
}
