// Connection/session metadata lives separately from workout exports.
export async function openCloudDevice(){
 let database;
 try{
  database=await new Promise((resolve,reject)=>{
   const request=indexedDB.open('bodywod-cloud',1);
   let blocked=false;
   request.onupgradeneeded=()=>request.result.createObjectStore('connection');
   request.onerror=()=>reject(request.error);
   request.onblocked=()=>{blocked=true;reject(Error('Gravação da ligação bloqueada.'))};
   request.onsuccess=()=>{if(blocked){request.result.close();return}database=request.result;database.onversionchange=()=>database.close();resolve(database)};
  });
 }catch{return {read:async()=>null,write:async()=>false}}
 return {
  read(){return new Promise((resolve,reject)=>{
   const transaction=database.transaction('connection','readonly'),request=transaction.objectStore('connection').get('current');
   transaction.oncomplete=()=>resolve(request.result||null);
   transaction.onabort=()=>reject(transaction.error);
  })},
  write(value){return new Promise((resolve,reject)=>{
   const transaction=database.transaction('connection','readwrite');
   transaction.objectStore('connection').put(structuredClone(value),'current');
   transaction.oncomplete=()=>resolve(true);
   transaction.onabort=()=>reject(transaction.error);
  })}
 };
}
