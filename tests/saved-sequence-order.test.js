import test from 'node:test';
import assert from 'node:assert/strict';
import {newSequence,sequenceItem,duplicateSequence,orderedSequencePlans,moveSavedSequence,saveSequencePlan,emptySequences,validateSequence} from '../src/sequences.js';
import {emptyState} from '../src/storage.js';
import {cloudSnapshot,applyCloudSnapshot,mergeCloud} from '../src/cloud-merge.js';
import {makeBackup,parseBackup} from '../src/backup.js';
import {installSequenceReordering} from '../src/sequence-drag.js';
function plan(name){const result=newSequence();result.name=name;result.items=[sequenceItem('sequence-rest')];return result}

test('manual saved-plan order survives JSONB object key changes and JSON export/import',()=>{
 const data=emptySequences();data.plans=[plan('Treino 2'),plan('Treino 3'),plan('Treino 1')];
 const [a,b,c]=data.plans.map(plan=>plan.id),original=structuredClone(data.plans);
 data.plans=moveSavedSequence(data.plans,c,a);
 assert.deepEqual(data.plans.map(plan=>plan.id),[c,a,b]);
 assert.deepEqual(data.plans.map(plan=>plan.position),[0,1,2]);
 assert.deepEqual(original.map(plan=>plan.name),['Treino 2','Treino 3','Treino 1']);
 const state=emptyState();state.fittempoSequences=data;
 const snapshot=cloudSnapshot(state);
 snapshot.sequencePlans=Object.fromEntries(Object.entries(snapshot.sequencePlans).sort(([a],[b])=>a.localeCompare(b)));
 const restored=applyCloudSnapshot(emptyState(),JSON.parse(JSON.stringify(snapshot)));
 assert.deepEqual(restored.fittempoSequences.plans.map(plan=>plan.id),[c,a,b]);
 assert.deepEqual(parseBackup(JSON.stringify(makeBackup(restored,'1.63'))).fittempoSequences.plans.map(plan=>plan.id),[c,a,b]);
});
test('editing a reordered plan retains its position, while duplicates and new plans go at the end',()=>{
 const data=emptySequences();data.plans=[plan('Primeiro'),plan('Segundo'),plan('Terceiro')];
 const id=data.plans[0].id;
 data.draft=structuredClone(data.plans[0]);
 data.plans=moveSavedSequence(data.plans,id,data.plans[2].id,true);
 data.draft.name='Nome editado';data.draft.items[0].seconds=35;
 saveSequencePlan(data);
 assert.equal(data.plans[2].id,id);assert.equal(data.plans[2].name,'Nome editado');
 assert.equal(data.plans[2].items[0].seconds,35);assert.equal(data.draft.position,2);
 data.draft=duplicateSequence(data.plans[0]);
 assert.equal(data.draft.position,undefined);
 saveSequencePlan(data);
 assert.equal(data.plans[3].id,data.draft.id);assert.equal(data.plans[3].position,3);
 assert.equal(data.plans[0].name,'Segundo');
 assert.throws(()=>validateSequence({...data.plans[0],position:-1}));
});
test('a remote edit and local reordering merge without losing the name or chosen order',()=>{
 const state=emptyState();state.fittempoSequences=emptySequences();
 state.fittempoSequences.plans=[plan('Um'),plan('Dois')];
 const base=cloudSnapshot(state),local=structuredClone(state),remote=structuredClone(state);
 local.fittempoSequences.plans=moveSavedSequence(local.fittempoSequences.plans,local.fittempoSequences.plans[1].id,local.fittempoSequences.plans[0].id);
 remote.fittempoSequences.plans[0].name='Nome remoto';
 const merged=mergeCloud(base,cloudSnapshot(local),cloudSnapshot(remote)),restored=applyCloudSnapshot(state,merged);
 assert.equal(restored.fittempoSequences.plans[0].id,local.fittempoSequences.plans[0].id);
 assert.equal(restored.fittempoSequences.plans[1].name,'Nome remoto');
});
test('the shared drag handler supports saved-plan keyboard controls independently of exercise rows',()=>{
 const listeners={},moves=[],focus=[];
 const group={querySelectorAll:()=>rows};
 const rows=['a','b','c'].map(id=>{
  const handle={focus:()=>focus.push(id)};
  const row={dataset:{savedId:id},closest:selector=>selector==='.saved-list'?group:null,querySelector:()=>handle};
  handle.closest=selector=>selector==='[data-saved-drag]'?handle:selector==='.saved-row'?row:null;
  row.handle=handle;return row;
 });
 const root={addEventListener:(event,fn)=>listeners[event]=fn,removeEventListener(){},querySelectorAll:()=>rows};
 const controls=installSequenceReordering(root,(...args)=>moves.push(args),{handles:'[data-saved-drag]',rows:'.saved-row',group:'.saved-list',key:'savedId'});
 listeners.keydown({key:'ArrowUp',target:rows[2].handle,preventDefault(){}});
 assert.deepEqual(moves,[['c','b',false]]);assert.deepEqual(focus,['c']);
 assert.deepEqual(orderedSequencePlans([{id:'b',position:0},{id:'a',position:0}]).map(plan=>plan.id),['a','b']);
 controls.destroy();
});


test('saved-plan pointer dragging commits a new position and removes its visual preview',()=>{
 const old=Object.fromEntries(['document','requestAnimationFrame','cancelAnimationFrame'].map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
 const listeners={},moves=[];let removed=false;
 const classes=()=>({add(){},remove(){}});
 const group={querySelectorAll:()=>rows};
 const rows=['a','b','c'].map((id,index)=>{
  const handle={setPointerCapture(){},hasPointerCapture:()=>false,releasePointerCapture(){}};
  const row={dataset:{savedId:id},classList:classes(),closest:()=>group,getBoundingClientRect:()=>({top:index*80,left:0,height:80,width:300}),cloneNode:()=>({style:{},removeAttribute(){},querySelectorAll:()=>[],classList:classes(),setAttribute(){},remove(){removed=true}})};
  handle.closest=selector=>selector==='[data-saved-drag]'?handle:row;
  row.handle=handle;return row;
 });
 const root={addEventListener:(name,fn)=>listeners[name]=fn,removeEventListener(){}};
 try{
  Object.defineProperty(globalThis,'document',{configurable:true,value:{body:{classList:classes(),append(){}}}});
  Object.defineProperty(globalThis,'requestAnimationFrame',{configurable:true,value:()=>1});
  Object.defineProperty(globalThis,'cancelAnimationFrame',{configurable:true,value:()=>{}});
  const controls=installSequenceReordering(root,(...args)=>moves.push(args),{handles:'[data-saved-drag]',rows:'.saved-row',group:'.saved-list',key:'savedId'});
  listeners.pointerdown({target:rows[2].handle,button:0,isPrimary:true,pointerId:1,clientY:190,preventDefault(){}});
  listeners.pointermove({pointerId:1,clientY:20,preventDefault(){}});
  listeners.pointerup({pointerId:1,preventDefault(){}});
  assert.deepEqual(moves,[['c','a',false]]);assert.equal(removed,true);
  controls.destroy();
 }finally{
  for(const [name,descriptor] of Object.entries(old))if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];
 }
});

