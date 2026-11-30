import test from 'node:test';
import assert from 'node:assert/strict';
import {byId} from '../src/exercises.js';
import {executionCadence} from '../src/training.js';
import {generate,updateRepetitionTargets,repetitionTarget} from '../src/generator.js';
import {newSequence,sequenceItem,orderSequencePhases,sequenceTimeline,SequenceRunner} from '../src/sequences.js';

test('cross-body mountain climbers count each alternating knee through the normal sequence runner',()=>{
 const exercise=byId['ex-6-18'];
 assert.equal(exercise.execution,'reps');
 assert.equal(executionCadence(exercise,3),2);
 const plan=newSequence({sets:2,reps:8});
 plan.items=[sequenceItem(exercise.id,plan.defaults)];
 const steps=sequenceTimeline(plan);
 assert.equal(steps[0].reps,8);assert.equal(steps[0].duration,16);
 let now=0;const runner=new SequenceRunner(plan,{},()=>now);
 runner.prepare();runner.begin();now=2000;assert.equal(runner.snapshot().rep,1);
 now=4000;assert.equal(runner.snapshot().rep,2);
 assert.ok(repetitionTarget(exercise,40,2).reps>0);
});
test('old timed sequences become counted on open using the saved speed, with an independent historic source',()=>{
 const plan=newSequence();
 plan.items=[{id:'old-item',exerciseId:'ex-6-18',mode:'time',seconds:40,reps:10,sets:3,rest:15}];
 const converted=orderSequencePhases(plan,{'ex-6-18':2});
 assert.equal(converted.items[0].mode,'reps');assert.equal(converted.items[0].reps,20);
 assert.equal(sequenceTimeline(converted,{'ex-6-18':2})[0].duration,40);
 assert.equal(plan.items[0].mode,'time');
 assert.deepEqual(orderSequencePhases(converted,{'ex-6-18':1}),converted);
 const custom=structuredClone(converted);custom.items[0].mode='time';
 assert.equal(orderSequencePhases(custom).items[0].mode,'time');
});
test('old Crossfit snapshots acquire repetition counters without changing their timetable or completed stages',()=>{
 const plan=generate({minutes:20,level:2,modality:'Cardio e core',warmup:false,cooldown:0,included:['ex-6-18']},{},44);
 const item=plan.blocks.flatMap(block=>block.items).find(item=>item.exercise.id==='ex-6-18');
 assert.ok(item);
 item.exercise={...item.exercise,execution:'time',recommendedReps:null};
 item.reps=null;item.cadence=null;
 const affected=plan.timeline.filter(step=>step.itemId===item.id&&step.kind==='work');
 for(const step of affected){step.exercise=structuredClone(item.exercise);step.reps=null;step.cadence=3}
 const previous=structuredClone(plan);
 const migrated=updateRepetitionTargets(plan);
 assert.equal(migrated.duration,plan.duration);
 for(const step of migrated.timeline.filter(step=>step.itemId===item.id&&step.kind==='work'))assert.ok(step.reps>0);
 assert.deepEqual(migrated.timeline.map(step=>[step.start,step.end]),previous.timeline.map(step=>[step.start,step.end]));
 assert.deepEqual(plan,previous);
 const elapsed=affected[0].end;
 const resumed=updateRepetitionTargets(plan,{from:elapsed});
 assert.deepEqual(resumed.timeline.filter(step=>step.start<elapsed),plan.timeline.filter(step=>step.start<elapsed));
});

