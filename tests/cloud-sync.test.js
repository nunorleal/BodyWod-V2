import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudSnapshot,mergeCloud,applyCloudSnapshot} from '../src/cloud-merge.js';
import {createCloudSync,validateSupabaseConnection} from '../src/cloud-sync.js';
import {emptyState} from '../src/storage.js';
import {generate} from '../src/generator.js';

const account='11111111-1111-4111-8111-111111111111';
const session=()=>({access_token:'test-access',refresh_token:'test-refresh',user:{id:account,email:'test@example.test'},expires_at:Math.floor(Date.now()/1000)+3600});
function localStore(state=emptyState()){
 return {state:structuredClone(state),async update(fn){const next=structuredClone(this.state);fn(next);this.state=next;return true}};
}
function deviceStorage(){let data=null;return {async read(){return structuredClone(data)},async write(next){data=structuredClone(next);return true}}}
function service(){
 let row=null,beforeWrite=null,offline=false;
 const paths=[];
 return {
  get row(){return row},set beforeWrite(fn){beforeWrite=fn},set offline(value){offline=value},paths,
  async fetch(url,options){
   if(offline)throw Error('offline');
   const path=new URL(url).pathname,body=options.body?JSON.parse(options.body):null;
   paths.push(path);
   const result=data=>new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json'}});
   if(path==='/auth/v1/token')return result(session());
   if(path==='/auth/v1/logout')return new Response(null,{status:204});
   assert.equal(options.headers.Authorization,'Bearer test-access');
   if(path==='/rest/v1/bodywod_sync')return result(row?[row]:[]);
   assert.equal(path,'/rest/v1/rpc/bodywod_sync_write');
   if(beforeWrite){const hook=beforeWrite;beforeWrite=null;await hook()}
   if(body.expected_revision!==(row?.revision||0))return result([]);
   row={revision:(row?.revision||0)+1,data:body.next_data};
   return result([{revision:row.revision}]);
  },
  remote(change){const data=structuredClone(row.data);change(data);row={revision:row.revision+1,data}}
 };
}
async function client(store,api,device=deviceStorage()){
 const sync=createCloudSync({store,device,fetchImpl:(...args)=>api.fetch(...args)});
 await sync.initialize();
 assert.equal(await sync.login('test@example.test','not-a-real-password'),true);
 return sync;
}

test('cloud configuration accepts public keys and rejects server secrets and extra URL paths',()=>{
 const url='https://example.supabase.co';
 assert.equal(validateSupabaseConnection(url,'sb_publishable_test').url,url);
 assert.throws(()=>validateSupabaseConnection(url,'sb_secret_test'));
 assert.throws(()=>validateSupabaseConnection(url+'/auth/v1','sb_publishable_test'));
 assert.throws(()=>validateSupabaseConnection('http://example.supabase.co','sb_publishable_test'));
 const jwt=role=>'eyJhbGciOiJIUzI1NiJ9.'+btoa(JSON.stringify({role}))+'.signature';
 assert.doesNotThrow(()=>validateSupabaseConnection(url,jwt('anon')));
 assert.throws(()=>validateSupabaseConnection(url,jwt('service_role')));
});

test('different offline edits, favourites, removals and annotations merge across two devices',async()=>{
 const original=emptyState(),plan=generate({minutes:20,level:1},{},17);
 original.saved=[plan];original.favorites=['one'];
 original.history=[{id:'record',date:'2026-11-30',plan,completedSteps:[],completedReps:{},rounds:{},changes:[],actualSeconds:60,notes:'',difficulty:null,calories:null}];
 const api=service(),a=localStore(original),b=localStore();
 const first=await client(a,api),second=await client(b,api);
 try{
  assert.deepEqual(b.state.saved,original.saved);
  await a.update(state=>{state.history[0].notes='Custou nas flexões';state.favorites=[]});
  await b.update(state=>{state.history[0].calories=325.5;state.saved[0].name='Nome novo'});
  assert.equal(await first.sync(),true);assert.equal(await second.sync(),true);assert.equal(await first.sync(),true);
  assert.equal(a.state.history[0].notes,'Custou nas flexões');
  assert.equal(a.state.history[0].calories,325.5);
  assert.equal(a.state.saved[0].name,'Nome novo');
  assert.deepEqual(b.state.favorites,[]);
  await a.update(state=>state.saved=[]);
  await first.sync();await second.sync();assert.deepEqual(b.state.saved,[]);
  assert.equal(b.state.history.length,1);
  assert.ok(api.paths.every(path=>path.startsWith('/auth/v1/')||path.startsWith('/rest/v1/bodywod_sync')||path==='/rest/v1/rpc/bodywod_sync_write'));
 }finally{first.stop();second.stop()}
});

