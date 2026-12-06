import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneFrame,sceneKinds,idleFrame} from '../shared/scenes.js';
import {assemble,PRESETS} from '../shared/studio-engine.js';
test('depth scenes cross text briefly then clear and preserve the turn direction',()=>{
 for(const kind of sceneKinds){
  for(let t=0;t<10;t+=.1){const f=sceneFrame(kind,t);for(const field of ['zoom','shift','lift','yaw'])assert.ok(Number.isFinite(f[field]),kind+':'+field);}
  assert.equal(sceneFrame(kind,10).done,true);
 }
 assert.ok(sceneFrame('rain',3).zoom>1.5);
 assert.ok(sceneFrame('rain',8).zoom<.25);
 assert.equal(sceneFrame('rain',3).foreground,true);
 assert.equal(sceneFrame('left',6).arrow,'←');
 assert.ok(sceneFrame('left',7).shift<0);
 assert.ok(sceneFrame('right',7).shift>0);
 assert.ok(sceneFrame('forward',7).yaw>3);
 assert.ok(sceneFrame('forward',8).zoom<.1);
});
test('upstream cat gains articulated running, waving and sleepy eyes',()=>{
 const cfg=PRESETS.find(p=>p.id==='nyangkku').cfg;
 const pose=state=>assemble(cfg,{state,t:.1,speech:0});
 const idle=pose('idle'), running=pose('running'), sleeping=pose('sleeping'), waving=pose('wave');
 const pick=(parts,cat)=>parts.filter(p=>p.cat===cat);
 assert.notDeepEqual(pick(idle,'legs'),pick(running,'legs'));
 assert.notDeepEqual(pick(idle,'arms'),pick(waving,'arms'));
 assert.ok(pick(sleeping,'eyes')[0].s[1]<pick(idle,'eyes')[0].s[1]);
 assert.equal(idleFrame(24).state,'sleeping');
});
