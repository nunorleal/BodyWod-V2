export function validateWorkoutFeedback(record){
 if(record.notes!==undefined&&(typeof record.notes!=='string'||record.notes.length>2000))throw Error('As notas podem ter até 2000 caracteres.');
 if(record.difficulty!==undefined&&record.difficulty!==null&&(!Number.isInteger(record.difficulty)||record.difficulty<1||record.difficulty>10))throw Error('Escolhe uma dificuldade de 1 a 10.');
 if(record.calories!==undefined&&record.calories!==null&&(!Number.isFinite(record.calories)||record.calories<0||record.calories>100000))throw Error('Indica entre 0 e 100000 kcal.');
 return record;
}
export function readWorkoutFeedback(form){
 const optionalNumber=name=>{
  const raw=String(form.get(name)??'').trim();
  if(!raw)return null;
  if(!/^\d+(?:[.,]\d{1,2})?$/.test(raw))throw Error('Verifica os valores do treino.');
  return Number(raw.replace(',','.'));
 };
 return validateWorkoutFeedback({notes:String(form.get('notes')??'').trim(),difficulty:optionalNumber('difficulty'),calories:optionalNumber('calories')});
}
export function retainWorkoutFeedback(current=[],incoming=[]){
 const key=record=>{
  const {notes,difficulty,calories,...original}=record;
  return record.id||JSON.stringify(original);
 };
 const previous=new Map(current.map(record=>[key(record),record]));
 return incoming.map(record=>{
  const old=previous.get(key(record));
  if(!old)return record;
  return {...record,...Object.fromEntries(['notes','difficulty','calories'].filter(field=>old[field]!==undefined).map(field=>[field,old[field]]))};
 });
}
