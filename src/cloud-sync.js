import {cloudSnapshot,mergeCloud,applyCloudSnapshot,validateCloudSnapshot} from './cloud-merge.js';
import {emptyState} from './storage.js';

export function validateSupabaseConnection(url,key){
 let address;
 try{address=new URL(String(url).trim())}catch{throw Error('Indica o URL do projeto Supabase.')}
 if(address.protocol!=='https:'||address.username||address.password||address.pathname!=='/'||address.search||address.hash)throw Error('Usa o URL HTTPS do projeto, sem caminhos adicionais.');
 const publicKey=String(key).trim();
 let anonymous=false;
 if(publicKey.startsWith('eyJ')){
  try{anonymous=JSON.parse(atob(publicKey.split('.')[1].replaceAll('-','+').replaceAll('_','/'))).role==='anon'}catch{}
 }
 if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publicKey)&&!anonymous)throw Error('Usa a chave pública publishable ou anon do projeto.');
 return {url:address.origin,key:publicKey};
}

export function createCloudSync({store,device,onChange=()=>{},onApplied=()=>{},fetchImpl=globalThis.fetch}){
 let connection={url:'https://tcbfryvvithxghwmydof.supabase.co',key:'sb_publishable_kGI0vL9mc73fjrp_1llk8g_Ca-vM_Wv'},session=null,base=null,owner=null,lastSync=null,active=null,timer=null,message='Configura a ligação ao projeto Rotas NL.',deviceSaved=true,phase='disconnected';
 const empty=cloudSnapshot(emptyState());
 const configuration=()=>({connection,session,base,owner,lastSync});
 function notify(text,nextPhase){message=text;if(nextPhase)phase=nextPhase;onChange()}
 async function persistDevice(){
  try{deviceSaved=await device.write(configuration())!==false}catch{deviceSaved=false}
 }
 async function request(path,{method='GET',body,authenticated=false,retry=true}={}){
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
  let response;
  try{
   response=await fetchImpl(connection.url+path,{method,signal:controller.signal,headers:{apikey:connection.key,'Content-Type':'application/json',...(authenticated?{Authorization:'Bearer '+session.access_token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  }catch{throw Error('Sem ligação ao Supabase. A sincronização será retomada quando houver rede.')}
  finally{clearTimeout(timeout)}
  const raw=await response.text();
  let result;
  try{result=raw?JSON.parse(raw):null}catch{throw Error('Resposta inesperada do Supabase.')}
  if(!response.ok){
   if(response.status===401&&authenticated&&retry){await refresh();return request(path,{method,body,authenticated,retry:false})}
   if(response.status===401||result?.error_code==='invalid_credentials')throw Error('Confirma o email e a palavra-passe da conta Rotas NL.');
   if(['PGRST202','PGRST205','42P01'].includes(result?.code))throw Error('Falta preparar as tabelas BodyWOD no Supabase. Executa o ficheiro supabase/bodywod.sql.');
   if(response.status===429)throw Error('Demasiadas tentativas. Aguarda um momento e volta a tentar.');
   if(response.status===403)throw Error('O Supabase recusou o acesso aos dados BodyWOD. Verifica as regras de acesso.');
   throw Error('O Supabase não concluiu o pedido. Tenta novamente.');
  }
  return result;
 }
 async function adoptSession(result){
  if(!result?.access_token||!result.refresh_token||!result.user?.id)throw Error('A sessão recebida é inválida.');
  if(owner!==result.user.id){base=null;lastSync=null}
  owner=result.user.id;
  session={access_token:result.access_token,refresh_token:result.refresh_token,user:{id:owner,email:result.user.email||''},expires_at:result.expires_at||Math.floor(Date.now()/1000)+(result.expires_in||3600)};
  await persistDevice();
 }
 async function refresh(){
  const result=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token}});
  await adoptSession(result);
 }
 async function performSync(){
  if(!session)return false;
  notify('A sincronizar os treinos…','syncing');
  const latest=await device.read().catch(()=>null);
  if(latest&&(latest.connection?.url!==connection.url||latest.owner!==owner)){
   session=null;notify('A conta foi alterada noutra janela. Volta a entrar para sincronizar.','disconnected');return false;
  }
  if(latest?.connection?.url===connection.url&&latest.owner===owner){
   if(!latest.session){session=null;notify('Sessão terminada neste dispositivo.','disconnected');return false}
   session=latest.session;
   // Each tab has its own local edits, so its last shared snapshot stays local.
  }
  if(session.expires_at<Date.now()/1000+60)await refresh();
  for(let attempt=0;attempt<5;attempt++){
   const rows=await request('/rest/v1/bodywod_sync?select=revision,data&user_id=eq.'+encodeURIComponent(owner),{authenticated:true});
   if(!Array.isArray(rows)||rows.length>1)throw Error('Resposta de sincronização inválida.');
   const remote=rows[0]?validateCloudSnapshot(rows[0].data):empty,revision=rows[0]?.revision||0;
   if(!Number.isSafeInteger(revision)||revision<0)throw Error('Revisão de sincronização inválida.');
   const local=cloudSnapshot(store.state),merged=mergeCloud(base||empty,local,remote);
   validateCloudSnapshot(merged);
   if(JSON.stringify(merged)!==JSON.stringify(remote)||!rows.length){
    const written=await request('/rest/v1/rpc/bodywod_sync_write',{method:'POST',authenticated:true,body:{expected_revision:revision,next_data:merged}});
    if(!Array.isArray(written))throw Error('Resposta de gravação inválida.');
    if(!written.length)continue;
   }
   // Preserve edits made while the request was in flight.
   const latestLocal=cloudSnapshot(store.state),applied=mergeCloud(local,latestLocal,merged);
   const changed=JSON.stringify(latestLocal)!==JSON.stringify(applied);
   if(changed){await store.update(state=>Object.assign(state,applyCloudSnapshot(state,applied)));onApplied()}
   base=merged;lastSync=new Date().toISOString();
   if(store.status?.persistent===false){
    notify('Treinos sincronizados. Existem dados por guardar neste dispositivo.','synced');
   }else{
    await persistDevice();
    notify(deviceSaved?'Treinos sincronizados.':'Treinos sincronizados. Volta a entrar na conta após fechares esta página.','synced');
   }
   if(JSON.stringify(applied)!==JSON.stringify(merged))schedule();
   return true;
  }
  throw Error('Os dados mudaram noutro dispositivo. Tenta sincronizar novamente.');
 }
 async function sync(){
  clearTimeout(timer);
  if(active)return active;
  if(!connection||!session)return false;
  active=(async()=>{
   try{
    if(globalThis.navigator?.locks)return await navigator.locks.request('bodywod-cloud-sync',performSync);
    return await performSync();
   }catch(error){notify(error.message,'error');return false}
   finally{active=null;onChange()}
  })();
  return active;
 }
 function schedule(){
  if(!session||JSON.stringify(cloudSnapshot(store.state))===JSON.stringify(base))return;
  if(phase!=='error')notify('Alterações por sincronizar.','pending');
  clearTimeout(timer);timer=setTimeout(()=>{void sync()},1800);
 }
 return {
  get status(){return {configured:!!connection,connected:!!session,busy:!!active,phase,email:session?.user.email||'',message,lastSync,deviceSaved}},
  get connection(){return connection?{...connection}:null},
  async initialize(){
   try{
    const saved=await device.read();
    if(saved?.connection){
     connection=validateSupabaseConnection(saved.connection.url,saved.connection.key);
     if(saved.base)validateCloudSnapshot(saved.base);
     session=saved.session||null;base=saved.base||null;owner=saved.owner||null;lastSync=saved.lastSync||null;
    }
   }catch{notify('Configura novamente a ligação ao Supabase.','error');return}
   notify(session?'Sincronização pendente.':connection?'Entra na tua conta para sincronizar.':message,session?'pending':'disconnected');
   if(session)void sync();
  },
  async configure(url,key){
   if(active)throw Error('Aguarda que a sincronização termine.');
   const next=validateSupabaseConnection(url,key);
   if(connection?.url!==next.url||connection?.key!==next.key){session=null;base=null;owner=null;lastSync=null}
   connection=next;await persistDevice();notify('Projeto configurado. Entra na tua conta Rotas NL.','disconnected');
  },
  async login(email,password){
   if(active)throw Error('Aguarda que a sincronização termine.');
   if(!connection)throw Error('Configura primeiro o projeto Rotas NL.');
   const result=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email:String(email).trim(),password:String(password)}});
   await adoptSession(result);notify('Conta ligada.','pending');return sync();
  },
  async sendCode(email){
   if(!connection)throw Error('Configura primeiro o projeto Rotas NL.');
   await request('/auth/v1/otp',{method:'POST',body:{email:String(email).trim(),create_user:false}});
   notify('Consulta o email e introduz o código. O modelo de email do projeto deve incluir {{ .Token }}.');
  },
  async verifyCode(email,code){
   if(!connection)throw Error('Configura primeiro o projeto Rotas NL.');
   const result=await request('/auth/v1/verify',{method:'POST',body:{email:String(email).trim(),token:String(code).trim(),type:'email'}});
   await adoptSession(result);notify('Conta ligada.','pending');return sync();
  },
  async logout(){
   clearTimeout(timer);if(active)await active;
   if(session)try{await request('/auth/v1/logout?scope=local',{method:'POST',authenticated:true,retry:false})}catch{}
   session=null;await persistDevice();notify('Sessão terminada neste dispositivo.','disconnected');
  },
  changed:schedule,sync,
  stop(){clearTimeout(timer)}
 };
}
