import test from "node:test";
import assert from "node:assert/strict";
import {stepStates} from "../src/steps.js";
test("wizard gates future steps and marks completed prerequisites",()=>{
  let s=stepStates({deviceReady:false,firmwareReady:false,active:3});
  assert.equal(s.open,1);assert.deepEqual(s.states,["active","pending","pending"]);
  s=stepStates({deviceReady:true,firmwareReady:false,active:2});
  assert.deepEqual(s.states,["ok","active","pending"]);
  s=stepStates({deviceReady:true,firmwareReady:true,active:3,busy:true});
  assert.deepEqual(s.states,["ok","ok","busy"]);assert.equal(s.open,3);
});
test("prior stage can be reopened and lost connection resets progression",()=>{
  assert.equal(stepStates({deviceReady:true,firmwareReady:true,active:1}).open,1);
  assert.equal(stepStates({deviceReady:false,firmwareReady:true,active:3}).open,1);
});
test("completed flash retains OK after reset disconnect; failures are visible",()=>{
  assert.deepEqual(stepStates({deviceReady:false,firmwareReady:false,verified:true,active:3}).states,["ok","ok","ok"]);
  assert.deepEqual(stepStates({deviceReady:true,firmwareReady:true,active:3,failed:3}).states,["ok","ok","error"]);
});
