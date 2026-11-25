import test from 'node:test';
import assert from 'node:assert/strict';
import {readWorkoutFeedback,validateWorkoutFeedback,retainWorkoutFeedback} from '../src/workout-log.js';
import {makeBackup,parseBackup} from '../src/backup.js';
import {emptyState} from '../src/storage.js';
import {emptySequences,sequenceItem} from '../src/sequences.js';

test('workout feedback distinguishes missing calories from zero and accepts Portuguese decimals',()=>{
 assert.deepEqual(readWorkoutFeedback(new Map([['notes','  Lunges difíceis  '],['difficulty','8'],['calories','345,50']])),{notes:'Lunges difíceis',difficulty:8,calories:345.5});
 assert.deepEqual(readWorkoutFeedback(new Map()),{notes:'',difficulty:null,calories:null});
 assert.equal(readWorkoutFeedback(new Map([['calories','0']])).calories,0);
 for(const calories of ['-1','NaN','10 kcal','100001'])assert.throws(()=>readWorkoutFeedback(new Map([['calories',calories]])));
 for(const difficulty of [0,11,1.5,'8'])assert.throws(()=>validateWorkoutFeedback({difficulty}));
 assert.throws(()=>validateWorkoutFeedback({notes:'x'.repeat(2001)}));
});

test('counter synchronization retains annotations for modern and legacy records without adding removed records',()=>{
 const legacy={date:'24/11',sets:3,reps:30,tempo:'60 BPM'};
 const modern={...legacy,id:'counter'};
 const previous=[{...legacy,notes:'Ajustar',difficulty:8,calories:0},{...modern,notes:'',difficulty:null,calories:null}];
 const live=[{...modern},structuredClone(legacy),{...legacy,id:'new'}];
 const result=retainWorkoutFeedback(previous,live);
 assert.deepEqual(result,[{...modern,notes:'',difficulty:null,calories:null},{...legacy,notes:'Ajustar',difficulty:8,calories:0},{...legacy,id:'new'}]);
 assert.equal(live[0].notes,undefined);
 assert.deepEqual(retainWorkoutFeedback(previous,[]),[]);
});

test('backups preserve sequence and counter annotations, accept old workouts and reject invalid feedback',()=>{
 const state=emptyState(),sequences=emptySequences();
 sequences.draft.items=[sequenceItem('sequence-rest')];
 sequences.history=[{id:'done',date:'2026-11-25',duration:60,plan:structuredClone(sequences.draft),notes:'Bom ritmo',difficulty:6,calories:120.5}];
 state.fittempoSequences=sequences;
 state.fittempo={history:[{date:'25/11',sets:2,reps:20,tempo:'60 BPM',notes:'Difícil',difficulty:9,calories:200}]};
 const parsed=parseBackup(JSON.stringify(makeBackup(state,'1.58')));
 assert.deepEqual(parsed,state);
 const bad=structuredClone(state);bad.fittempoSequences.history[0].difficulty=99;
 assert.throws(()=>parseBackup(bad));
 const legacy=structuredClone(state);
 for(const record of [legacy.fittempo.history[0],legacy.fittempoSequences.history[0]])for(const key of ['notes','difficulty','calories'])delete record[key];
 assert.doesNotThrow(()=>parseBackup(legacy));
});

