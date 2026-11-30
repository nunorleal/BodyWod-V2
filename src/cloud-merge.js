import {emptyState} from './storage.js';
import {parseBackup} from './backup.js';
import {emptySequences,orderedSequencePlans} from './sequences.js';

const cloudFields=['saved','history','favorites','excluded','exerciseCadences','sequencePlans','sequenceHistory','sequenceCadences','verifiedCadences','counterHistory'];
const cloudObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const cloudEqual=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

function cloudRecordKey(record){
 if(record.id)return record.id;
 const {notes,difficulty,calories,...identity}=record;
 return 'legacy:'+JSON.stringify(identity);
}

export function cloudSnapshot(state){
 const records=items=>Object.fromEntries((items||[]).map(record=>[cloudRecordKey(record),structuredClone(record)]));
 const membership=items=>Object.fromEntries((items||[]).map(id=>[id,true]));
 return {version:1,
  saved:records(state.saved),history:records(state.history),
  favorites:membership(state.favorites),excluded:membership(state.excluded),
  exerciseCadences:structuredClone(state.exerciseCadences||{}),
  sequencePlans:records(state.fittempoSequences?.plans),sequenceHistory:records(state.fittempoSequences?.history),
  sequenceCadences:structuredClone(state.fittempoSequences?.cadences||{}),verifiedCadences:structuredClone(state.fittempoSequences?.verifiedCadences||{}),
  counterHistory:records(state.fittempo?.history)
 };
}

// Compare with the last shared version so offline edits and removals propagate.
// Different fields are merged. A concurrent change to the same field uses local.
export function mergeCloud(base,local,remote){
 if(cloudEqual(local,base))return structuredClone(remote);
 if(cloudEqual(remote,base)||cloudEqual(local,remote))return structuredClone(local);
 if(cloudObject(local)&&cloudObject(remote)){
  const keys=new Set([...Object.keys(remote),...Object.keys(local)]);
  return Object.fromEntries([...keys].map(key=>[key,mergeCloud(base?.[key],local[key],remote[key])]).filter(([,value])=>value!==undefined));
 }
 // An edit made concurrently with a removal keeps the edited record.
 return structuredClone(local===undefined?remote:local);
}

export function applyCloudSnapshot(state,snapshot){
 if(snapshot?.version!==1||cloudFields.some(field=>!cloudObject(snapshot[field]))||Object.keys(snapshot).some(key=>key!=='version'&&!cloudFields.includes(key)))throw Error('Dados de sincronização inválidos.');
 for(const field of ['favorites','excluded'])if(Object.values(snapshot[field]).some(value=>value!==true))throw Error('Favoritos de sincronização inválidos.');
 const next=structuredClone(state);
 next.saved=Object.values(snapshot.saved);next.history=Object.values(snapshot.history);
 next.favorites=Object.keys(snapshot.favorites);next.excluded=Object.keys(snapshot.excluded);
 next.exerciseCadences=structuredClone(snapshot.exerciseCadences);
 const hasSequences=next.fittempoSequences||['sequencePlans','sequenceHistory','sequenceCadences','verifiedCadences'].some(key=>Object.keys(snapshot[key]).length);
 if(hasSequences){
  next.fittempoSequences??=emptySequences();
  Object.assign(next.fittempoSequences,{plans:orderedSequencePlans(Object.values(snapshot.sequencePlans)),history:Object.values(snapshot.sequenceHistory),cadences:structuredClone(snapshot.sequenceCadences),verifiedCadences:structuredClone(snapshot.verifiedCadences)});
 }
 if(next.fittempo||Object.keys(snapshot.counterHistory).length){next.fittempo??={};next.fittempo.history=Object.values(snapshot.counterHistory)}
 return parseBackup(next);
}

export function validateCloudSnapshot(snapshot){
 applyCloudSnapshot(emptyState(),snapshot);
 return snapshot;
}