test('compare-and-swap retry preserves remote changes and edits made while upload is in flight',async()=>{
 const api=service(),store=localStore(),sync=await client(store,api);
 try{
  await store.update(state=>state.favorites=['local']);
  api.beforeWrite=()=>api.remote(data=>data.favorites.remote=true);
  assert.equal(await sync.sync(),true);
  assert.deepEqual(new Set(store.state.favorites),new Set(['local','remote']));
  await store.update(state=>state.favorites.push('before-request'));
  api.beforeWrite=()=>store.update(state=>state.favorites.push('during-request'));
  assert.equal(await sync.sync(),true);
  assert.ok(store.state.favorites.includes('during-request'));
  assert.equal(await sync.sync(),true);
  assert.ok(api.row.data.favorites['during-request']);
 }finally{sync.stop()}
});

test('offline failure keeps local data pending and a restored session refreshes its tokens',async()=>{
 const api=service(),store=localStore(),device=deviceStorage(),sync=await client(store,api,device);
 try{
  assert.equal(sync.status.phase,'synced');
  api.offline=true;
  await store.update(state=>state.favorites.push('offline'));
  assert.equal(await sync.sync(),false);assert.equal(sync.status.phase,'error');assert.ok(store.state.favorites.includes('offline'));
  api.offline=false;
  const metadata=await device.read();metadata.session.expires_at=1;await device.write(metadata);
  const restored=createCloudSync({store,device,fetchImpl:(...args)=>api.fetch(...args)});
  await restored.initialize();assert.equal(await restored.sync(),true);assert.equal(restored.status.phase,'synced');
  assert.ok(api.row.data.favorites.offline);assert.ok((await device.read()).session.expires_at>1);
  await restored.logout();assert.equal(restored.status.connected,false);assert.equal(restored.status.phase,'disconnected');assert.ok(store.state.favorites.includes('offline'));
  restored.stop();
 }finally{sync.stop()}
});

test('cloud snapshots exclude the local session and login credentials and reject corrupt data',()=>{
 const state=emptyState();state.session={localOnly:true};state.privateConfig='local';
 const snapshot=cloudSnapshot(state);
 assert.equal(snapshot.session,undefined);assert.equal(snapshot.privateConfig,undefined);
 assert.throws(()=>applyCloudSnapshot(emptyState(),{...snapshot,history:{bad:{id:'bad'}}}));
 const base={note:'same',calories:null},local={note:'left',calories:null},remote={note:'same',calories:300};
 assert.deepEqual(mergeCloud(base,local,remote),{note:'left',calories:300});
});

test('a different account in another tab stops the old account from uploading',async()=>{
 const api=service(),store=localStore(),device=deviceStorage(),sync=await client(store,api,device);
 try{
  const metadata=await device.read();metadata.owner='22222222-2222-4222-8222-222222222222';await device.write(metadata);
  await store.update(state=>state.favorites=['should-stay-local']);
  assert.equal(await sync.sync(),false);assert.equal(sync.status.connected,false);
  assert.equal(api.row.data.favorites['should-stay-local'],undefined);
 }finally{sync.stop()}
});

test('failed local persistence does not acknowledge downloaded changes in durable sync metadata',async()=>{
 const api=service(),store=localStore(),device=deviceStorage(),sync=await client(store,api,device);
 try{
  const previous=(await device.read()).base;
  api.remote(data=>data.favorites.remote=true);
  store.status={persistent:false};
  assert.equal(await sync.sync(),true);
  assert.ok(store.state.favorites.includes('remote'));
  assert.deepEqual((await device.read()).base,previous);
  assert.match(sync.status.message,/por guardar/);
 }finally{sync.stop()}
});
