import {createCloudSync} from './cloud-sync.js';
import {openCloudDevice} from './cloud-device.js';
import {CLOUD_SCHEMA_SQL} from './cloud-schema.js';
import {readWorkoutFeedback,retainWorkoutFeedback} from './workout-log.js';
import {createWorkoutCelebration} from './celebration.js';
import {createSequenceUI} from './sequence-ui.js';
import {prepareSessionPlan,applySavedCadences,retimeExercisePlan,boundedCadence,MIN_CADENCE,MAX_CADENCE} from './pace.js';
import {makeBackup,parseBackup,mergeBackup,mergeFitTempo,validateFitTempo} from './backup.js';
import {showCounterPanel,pauseCounterPanel,counterCommand,requestCounterBackup,restoreCounterBackup} from './counter.js';
import {APP_VERSION} from './version.js';
import {suitableForMain,trainingRole,clusterPause} from './training.js';
import {movementFor,movementSvg,exerciseDemonstration} from './movement.js';
import {muscleMap} from './anatomy.js';
import {exercises,categories,byId} from './exercises.js';
import {generate,rebuild,editItem,regenerateBlock,alternatives,repetitionTarget,modalities,levels,updateWarmupReferences,updateRepetitionTargets} from './generator.js';
import {SessionClock,formatTime} from './timer.js';
import {openWorkoutStore} from './archive.js';
import {CoachAudio,repetitionAt} from './audio.js';
async function startBodyWOD(){
const app=document.querySelector('#app'),modal=document.querySelector('#modal'),content=document.querySelector('#modal-content');
const store=await openWorkoutStore(state=>{
 const history=legacyCounterData().history;
 if(history.length)state.fittempo=mergeFitTempo({history},state.fittempo);
}),audio=new CoachAudio(()=>store.state.preferences,status=>paintAudioStatus(status),()=>{const session=clock;if(!session?.running)return;session.hold();return()=>session.releaseHold()});
let counterMode='counter',cloud=null;
let page='launcher',plan=store.state.lastPlan,clock=null,frame=null,wakeLock=null,search='',filter='Todos',onlyFavorites=false,summary=store.state.unsavedSummary||null,rating=0,modalExercise=null,editing=null,amrapIndex=0,lastCheckpoint=0,installPrompt=null;
let config={minutes:30,level:1,modality:'Full Body',warmup:true,cooldown:3,lowImpact:false,preferFavorites:true,included:[]};
config={...config,...store.state.generatorConfig};
const themeQuery=matchMedia('(prefers-color-scheme: dark)');
function selectedTheme(){return ['light','dark','system'].includes(store.state.preferences.theme)?store.state.preferences.theme:'system'}
function applyTheme(){
 const theme=selectedTheme(),dark=theme==='dark'||theme==='system'&&themeQuery.matches;
 document.documentElement.dataset.theme=theme;
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#101214':'#f5f3ef');
 counterCommand(document.getElementById('counter-panel'),'theme',{theme});
}
themeQuery.addEventListener('change',applyTheme);
applyTheme();
function appearanceSettings(){
 return `<section class="appearance-settings"><label for="app-theme">Aparência</label><select id="app-theme" aria-label="Aparência da aplicação">${[['system','Automático · seguir o dispositivo'],['light','Claro'],['dark','Escuro']].map(([value,label])=>`<option value="${value}" ${selectedTheme()===value?'selected':''}>${label}</option>`).join('')}</select></section>`;
}
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mainExerciseCount=exercises.filter(e=>!['Aquecimento','Retorno à calma'].includes(e.category)).length;
const paths={home:'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',bolt:'m13 2-9 12h7l-1 8L21 9h-8Z',library:'M4 4h5v16H4z M11 4h4v16h-4z M17 5l3-1 3 15-3 1z',heart:'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8',history:'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8 M3 3v5h5 M12 7v5l3 2',settings:'M9.86 5.07 L10.49 2.62 L13.51 2.62 L14.14 5.07 L15.38 5.59 L17.56 4.30 L19.70 6.44 L18.41 8.62 L18.93 9.86 L21.38 10.49 L21.38 13.51 L18.93 14.14 L18.41 15.38 L19.70 17.56 L17.56 19.70 L15.38 18.41 L14.14 18.93 L13.51 21.38 L10.49 21.38 L9.86 18.93 L8.62 18.41 L6.44 19.70 L4.30 17.56 L5.59 15.38 L5.07 14.14 L2.62 13.51 L2.62 10.49 L5.07 9.86 L5.59 8.62 L4.30 6.44 L6.44 4.30 L8.62 5.59 Z M15.2 12a3.2 3.2 0 1 1-6.4 0 3.2 3.2 0 0 1 6.4 0',arrow:'M5 12h14 m-6-6 6 6-6 6',back:'m15 5-7 7 7 7',chevron:'m9 5 7 7-7 7',close:'m6 6 12 12 M18 6 6 18',check:'m5 12 4 4L19 6',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 6v6l4 2',swap:'M4 7h15l-4-4 M20 17H5l4 4 M19 7l-4 4 M5 17l4-4',edit:'m15 4 5 5 M4 20l1-6L17 2l5 5L10 19Z',lock:'M6 10h12v11H6Z M8 10V6a4 4 0 0 1 8 0v4',play:'m9 5 11 7-11 7Z',pause:'M7 5h3v14H7z M14 5h3v14h-3z',skip:'m4 5 10 7-10 7Z M19 5v14',prev:'m20 5-10 7 10 7Z M5 5v14',sound:'m3 9 5 0 5-5v16l-5-5H3Z M17 8a6 6 0 0 1 0 8 M20 5a10 10 0 0 1 0 14',search:'M15 15l6 6 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',body:'M14 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M4 9l8 2 8-2 M12 7v7 M12 14l-5 7 M12 14l5 7',refresh:'M20 7a9 9 0 1 0 1 8 M20 2v5h-5',upload:'M12 15V3 m-5 5 5-5 5 5 M4 16v5h16v-5',download:'M12 3v12 m-5-5 5 5 5-5 M4 16v5h16v-5',star:'m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',plus:'M12 5v14 M5 12h14',up:'m6 14 6-6 6 6',down:'m6 10 6 6 6-6'};
const icon=name=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]||paths.body}"/></svg>`;
const btn=(action,label,style='primary',extra='')=>`<button class="${style}" data-action="${action}" ${extra}>${label}</button>`;
function toast(message){const t=document.querySelector('#toast');t.textContent=message;t.classList.add('show');clearTimeout(toast.timeout);toast.timeout=setTimeout(()=>t.classList.remove('show'),4300)}
let lastStorageWarning='';
function paintStorageStatus(){
 let banner=document.querySelector('#storage-status');
 if(!store.warning){banner?.remove();lastStorageWarning='';return}
 if(banner&&lastStorageWarning===store.warning)return;
 if(!banner){banner=document.createElement('aside');banner.id='storage-status';banner.className='notice warning';banner.setAttribute('role','status');document.querySelector('main')?.prepend(banner)}
 banner.innerHTML=`<strong>Dados por guardar</strong><p>${escape(store.warning)}</p>${btn('export',`${icon('download')} Guardar ficheiro JSON`,'secondary')}${!store.status.readFailed?btn('retryStorage','Tentar guardar novamente','secondary'):''}`;
 if(lastStorageWarning!==store.warning){toast(store.warning);lastStorageWarning=store.warning}
}
async function save(fn){const ok=await store.update(fn);paintStorageStatus();cloud?.changed();return ok}
const countStats=()=>{const h=store.state.history.filter(s=>s.status==='completed');return {sessions:h.length,minutes:Math.round(h.reduce((s,h)=>s+h.actualSeconds,0)/60),week:h.filter(s=>Date.now()-new Date(s.date).getTime()<7*864e5).length}};
function header(){return `<header><div class="logo">${icon('bolt')}<b class="brand-name">BODY<span>WOD</span><span class="brand-meta"><small class="brand-author">Nuno Leal</small>${cloudIndicator()}</span></b></div><div class="header-actions"><button class="icon-button" data-action="navigate" data-page="history" aria-label="Histórico de treinos" title="Histórico de treinos">${icon('history')}</button><button class="icon-button" data-action="navigate" data-page="launcher" aria-label="Página inicial" title="Escolher Crossfit ou FitTempo">${icon('home')}</button><button class="icon-button" data-action="settings" aria-label="Definições">${icon('settings')}</button></div></header>`}
function nav(){return `<nav class="navigation" aria-label="Navegação principal">${[['home','home','Início'],['generate','bolt','Gerar treino'],['library','library','Biblioteca'],['saved','heart','Meus treinos'],['history','history','Histórico']].map(([id,i,label])=>`<button data-action="navigate" data-page="${id}" ${id==='counter'?'aria-label="Contador de repetições"':''} class="${page===id?'active':''}" ${page===id?'aria-current="page"':''}>${icon(i)}<span>${label}</span></button>`).join('')}</nav>`}
function launcher(){return `<div class="launcher-brand"><span class="logo">${icon('bolt')}<b class="brand-name">BODY<span>WOD</span><span class="brand-meta"><small class="brand-author">Nuno Leal</small>${cloudIndicator()}</span></b></span><div class="launcher-data-tools" role="group" aria-label="Dados do Crossfit e do FitTempo"><button class="icon-button" data-action="navigate" data-page="history" aria-label="Histórico de treinos" title="Histórico de treinos">${icon('history')}</button><button class="icon-button" data-action="export" aria-label="Exportar dados" title="Guardar dados de Crossfit e FitTempo em JSON">${icon('download')}</button><button class="icon-button" data-action="importBackup" aria-label="Importar dados" title="Importar dados do Crossfit e do FitTempo">${icon('upload')}</button></div></div><div class="launcher-intro"><div class="eyebrow">O TEU TREINO COMEÇA AQUI</div><h1>Como queres<br>treinar hoje?</h1><p class="sub">Escolhe a tua experiência.</p></div><div class="launcher-choices"><button class="launcher-choice crossfit-choice" data-action="navigate" data-page="home" aria-label="Crossfit"><span class="launcher-icon">${icon('bolt')}</span><span class="launcher-copy"><strong>Crossfit</strong><span>Treinos funcionais à tua medida</span><small>Planos · exercícios · evolução</small></span><span class="launcher-arrow">${icon('arrow')}</span></button><button class="launcher-choice fittempo-choice" data-action="navigate" data-page="counter" aria-label="FitTempo"><span class="launcher-icon">${icon('clock')}</span><span class="launcher-copy"><strong>FitTempo</strong><span>O teu ritmo, repetição a repetição</span><small>Contador · cadência · séries por toque</small></span><span class="launcher-arrow">${icon('arrow')}</span></button></div>`}
function home(){const s=countStats(),last=store.state.history[0];return `${header()}<div class="eyebrow">O TEU ESPAÇO DE TREINO</div><h1>O próximo passo<br>é teu<span style="color:var(--mint)">.</span></h1><p class="sub">Só precisas de ti. Nós tratamos do plano.</p>
<section class="hero card"><span class="pill"><i class="dot"></i> ZERO EQUIPAMENTO</span><span class="hero-mark" aria-hidden="true">W</span><h2>Corpo livre.<br>Mente forte.</h2><p>Um treino à tua medida.<br>Do aquecimento ao último segundo.</p>${btn('navigate',`Criar o meu treino ${icon('arrow')}`,'primary full','data-page="generate"')}</section>
<div class="stats"><div class="stat"><strong>${s.sessions}</strong><span>treinos concluídos</span></div><div class="stat"><strong>${s.minutes}<span style="display:inline;font-size:11px"> min</span></strong><span>em movimento</span></div><div class="stat"><strong>${s.week}<span style="display:inline;font-size:11px"> / semana</span></strong><span>nos últimos 7 dias</span></div></div>
${store.state.session?`<div class="callout"><strong>Tens um treino por terminar.</strong><br>A sessão foi guardada em pausa.${btn('recover','Recuperar sessão','secondary full','style="margin-top:12px"')}</div>`:''}
<div class="section-head"><h2>O teu ritmo, o teu treino</h2><span class="badge">100% peso corporal</span></div>
${[['quick30','bolt','Full Body','30 min · Equilíbrio e resistência'],['quick20','clock','Uma pausa com energia','20 min · Cardio e core · Baixo impacto']].map(([action,i,title,desc])=>`<button class="card workout-card full" data-action="${action}" style="color:inherit;text-align:left"><span class="tile">${icon(i)}</span><span class="grow"><h3>${title}</h3><p>${desc}</p></span>${icon('chevron')}</button>`).join('')}
${last?`<div class="section-head"><h2>Voltar a um bom treino</h2></div><div class="card"><h3>${escape(last.plan.name)}</h3><p class="sub">${date(last.date)} · ${formatTime(last.plan.duration)}</p>${btn('repeatHistory',`Repetir exatamente ${icon('refresh')}`,'secondary full','style="margin-top:15px" data-id="'+last.id+'"')}</div>`:''}
<div class="section-head"><h2>Conhece cada movimento</h2>${btn('favorites','Favoritos','text-button')}</div><div class="card workout-card"><span class="tile">${icon('library')}</span><div class="grow"><h3>${mainExerciseCount} formas de te mexeres</h3><p>Explora a biblioteca e as variantes.</p></div><button class="mini-button" data-action="navigate" data-page="library" aria-label="Explorar biblioteca">${icon('arrow')}</button></div><p class="small muted" style="text-align:center;margin-top:28px">Feito para o teu espaço. Ao teu ritmo.</p>`}
function generatePage(){return `${header()}<div class="page-title"><div class="eyebrow">UM PLANO, À TUA MEDIDA</div><h1>Como vamos<br>treinar hoje?</h1><p class="sub">Escolhe o tempo. Encontra o teu ritmo.</p></div><form id="config-form">
<div class="field"><label>Quanto tempo tens?</label><div class="segmented">${[20,30,45,60].map(n=>btn('duration',`${n}<small style="display:block;font-size:9px;margin-top:3px">MIN</small>`,'choice '+(config.minutes===n?'selected':''),`type="button" data-value="${n}" aria-pressed="${config.minutes===n}"`)).join('')}</div><div class="custom-duration"><label for="custom-minutes">${icon('clock')} Duração personalizada</label><div class="duration-input"><input id="custom-minutes" name="minutes" type="number" inputmode="numeric" min="10" max="180" step="1" required aria-describedby="duration-help" value="${config.minutes}"><span>minutos</span></div><p id="duration-help" class="small muted">Escreve o tempo que preferires, entre 10 e 180 minutos.</p></div></div>
<div class="field"><label>O teu nível</label><div class="segmented">${levels.map((l,i)=>btn('level',l,'choice '+(config.level===i+1?'selected':''),`type="button" data-value="${i+1}" aria-pressed="${config.level===i+1}"`)).join('')}</div>${config.level===3?'<p class="sub small">Alta densidade em todos os movimentos: janelas até 2 minutos, repetições por grupos e pausas de 10 s. Cadência adaptada ao exercício; isometrias e cardio por tempo têm execução prolongada. Mantém a amplitude e a técnica; abranda ou pausa quando necessário.</p>':''}</div>
<div class="field"><label>Encontra a tua modalidade</label><div class="mode-grid">${modalities.map((m,i)=>btn('modality',`${m}<small>${['Equilíbrio de corpo inteiro','Controlo e consistência','Intervalos de intensidade','Um exercício por minuto','Circuito ao teu ritmo','Movimentos em sequência','Ritmo e estabilidade','Três estímulos, uma sessão'][i]}</small>`,'choice '+(config.modality===m?'selected':''),`type="button" data-value="${escape(m)}" aria-pressed="${config.modality===m}"`)).join('')}</div></div>
<div class="field"><label>Os detalhes fazem a diferença</label><label class="toggle"><span>Aquecimento<small>5 minutos de mobilidade e ativação</small></span><input type="checkbox" name="warmup" ${config.warmup?'checked':''}></label><label class="toggle"><span>Baixo impacto<small>Movimentos sem saltos</small></span><input type="checkbox" name="lowImpact" ${config.lowImpact?'checked':''}></label><label class="toggle"><span>Preferir os meus favoritos<small>Com variedade e equilíbrio muscular</small></span><input type="checkbox" name="preferFavorites" ${config.preferFavorites?'checked':''}></label></div>
<div class="field"><label for="cooldown">Retorno à calma</label><select id="cooldown" name="cooldown">${[0,2,3,5,10].map(n=>`<option value="${n}" ${Number(config.cooldown)===n?'selected':''}>${n?n+' minutos':'Sem retorno à calma'}</option>`).join('')}</select></div>
${btn('includeExercises',`Incluir exercícios específicos (${config.included.length})`,'secondary full','type="button"')}<div class="notice">O tempo escolhido inclui aquecimento, execução, descansos e retorno à calma. As pausas manuais não contam.</div><button type="submit" class="primary full">Gerar o meu treino ${icon('arrow')}</button></form>`}
function preview(){if(!plan)return empty('Ainda sem plano','Gera um treino para veres todos os blocos.','generate');return `${header()}${btn('navigate',`${icon('back')} Configurar treino`,'back','data-page="generate"')}<div class="eyebrow">ESTÁ TUDO PRONTO</div><h1>O teu plano.<br>Do início ao fim.</h1><p class="sub">Revê, ajusta e começa quando quiseres.</p><div class="summary-strip"><span>${formatTime(plan.duration)} exatos</span><span>${escape(plan.config.modality)}</span><span>${levels[plan.config.level-1]}</span><span>${plan.blocks.reduce((n,b)=>n+b.items.length,0)} movimentos</span></div><label class="small muted" for="plan-name">Nome do treino</label><input id="plan-name" maxlength="80" value="${escape(plan.name)}" style="margin-top:8px"><div class="footer-actions">${btn('savePlan',`${icon('heart')} Guardar`,'secondary')}${btn('start',`${icon('play')} Começar`)}</div>
${plan.config.modality==='EMOM'?'<div class="notice">EMOM: confirma as repetições ao terminar. O restante minuto fica para descansar. A troca automática ocorre em cada minuto.</div>':''}${plan.config.modality==='AMRAP'?'<div class="notice">AMRAP: repete a sequência ao teu ritmo dentro do tempo fixo. Confirma cada exercício para registar voltas e repetições.</div>':''}
${plan.blocks.map((b,n)=>`<section class="block"><div class="block-heading"><span class="number">${String(n+1).padStart(2,'0')}</span><h2>${escape(b.name)}</h2><small>${formatTime(b.duration)}</small><button class="mini-button" data-action="regenerate" data-block="${b.id}" aria-label="Regenerar ${escape(b.name)}">${icon('refresh')}</button></div>${b.items.map((i,j)=>exerciseRow(i.exercise,{item:i,block:b,index:j})).join('')}<p class="small muted" style="margin:10px 4px">${b.format==='amrap'?'Voltas livres · '+b.items.map(i=>i.reps?i.reps+' rep.':i.work+'s').join(' / '):`Descansos incluídos${b.tail?' · Recuperação final: '+b.tail+'s':''}`}</p></section>`).join('')}
<div class="notice">As costas trabalham sobretudo estabilidade e cadeia posterior. Sem equipamento, os estímulos de puxar para dorsais e bíceps são limitados.</div><div class="notice warning">Mapas musculares esquemáticos: vermelho indica os grupos principais; laranja, os secundários. Revisão profissional e demonstrações de execução pendentes.</div>${btn('start',`Vamos a isso ${icon('play')}`,'primary full')}`}
function exerciseRow(e,{item=null,block=null,index=0,library=false}={}){return `<div class="exercise-row"><button class="tile" style="border:0" data-action="details" data-id="${e.id}" aria-label="Instruções de ${escape(e.name)}">${movementSvg(e,{compact:true})||muscleMap(e,{compact:true})}</button><div class="grow"><button data-action="details" data-id="${e.id}" style="background:none;border:0;padding:0;color:inherit;text-align:left"><h3>${escape(e.name)} ${item?.locked?icon('lock'):''}</h3></button><p>${escape(e.primary.join(' · '))}</p><p>${item?`${item.sets} série${item.sets>1?'s':''} · ${item.work}s${item.reps?' · Objetivo: '+item.reps+' rep.':''} · ${item.rest}s descanso${item.reps&&item.cadence?` · 1 rep./${String(item.cadence).replace('.',',')} s${item.cluster?` · pausa ${item.cluster.rest} s a cada ${item.cluster.every}`:''}`:''}`:`${trainingRole(e)==='activation'?'Ativação · ':''}${levels[e.difficulty-1]} · ${e.impact==='low'?'Baixo impacto':'Com impacto'}${store.state.excluded.includes(e.id)?' · Excluído':''}`}</p></div>${item?`<button class="mini-button" data-action="edit" data-block="${block.id}" data-item="${item.id}" aria-label="Editar ${escape(e.name)}">${icon('edit')}</button>`:`<button class="mini-button ${store.state.favorites.includes(e.id)?'selected-heart':''}" data-action="favoriteExercise" data-id="${e.id}" aria-label="${store.state.favorites.includes(e.id)?'Remover dos':'Adicionar aos'} favoritos" aria-pressed="${store.state.favorites.includes(e.id)}">${icon('heart')}</button>`}</div>`}
function library(){const list=exercises.filter(e=>(filter==='Todos'||e.category===filter)&&(!onlyFavorites||store.state.favorites.includes(e.id))&&[e.name,...(e.aliases||[])].some(name=>name.toLocaleLowerCase('pt').includes(search.toLocaleLowerCase('pt'))));return `${header()}<div class="eyebrow">MOVIMENTO COM CONSCIÊNCIA</div><h1>A tua biblioteca.</h1><p class="sub">${mainExerciseCount} exercícios. 24 movimentos para preparar<br>e recuperar o corpo.</p><div class="search-wrap" style="margin-top:22px">${icon('search')}<input id="search" placeholder="Procurar um exercício…" aria-label="Procurar exercício" value="${escape(search)}"></div><div class="library-filter">${['Todos',...categories].map(c=>btn('filter',c,'chip '+(filter===c?'selected':''),`data-value="${escape(c)}"`)).join('')}</div><label class="toggle" style="padding-top:0"><span>Só favoritos</span><input id="only-favorites" type="checkbox" ${onlyFavorites?'checked':''}></label><p class="small muted" style="margin:15px 0">${list.length} movimentos · ${store.state.excluded.length} excluídos</p><div id="exercise-list">${list.length?list.map(e=>exerciseRow(e,{library:true})).join(''):empty('Nenhum movimento encontrado','Experimenta outro nome ou filtro.')} </div>`}
function empty(title,description,target){return `<div class="empty">${icon('bolt')}<h2>${title}</h2><p>${description}</p>${target?btn('navigate','Criar um treino','primary full',`data-page="${target}"`):''}</div>`}
const date=d=>new Intl.DateTimeFormat('pt-PT',{day:'numeric',month:'short',year:'numeric'}).format(new Date(d));
function savedPage(){return `${header()}<div class="eyebrow">OS PLANOS QUE FICAM</div><h1>Os meus treinos.</h1><p class="sub">Guarda o que funciona. Volta quando quiseres.</p>${store.state.saved.length?store.state.saved.map(s=>`<article class="card" style="margin-top:16px"><div class="row between"><h3>${escape(s.name)}</h3><button class="mini-button ${s.favorite?'selected-heart':''}" data-action="favoritePlan" data-id="${s.id}" aria-label="Marcar treino favorito" aria-pressed="${!!s.favorite}">${icon('heart')}</button></div><p class="sub">${s.config.modality} · ${formatTime(s.duration)} · ${levels[s.config.level-1]}</p>${s.rating?`<p style="color:var(--mint);margin-top:8px">${'★'.repeat(s.rating)}${'☆'.repeat(5-s.rating)}</p>`:''}${s.notes?`<p class="small muted" style="margin-top:8px">${escape(s.notes)}</p>`:''}<div class="saved-actions">${btn('openSaved','Ver e repetir','primary',`data-id="${s.id}"`)}${btn('variant','Variante','secondary',`data-id="${s.id}"`)}${btn('progression','Progressão','secondary',`data-id="${s.id}"`)}</div>${btn('deleteSaved','Eliminar','text-button',`data-id="${s.id}"`)}</article>`).join(''):empty('O teu próximo favorito está por criar','Os treinos que guardares ficam disponíveis aqui, mesmo offline.','generate')}`}
function recordArray(state,source){
 if(source==='crossfit')return state.history;
 if(source==='sequences')return state.fittempoSequences?.history||[];
 if(source==='counter')return state.fittempo?.history||[];
 throw Error('Histórico não encontrado.');
}
function feedbackFields(record={}){
 return `<div class="field"><label for="workout-difficulty">Dificuldade sentida</label><select id="workout-difficulty" name="difficulty"><option value="">Por indicar</option>${Array.from({length:10},(_,index)=>index+1).map(value=>`<option value="${value}" ${record.difficulty===value?'selected':''}>${value}${value===1?' · Muito fácil':value===10?' · Máxima':''}</option>`).join('')}</select></div>
 <div class="field"><label for="workout-calories">Calorias gastas (kcal)</label><input id="workout-calories" name="calories" type="text" inputmode="decimal" value="${escape(record.calories??'')}" placeholder="Ex.: 350"><p class="small muted">Introduz o valor indicado pelo teu relógio ou outro dispositivo.</p></div>
 <div class="field"><label for="workout-notes">Notas e dificuldades</label><textarea id="workout-notes" name="notes" maxlength="2000" placeholder="Que exercícios custaram mais? O que queres ajustar?">${escape(record.notes||'')}</textarea></div>`;
}
function feedbackSummary(record){
 return `<p class="small muted">${record.difficulty!=null?'Dificuldade '+record.difficulty+'/10':'Dificuldade por indicar'} · ${record.calories!=null?Number(record.calories).toLocaleString('pt-PT')+' kcal':'Calorias por indicar'}</p>${record.notes?`<p class="small" style="white-space:pre-wrap;overflow-wrap:anywhere;margin-top:8px">${escape(record.notes)}</p>`:''}`;
}
function showWorkoutRecord(source,index){
 const record=recordArray(store.state,source)[index];
 if(!record)throw Error('Treino não encontrado.');
 openModal(`${modalHead(escape(record.plan?.name||'Treino FitTempo'))}<form id="workout-feedback-form" data-source="${source}" data-index="${index}" data-record-id="${escape(record.id||'')}" data-record-date="${escape(record.date)}">${feedbackFields(record)}<button class="primary full">Guardar registo</button></form>`);
}
function historyPage(){
 const groups=[['crossfit','Crossfit',store.state.history],['sequences','FitTempo · Sequências',store.state.fittempoSequences?.history||[]],['counter','FitTempo · Contador',store.state.fittempo?.history||[]]];
 const entries=groups.flatMap(([source,label,records])=>records.map((record,index)=>({source,label,record,index}))).sort((a,b)=>(Date.parse(b.record.date)||0)-(Date.parse(a.record.date)||0));
 const completed=entries.filter(({record})=>!record.status||record.status==='completed');
 const seconds=completed.reduce((sum,{record})=>sum+(record.actualSeconds??record.seconds??record.duration??0),0);
 const calories=entries.reduce((sum,{record})=>sum+(record.calories??0),0);
 return `${header()}<div class="eyebrow">CADA SESSÃO CONTA</div><h1>Histórico de treinos</h1><p class="sub">Crossfit e FitTempo · notas, dificuldades e calorias.</p><div class="stats"><div class="stat"><strong>${completed.length}</strong><span>treinos concluídos</span></div><div class="stat"><strong>${Math.round(seconds/60)}</strong><span>minutos registados</span></div><div class="stat"><strong>${calories.toLocaleString('pt-PT',{maximumFractionDigits:2})}</strong><span>kcal registadas</span></div></div>
 ${entries.length?entries.map(({source,label,record,index})=>{
  const title=record.plan?.name||'Treino de '+(record.mode==='series'?'séries por toque':'repetições');
  const when=/^\d{4}-\d{2}-\d{2}/.test(record.date)&&Number.isFinite(Date.parse(record.date))?date(record.date):record.date;
  return `<article class="card" style="margin-top:16px"><div class="row between"><span class="eyebrow" style="margin:0">${escape(label)}</span><span class="badge">${escape(when)}</span></div><h3 style="margin-top:13px">${escape(title)}</h3><p class="sub">${formatTime(record.actualSeconds??record.seconds??record.duration??0)}${record.status==='interrupted'?' · Terminado antes do fim':''}${source==='counter'?' · '+record.sets+' séries · '+record.reps+' repetições':''}</p>${feedbackSummary(record)}<div class="saved-actions">${btn('editWorkoutRecord','Notas e calorias','secondary',`data-source="${source}" data-index="${index}"`)}${source==='crossfit'?btn('historyDetails','Resultados','secondary',`data-id="${record.id}"`)+btn('repeatHistory','Repetir','primary',`data-id="${record.id}"`):''}</div></article>`;
 }).join(''):empty('A primeira sessão é o começo','Os treinos concluídos ficam aqui para registares as tuas notas e calorias.','generate')}`;
}
function counterPage(){return `${header()}<h1 class="counter-title">FitTempo</h1><div class="segmented fittempo-modes" role="group" aria-label="Modo FitTempo">${btn('counterMode','Contador','choice '+(counterMode==='counter'?'selected':''),`data-value="counter" aria-pressed="${counterMode==='counter'}"`)}${btn('counterMode','Sequências','choice '+(counterMode==='sequences'?'selected':''),`data-value="sequences" aria-pressed="${counterMode==='sequences'}"`)}</div>${counterMode==='sequences'?'<section id="sequence-root" aria-label="Sequências FitTempo"></section>':''}`}
function render({scroll=true}={}){document.body.classList.toggle('counter-view',page==='counter');document.body.classList.toggle('launcher-view',page==='launcher');document.body.classList.toggle('crossfit-view',!['launcher','counter'].includes(page));app.innerHTML=`<main class="shell ${page==='active'?'active-session':page==='launcher'?'launcher-shell':''}">${({launcher,home,generate:generatePage,preview,library,saved:savedPage,history:historyPage,active:activePage,summary:summaryPage,counter:counterPage}[page]||home)()}<footer class="app-version" aria-label="Versão da aplicação">Versão ${APP_VERSION}</footer></main>${['launcher','counter','active','summary'].includes(page)?'':nav()}`;if(scroll)window.scrollTo(0,0);if(page==='active'){paintClock(clock.getSnapshot());paintAudioStatus(audio.status);}paintStorageStatus();showCounterPanel(document.getElementById('counter-panel'),page==='counter'&&counterMode==='counter');if(page==='counter'&&counterMode==='sequences')sequenceUI.mount(document.getElementById('sequence-root'));paintCloudStatus()}
function openModal(html){content.innerHTML=html;if(!modal.open)modal.showModal()}
const modalHead=title=>`<div class="modal-top"><h2>${title}</h2><button class="icon-button" data-action="closeModal" aria-label="Fechar">${icon('close')}</button></div>`;
function visual(e){
 if(!e)return `<div class="visual-slot recovery-visual">${icon('body')}<p>Respira, recupera e prepara o próximo movimento.</p></div>`;
 if(e.visual?.status==='validated'&&e.visual.start)return `<img src="${escape(e.visual.animation||e.visual.start)}" alt="Demonstração de ${escape(e.name)}" style="width:100%;max-height:280px;object-fit:contain">`;
 const mobility=['Aquecimento','Retorno à calma'].includes(e.category);
 const demonstration=exerciseDemonstration(e);
 return `${demonstration}${demonstration?'<details class="muscle-disclosure"><summary>Ver músculos trabalhados <span>Vermelho · principais</span></summary>':''}<figure class="visual-slot anatomy-visual">${muscleMap(e)}<div class="muscle-legend"><span><i class="key-primary"></i>${mobility?'Mobilizados':'Principais'}</span><span><i class="key-secondary"></i>Secundários</span><span><i class="key-neutral"></i>Restantes</span></div><figcaption>Mapa muscular esquemático · revisão profissional pendente</figcaption><p>${escape(e.instructions[0])}</p></figure>${demonstration?'</details>':'<p class="demo-pending">Ilustração da posição em preparação. Consulta as instruções abaixo.</p>'}`;
}
function showDetails(id){const e=byId[id]||plan?.blocks.flatMap(b=>b.items).find(i=>i.exercise.id===id)?.exercise;if(!e)return;modalExercise=id;openModal(`${modalHead(escape(e.name))}${visual(e)}<div class="summary-strip"><span>${levels[e.difficulty-1]}</span><span>${e.impact==='low'?'Baixo impacto':'Com impacto'}</span><span>${e.execution==='isometry'?'Isometria':e.execution==='reps'?'Repetições':'Tempo'}</span></div><div class="details-label">Músculos principais</div><div class="muscles">${e.primary.map(m=>`<span>${escape(m)}</span>`).join('')}</div><div class="details-label">Músculos secundários</div><div class="muscles secondary" style="display:flex;padding:0;border:0;min-height:0">${e.secondary.map(m=>`<span>${escape(m)}</span>`).join('')||'<span>Não destacados</span>'}</div><div class="details-label">Como fazer</div><ol class="instructions">${e.instructions.map(t=>`<li>${escape(t)}</li>`).join('')}</ol><div class="details-label">Evita</div><ul class="instructions">${e.mistakes.map(t=>`<li>${escape(t)}</li>`).join('')}</ul><p class="small muted">Referência: ${e.recommendedSeconds}s · ${e.recommendedReps?e.recommendedReps+' rep. · ':''}${e.recommendedSets} série(s) · ${e.recommendedRest}s descanso. Os tempos do plano podem variar.</p><div class="details-label">Alternativas</div><p class="small">Mais fácil: ${e.easier.map(id=>escape(byId[id].name)).join(', ')||'Reduz a duração ou a amplitude.'}<br>Mais difícil: ${e.harder.map(id=>escape(byId[id].name)).join(', ')||'Aumenta o tempo com controlo.'}</p>${e.category==='Costas e cadeia posterior'?'<div class="notice">Estabilidade e extensão não substituem remadas ou elevações. O treino de puxar sem equipamento é limitado.</div>':''}<div class="footer-actions">${btn('favoriteExercise',`${icon('heart')} ${store.state.favorites.includes(id)?'Favorito':'Favoritar'}`,'secondary',`data-id="${id}"`)}${btn('excludeExercise',store.state.excluded.includes(id)?'Voltar a incluir':'Excluir','secondary',`data-id="${id}"`)}</div>`)}
function editDialog(blockId,itemId){const b=plan.blocks.find(b=>b.id===blockId),i=b.items.find(i=>i.id===itemId);editing={blockId,itemId};const alts=alternatives(i.exercise,{...plan.config,phase:b.type},store.state.excluded);openModal(`${modalHead('Ajustar movimento')}<p class="small muted">${escape(b.name)} · ${formatTime(b.duration)}</p><form id="edit-form"><div class="field"><label for="replacement">Troca inteligente</label><select id="replacement" name="exercise"><option value="${i.exercise.id}">${escape(i.exercise.name)} (atual)</option>${alts.map(e=>`<option value="${e.id}">${escape(e.name)}</option>`).join('')}</select><p class="small muted" style="margin-top:8px">Músculos em comum, mesma categoria, dificuldade compatível e exclusões respeitadas.</p></div><div class="form-grid">${[['sets','Séries',i.sets,1,8],['work',b.format==='amrap'?'Isometria / referência (s)':'Execução (s)',i.work,plan.customPacing?1:15,plan.customPacing?1200:b.format==='emom'?55:plan.config.level===3?120:90],['rest','Descanso (s)',i.rest,0,60],['reps','Repetições previstas',i.reps||'',1,plan.config.level===3?90:60]].map(([n,l,v,min,max])=>`<div class="field"><label for="edit-${n}">${l}</label><input id="edit-${n}" name="${n}" type="number" ${n==='work'&&plan.customPacing?'step="any"':''} min="${min}" max="${max}" value="${v}" ${n==='reps'?'':'required'} ${b.format==='amrap'&&(n==='sets'||n==='rest')||b.format==='emom'&&n==='rest'?'readonly':''}></div>`).join('')}</div><label class="toggle"><span>Bloquear exercício<small>Preservar ao regenerar este bloco</small></span><input name="locked" type="checkbox" ${i.locked?'checked':''}></label><div class="notice">A duração mantém-se em ${formatTime(plan.duration)}. O tempo é redistribuído nos movimentos desbloqueados. No EMOM, o descanso completa o minuto.</div><p id="edit-error" class="small" role="alert" style="color:var(--orange)"></p><button class="primary full" style="margin-top:15px">Aplicar alterações</button></form><div class="footer-actions">${btn('moveUp',`${icon('up')} Subir`,'secondary')}${btn('moveDown',`${icon('down')} Descer`,'secondary')}</div>`)}
function paintAudioStatus(status){
 for(const prefix of ['', 'settings-']){
 const el=document.getElementById(prefix+'audio-status');if(!el)continue;
 const p=store.state.preferences;
 el.textContent=status.error||`${p.beeps?(status.context==='running'?'Bips ativados':'Bips por ativar'):'Bips desligados'} · ${p.voice?(status.voice?'Voz: '+status.voice:'Voz pt-PT indisponível'):'Voz desligada'}`;
 el.classList.toggle('warning',!!status.error||p.voice&&!status.voiceAvailable);
 const last=document.getElementById(prefix+'audio-last');if(last)last.textContent=status.lastSpoken?'Última fala iniciada: '+status.lastSpoken:'';
 }
}
function counterSettings(){if(counterMode==='sequences'){openModal(`${modalHead('Orientação das sequências')}<p class="sub">A voz guia está sempre ativa neste modo: anuncia o exercício, a série, as repetições e os descansos.</p><p class="sub">É usada a voz portuguesa guardada na app. O volume acompanha o volume multimédia do dispositivo.</p>`);return}openModal(`${modalHead('Definições FitTempo')}<form id="counter-settings-form"><label class="toggle"><span>Voz guia</span><input type="checkbox" name="voice" aria-label="Voz guia do FitTempo" disabled></label><label class="toggle"><span>Som do metrónomo</span><input type="checkbox" name="beeps" aria-label="Som do metrónomo FitTempo" disabled></label></form><p id="counter-settings-status" class="small muted" role="status">A carregar as opções do contador…</p><p class="small muted" style="margin-top:14px">O ritmo, as repetições e as pausas ajustam-se no painel do contador.</p>`);counterCommand(document.getElementById('counter-panel'),'get-settings')}
window.addEventListener('message',event=>{const frame=document.getElementById('counter-frame');if(event.source!==frame?.contentWindow||event.data?.type!=='bodywod-counter-settings')return;const form=document.getElementById('counter-settings-form');if(!form)return;for(const key of ['voice','beeps']){if(typeof event.data[key]!=='boolean')continue;form.elements[key].checked=event.data[key];form.elements[key].disabled=false}document.getElementById('counter-settings-status').textContent='As alterações aplicam-se de imediato ao FitTempo.'});
function settings(){if(page==='counter'){counterSettings();return}audio.refreshVoices();const p=store.state.preferences;openModal(`${modalHead('Ao teu gosto')}<form id="settings-form"><div class="details-label">Orientação sonora</div><label class="toggle"><span>Voz do treinador</span><input type="checkbox" name="voice" ${p.voice?'checked':''}></label><div class="field"><label for="voiceURI">Voz portuguesa (Portugal)</label><select id="voiceURI" name="voiceURI">${audio.voices.length?audio.voices.map(v=>`<option value="${escape(v.voiceURI)}" ${v.voiceURI===p.voiceURI?'selected':''}>${escape(v.name)}${v.localService?' · local':' · rede'}</option>`).join(''):'<option value="">Nenhuma voz pt-PT instalada</option>'}</select></div>${!audio.voice?'<div class="notice warning">Não foi encontrada voz pt-PT. Instala uma voz de Português (Portugal) nas definições de voz/acessibilidade do dispositivo e volta a abrir esta área. Até lá, usa os bips e as instruções visuais.</div>':'<p class="small muted">Para funcionar offline, seleciona uma voz local instalada. A disponibilidade depende do sistema e do navegador.</p>'}<div class="field"><label for="voiceMode">Contagem falada</label><select name="voiceMode" id="voiceMode">${[['full','Completa (cadência prevista)'],['partial','Parcial, com avisos'],['instructions','Só instruções e bips']].map(([v,l])=>`<option value="${v}" ${p.voiceMode===v?'selected':''}>${l}</option>`).join('')}</select></div><label class="toggle"><span>Bips</span><input type="checkbox" name="beeps" ${p.beeps?'checked':''}></label><label class="toggle"><span>Avisos antecipados</span><input type="checkbox" name="advanceWarning" ${p.advanceWarning?'checked':''}></label><div class="field"><label for="voiceVolume">Volume da voz</label><input id="voiceVolume" name="voiceVolume" type="range" min="0" max="1" step="0.05" value="${p.voiceVolume}"></div><div class="field"><label for="beepVolume">Volume dos bips</label><input id="beepVolume" name="beepVolume" type="range" min="0" max="1" step="0.05" value="${p.beepVolume}"></div><button class="primary full">Guardar definições</button></form><div id="settings-audio-status" class="notice" role="status">Toca em «Testar som» para verificar os bips e a voz.</div><p id="settings-audio-last" class="small muted"></p>${btn('testAudio','Testar som: bips e voz','secondary full','style="margin-top:10px"')}<div class="details-label">No teu dispositivo</div><p class="small muted">${store.status.persistent?'Gravação disponível neste navegador.':'Existem dados apenas em memória. Exporta antes de fechar.'} ${store.status.errorName?`Erro: ${escape(store.status.errorName)}. `:''}Última gravação lida ou concluída: ${Math.ceil(store.status.bytes/1024)} KB (estimativa). Exporta uma cópia para manter um backup. A limpeza dos dados do navegador apaga os registos locais.</p>${installPrompt?btn('install','Instalar BodyWOD','secondary full','style="margin-top:10px"'):''}<div class="notice">Para instalar, usa «Adicionar ao ecrã principal» no navegador. O modo offline requer uma primeira abertura através de localhost ou HTTPS. Áudio em segundo plano e mistura com música dependem do sistema.</div>`)}
function activePage(){return `<header><div class="logo">${icon('bolt')}<b class="brand-name">BODY<span>WOD</span><span class="brand-meta"><small class="brand-author">Nuno Leal</small>${cloudIndicator()}</span></b></div><button class="icon-button" data-action="sessionAudio" aria-label="Opções de áudio">${icon('sound')}</button></header><div class="session-top"><span id="block-label"></span><span id="global-percent">0%</span></div><div class="progress"><i id="global-progress" style="width:0%"></i></div><div class="exercise-title"><div id="phase-label" class="eyebrow">EM MOVIMENTO</div><h1 id="current-name"></h1></div><div id="active-visual"></div><div id="rep-counter" class="rep-counter hidden"><div><strong id="rep-current">0</strong><span> / <b id="rep-goal">0</b></span></div><small id="rep-word">REPETIÇÕES</small></div><div id="timer" class="timer" role="timer" aria-label="Tempo restante na etapa">00:00</div><div id="rep-label" class="rep-label"></div><div id="pace-controls" class="pace-controls hidden" role="group" aria-label="Velocidade deste exercício"><button class="secondary" data-action="changePace" data-direction="slower" aria-label="Diminuir velocidade" title="Mais lento">−</button><div><small>VELOCIDADE</small><strong id="pace-value"></strong><span id="pace-note">Guardada para este exercício</span></div><button class="secondary" data-action="changePace" data-direction="faster" aria-label="Aumentar velocidade" title="Mais rápido">+</button></div><div class="session-metrics"><div><strong id="series-label">1 / 3</strong><small id="series-caption">SÉRIE ATUAL</small></div><div><strong id="total-time"></strong><small>TEMPO TOTAL RESTANTE</small></div></div><div id="amrap-controls"></div><button class="secondary full" data-action="confirmReps" id="confirm-reps" style="min-height:42px;font-size:12px">Confirmar repetições realizadas</button><div class="next-exercise"><div><small>A SEGUIR</small><p id="next-name"></p></div>${icon('arrow')}</div><div class="session-controls">${btn('previousStep',icon('prev'),'secondary','aria-label="Recuar uma etapa"')}${btn('togglePause',`${icon('pause')} Pausar`,'primary','id="pause-button"')}${btn('nextStep',icon('skip'),'secondary','aria-label="Avançar uma etapa"')}</div><div class="row between">${btn('substituteActive','Substituir exercício','inline-link')}${btn('stop','Terminar treino','end-button')}</div><p class="small muted center" id="pause-note"></p><button data-action="testAudio" class="inline-link full">Testar som: bips e voz</button><p id="audio-status" class="small muted center" role="status"></p>`}
let paintedStep='';
function paintClock(snap){if(page!=='active')return;const {step}=snap,amrap=step.kind==='amrap';const b=clock.plan.blocks.find(b=>b.id===step.blockId),current=amrap?b.items[amrapIndex%b.items.length].exercise:step.exercise;
 const nextWork=clock.plan.timeline.slice(snap.index+1).find(s=>s.exercise&&s.kind!=='rest');
 const text=(id,value)=>{const e=document.getElementById(id);if(e&&e.textContent!==String(value))e.textContent=value};
 text('block-label',step.blockName);text('global-percent',Math.floor(snap.elapsed/clock.plan.duration*100)+'%');document.getElementById('global-progress').style.width=snap.elapsed/clock.plan.duration*100+'%';
 text('phase-label',step.kind==='rest'?'RECUPERAÇÃO':step.kind==='transition'?'TRANSIÇÃO':amrap?'AMRAP · AO TEU RITMO':step.kind==='warmup'?'AQUECIMENTO':step.kind==='cooldown'?'RETORNO À CALMA':clock.plan.config.level===3&&current?.execution==='isometry'?'SUSTENTAÇÃO PROLONGADA':'EM MOVIMENTO');
 text('current-name',step.kind==='rest'?'Respira. Recupera.':step.kind==='transition'?'Prepara o próximo bloco.':current?.name||'Circuito');
 text('timer',formatTime(snap.remaining));document.getElementById('timer').classList.toggle('rest',['rest','transition'].includes(step.kind));
 const key=step.id+'-'+(amrap?amrapIndex:'');
 if(paintedStep!==key){paintedStep=key;document.getElementById('active-visual').innerHTML=visual(step.kind==='rest'?nextWork?.exercise:current);document.getElementById('confirm-reps').disabled=false}
 const rep=repetitionAt(step,step.duration-snap.remaining),microPause=clusterPause(step,step.duration-snap.remaining);
 if(microPause){text('phase-label',`PAUSA ENTRE GRUPOS DE ${step.cluster.every}`);text('timer',formatTime(microPause.remaining));document.getElementById('timer').classList.add('rest')}
 const counted=step.kind==='work'&&!!step.reps;document.querySelector('.active-session').classList.toggle('has-reps',counted);document.getElementById('rep-counter').classList.toggle('hidden',!counted);text('rep-current',rep);text('rep-goal',step.reps||0);text('rep-word',/^Flexões/i.test(current?.name||'')?'FLEXÕES':'REPETIÇÕES');
 document.getElementById('pace-controls').classList.toggle('hidden',!counted);text('pace-value',`${Number(step.cadence||3).toLocaleString('pt-PT',{maximumFractionDigits:2})} s / rep.`);document.querySelector('[data-direction=faster]').disabled=(step.cadence||3)<=MIN_CADENCE;document.querySelector('[data-direction=slower]').disabled=(step.cadence||3)>=MAX_CADENCE;
 text('rep-label',microPause?'Recupera · a contagem retoma após a pausa.':step.cluster?`1 bip / ${String(step.cadence).replace('.',',')} s · pausa de ${step.cluster.rest} s a cada ${step.cluster.every} repetições.`:step.kind==='rest'?'Deixa o corpo recuperar.':amrap?'Confirma cada movimento. As voltas são registadas por ti.':step.reps?`${rep===0?'Prepara-te · ':''}1 bip = 1 repetição · ritmo previsto`:clock.plan.config.level===3?'Execução prolongada · mantém o ritmo e o controlo':'Execução por tempo · mantém o controlo');
 text('series-label',amrap?(clock.rounds[step.id]||0):`${step.round} / ${step.sets}`);text('series-caption',amrap?'VOLTAS CONFIRMADAS':'SÉRIE ATUAL');text('total-time',formatTime(snap.totalRemaining));
 text('next-name',amrap?b.items[(amrapIndex+1)%b.items.length].exercise.name:nextWork?.exercise.name||'Treino concluído');
 const pause=document.getElementById('pause-button');pause.innerHTML=`${icon(snap.running?'pause':'play')} ${snap.running?'Pausar':'Retomar'}`;
 text('pause-note',snap.running?'':'Em pausa. Retoma quando estiveres pronto.');
 const confirm=document.getElementById('confirm-reps');confirm.classList.toggle('hidden',!step.reps||step.kind==='rest'||amrap);confirm.disabled=Object.hasOwn(clock.completedReps,step.id);
 if(document.getElementById('amrap-controls').dataset.key!==key){document.getElementById('amrap-controls').dataset.key=key;document.getElementById('amrap-controls').innerHTML=amrap?`<div class="card" style="margin-bottom:12px"><p class="small">${escape(current.name)} · ${b.items[amrapIndex%b.items.length].reps?b.items[amrapIndex%b.items.length].reps+' repetições previstas':b.items[amrapIndex%b.items.length].work+'s de referência'}</p>${btn('amrapDone','Concluir movimento','secondary full','style="min-height:42px;margin-top:10px"')}</div>`:'';}
}
async function requestWake(){try{if(navigator.wakeLock&&clock?.running&&document.visibilityState==='visible')wakeLock=await navigator.wakeLock.request('screen')}catch{/* Unsupported or denied: timing remains independent. */}}
function releaseWake(){wakeLock?.release().catch(()=>{});wakeLock=null}
function checkpoint(){if(clock){clock.amrapIndex=amrapIndex;save(s=>{s.session=clock.serialize()})}}
function sessionTick(){if(!clock||page!=='active')return;const snap=clock.tick();paintClock(snap);if(document.visibilityState==='visible')audio.cue({...snap,amrapIndex},clock.plan);if(snap.elapsed-lastCheckpoint>2){lastCheckpoint=snap.elapsed;checkpoint()}
 if(snap.finished){finishSession('completed');return}frame=requestAnimationFrame(sessionTick)}
async function startSession(recover=false){
 if(clock){cancelAnimationFrame(frame);clock.pause();audio.stop()}
 if(recover){clock=SessionClock.restore({...store.state.session,plan:applySavedCadences(updateRepetitionTargets(updateWarmupReferences(store.state.session.plan,{from:store.state.session.elapsed,excluded:store.state.excluded}),{from:store.state.session.elapsed}),store.state.exerciseCadences,{elapsed:store.state.session.elapsed,includeCurrent:false})});clock.plan=prepareSessionPlan(clock.plan,{elapsed:clock.offset});plan=clock.plan;amrapIndex=clock.amrapIndex||0;toast('Sessão recuperada em pausa. O tempo com a aplicação fechada não foi contado.')}else{clock=new SessionClock(prepareSessionPlan(plan));amrapIndex=0}
 lastCheckpoint=0;paintedStep='';page='active';render();
 if(!recover){audio.resetCue();const activation=audio.unlock();clock.start();const ready=audio.status.context==='running';audio.cue({...clock.getSnapshot(),amrapIndex},clock.plan);activation.then(ok=>{if(ok&&!ready&&page==='active'&&clock?.running)audio.beep('start')});requestWake();if(store.state.preferences.voice&&!audio.voice)toast('Voz pt-PT indisponível. Ativos: instruções visuais e bips.');}
 checkpoint();frame=requestAnimationFrame(sessionTick);
}
function finishSession(status){cancelAnimationFrame(frame);clock.pause();audio.stop();releaseWake();const snap=clock.getSnapshot();summary={id:crypto.randomUUID(),date:new Date().toISOString(),plan:structuredClone(clock.plan),actualSeconds:Math.round(clock.activeElapsed),timelineSeconds:Math.round(snap.elapsed),status,completedSteps:[...clock.completedSteps],completedReps:structuredClone(clock.completedReps),rounds:structuredClone(clock.rounds),changes:structuredClone(clock.changes),rating:0,notes:''};
 save(s=>{s.history.unshift(summary);s.session=null}).then(ok=>{if(ok)document.querySelector('#summary-storage')?.removeAttribute('hidden')});
 clock=null;
 rating=0;page='summary';render();if(status==='completed'){celebrateWorkout(`${summary.plan.name} · ${formatTime(summary.actualSeconds)}`);audio.unlock().then(()=>audio.beep('finish'));setTimeout(()=>audio.speak('Treino concluído. Muito bem! Reserva um momento para recuperar.'),850)}
}
function summaryPage(){if(!summary)return home();return `${header()}<div class="success-ring">${icon('check')}</div><div class="center"><div class="eyebrow">MAIS UM PASSO DADO</div><h1>${summary.status==='completed'?'O esforço é teu.<br>A conquista também.':'Por hoje, está feito.'}</h1><p class="sub">${escape(summary.plan.name)}</p></div><div class="stats"><div class="stat"><strong>${formatTime(summary.actualSeconds)}</strong><span>tempo ativo</span></div><div class="stat"><strong>${formatTime(summary.plan.duration)}</strong><span>programados</span></div><div class="stat"><strong>${summary.completedSteps.filter(id=>summary.plan.timeline.find(t=>t.id===id)?.kind==='work').length}</strong><span>séries concluídas</span></div></div><div class="callout">${summary.status==='completed'?'Sessão concluída':'Sessão terminada antecipadamente'} <span id="summary-storage" ${store.status.persistent?'':'hidden'}>· guardada no histórico</span>. ${summary.changes.length?summary.changes.length+' alterações registadas.':''}</div><form id="summary-form"><div class="field"><label for="summary-name">Dá um nome a este treino</label><input id="summary-name" name="name" value="${escape(summary.plan.name)}" maxlength="80" required></div><div class="field"><label>Como correu?</label><div class="stars" role="group" aria-label="Classificação de 1 a 5">${[1,2,3,4,5].map(n=>btn('rate','★',n<=rating?'on':'',`type="button" data-value="${n}" aria-label="${n} estrelas" aria-pressed="${n<=rating}"`)).join('')}</div></div>${feedbackFields(summary)}<label class="toggle"><span>Marcar como favorito</span><input type="checkbox" name="favorite"></label><button class="primary full" style="margin-top:22px">Guardar treino e avaliação ${icon('heart')}</button></form>${btn('navigate','Voltar ao início','secondary full','style="margin-top:10px" data-page="home"')}`}
function persistPlan(){save(s=>{s.lastPlan=plan})}
function usePlan(p){plan=applySavedCadences(updateRepetitionTargets(updateWarmupReferences(p,{excluded:store.state.excluded})),store.state.exerciseCadences);config={...plan.config};page='preview';persistPlan();render()}
function newPlan(){config.excluded=[...store.state.excluded];plan=generate(config,store.state);persistPlan();page='preview';render()}
function captureConfig(){const form=document.getElementById('config-form');if(!form)return;const f=new FormData(form);config={...config,minutes:Number(f.get('minutes')),warmup:f.has('warmup'),lowImpact:f.has('lowImpact'),preferFavorites:f.has('preferFavorites'),cooldown:Number(f.get('cooldown'))}}
function updatePlanName(){const input=document.getElementById('plan-name');if(input)plan.name=input.value.trim()||`${plan.config.modality} · ${plan.config.minutes} min`}
function savedSource(id){return store.state.saved.find(s=>s.id===id)}
function showHistory(id){const h=store.state.history.find(h=>h.id===id);openModal(`${modalHead(escape(h.plan.name))}<p class="small muted">${date(h.date)} · ${h.status==='completed'?'Concluído':'Terminado antecipadamente'}</p><div class="summary-strip"><span>Ativo: ${formatTime(h.actualSeconds)}</span><span>Programado: ${formatTime(h.plan.duration)}</span></div><p class="small">${h.rating?'★'.repeat(h.rating):'Sem classificação'}<br>${escape(h.notes||'Sem notas.')}</p><div class="details-label">Execução registada</div>${h.plan.blocks.map(b=>`<div style="margin-top:14px"><h3>${escape(b.name)}</h3>${b.items.map(i=>{const steps=h.plan.timeline.filter(t=>t.itemId===i.id&&t.kind!=='rest');const done=steps.filter(t=>h.completedSteps.includes(t.id)).length;const reps=steps.reduce((n,t)=>n+(h.completedReps[t.id]||0),0);return `<p class="small muted">${escape(i.exercise.name)} · ${done}/${i.sets} séries${i.reps?' · '+reps+' rep. confirmadas':''}</p>`}).join('')}</div>`).join('')}<div class="details-label">AMRAP</div><p class="small muted">${Object.values(h.rounds).reduce((a,b)=>a+b,0)} voltas completas confirmadas.</p><div class="details-label">Alterações</div>${h.changes.length?h.changes.map(c=>`<p class="small muted">${formatTime(c.at)} · ${escape(c.reason)}</p>`).join(''):'<p class="small muted">Sem alterações durante a sessão.</p>'}<div class="notice">As repetições são confirmadas pelo utilizador. A contagem guiada indica apenas uma cadência prevista.</div>`)}
app.addEventListener('click',handleClick);content.addEventListener('click',handleClick);
async function handleClick(event){const el=event.target.closest('[data-action]');if(!el)return;const a=el.dataset.action,id=el.dataset.id;try{
 if(a==='counterMode'){sequenceUI.suspend();counterMode=el.dataset.value;render()}
 else if(a==='navigate'){sequenceUI.suspend();captureConfig();if(page==='counter')pauseCounterPanel(document.getElementById('counter-panel'));if(el.dataset.page==='counter'){audio.stop();if(clock?.running){clock.pause();releaseWake();checkpoint()}}page=el.dataset.page;if(page==='library'){onlyFavorites=false;filter='Todos'}render()}
 else if(a==='settings'||a==='sessionAudio'){sequenceUI.suspend();if(page==='counter')pauseCounterPanel(document.getElementById('counter-panel'));if(a==='sessionAudio'&&clock.running){clock.pause();audio.stop();releaseWake();checkpoint()}settings();content.insertAdjacentHTML('beforeend',appearanceSettings())}
 else if(a==='cloudSettings'){sequenceUI.suspend();pauseCounterPanel(document.getElementById('counter-panel'));if(clock?.running){clock.pause();audio.stop();releaseWake();checkpoint();paintClock(clock.getSnapshot())}showCloudSettings()}
 else if(a==='cloudSync'){await cloud.sync();paintCloudStatus()}
 else if(a==='cloudLogout'){await cloud.logout();showCloudSettings()}
 else if(a==='cloudSQL'){downloadCloudSchema()}
 else if(a==='retryStorage'){const ok=await store.retry();paintStorageStatus();if(ok)toast('Dados guardados neste dispositivo.')}
 else if(a==='closeModal'){modal.close();editing=null;modalExercise=null}
 else if(a==='duration'){captureConfig();config.minutes=Number(el.dataset.value);render({scroll:false})}
 else if(a==='level'){captureConfig();config.level=Number(el.dataset.value);render({scroll:false})}
 else if(a==='modality'){captureConfig();config.modality=el.dataset.value;render({scroll:false})}
 else if(a==='quick30'||a==='quick20'){config={...config,minutes:a==='quick30'?30:20,modality:a==='quick30'?'Full Body':'Cardio e core',lowImpact:a==='quick20',included:[]};newPlan()}
 else if(a==='favorites'){onlyFavorites=true;filter='Todos';search='';page='library';render()}
 else if(a==='filter'){filter=el.dataset.value;render({scroll:false})}
 else if(a==='demoPhase'){
 const figure=el.closest('.exercise-demo'),exercise=byId[id]||clock?.plan.blocks.flatMap(b=>b.items).find(i=>i.exercise.id===id)?.exercise,entry=movementFor(exercise),phase=Number(el.dataset.phase);
 if(figure&&entry&&Number.isInteger(phase)&&phase>=0&&phase<entry.poses.length){figure.querySelector('.demo-image').innerHTML=movementSvg(exercise,{phase});figure.querySelector('.demo-caption').textContent=entry.labels[phase];figure.querySelectorAll('[data-action="demoPhase"]').forEach(button=>{const selected=Number(button.dataset.phase)===phase;button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected))});}
 }
 else if(a==='details')showDetails(id);
 else if(a==='favoriteExercise'){save(s=>{s.favorites=s.favorites.includes(id)?s.favorites.filter(x=>x!==id):[...s.favorites,id]});if(modal.open&&modalExercise)showDetails(id);else render({scroll:false})}
 else if(a==='excludeExercise'){save(s=>{s.excluded=s.excluded.includes(id)?s.excluded.filter(x=>x!==id):[...s.excluded,id]});showDetails(id)}
 else if(a==='edit')editDialog(el.dataset.block,el.dataset.item);
 else if(a==='regenerate'){plan=regenerateBlock(plan,el.dataset.block,store.state);persistPlan();render({scroll:false});toast('Bloco renovado. Duração preservada.')}
 else if(a==='moveUp'||a==='moveDown'){const b=plan.blocks.find(b=>b.id===editing.blockId),i=b.items.findIndex(i=>i.id===editing.itemId),j=i+(a==='moveUp'?-1:1);if(j>=0&&j<b.items.length){[b.items[i],b.items[j]]=[b.items[j],b.items[i]];rebuild(plan);persistPlan();render({scroll:false});toast('Ordem atualizada.')}else toast('O exercício já está no limite da lista.')}
 else if(a==='savePlan'){updatePlanName();if(await save(s=>{const at=s.saved.findIndex(p=>p.id===plan.id);if(at<0)s.saved.unshift(structuredClone(plan));else s.saved[at]=structuredClone(plan);s.lastPlan=plan}))toast('Treino guardado no dispositivo.')}
 else if(a==='start'){updatePlanName();if(store.state.session&&!clock){openModal(`${modalHead('Já existe uma sessão')}<p class="small muted">Recupera o treino em pausa ou termina essa sessão antes de iniciar outra.</p>${btn('recover','Recuperar sessão','primary full','style="margin-top:20px"')}${btn('discardSession','Eliminar sessão em pausa','danger full','style="margin-top:10px"')}`)}else{persistPlan();await startSession()}}
 else if(a==='recover'){modal.close();await startSession(true)}
 else if(a==='discardSession'){if(await save(s=>{s.session=null})){modal.close();toast('Sessão em pausa eliminada. Podes iniciar o novo treino.')}}
 else if(a==='changePace'){changeExercisePace(el.dataset.direction)}
 else if(a==='togglePause'){if(clock.running){clock.pause();audio.stop();releaseWake()}else{await audio.unlock();clock.resume();audio.speak('Começa.',{hold:true});requestWake()}checkpoint();paintClock(clock.getSnapshot())}
 else if(a==='nextStep'||a==='previousStep'){const s=clock.getSnapshot();audio.stop();audio.resetCue();if(clock.running)await audio.unlock();if(a==='nextStep'){if(s.index===clock.plan.timeline.length-1){openModal(`${modalHead('Terminar agora?')}<p class="small">O último intervalo ainda não terminou. A sessão será guardada como terminada antecipadamente.</p>${btn('confirmStop','Terminar sessão','danger full','style="margin-top:20px"')}`);clock.pause();audio.stop();releaseWake();checkpoint();return}clock.seek(s.step.end,'Etapa avançada manualmente')}else clock.seek(clock.plan.timeline[Math.max(0,s.index-1)].start,'Etapa anterior repetida');paintedStep='';checkpoint()}
 else if(a==='stop'){clock.pause();audio.stop();releaseWake();checkpoint();openModal(`${modalHead('Por hoje, chega?')}<p class="small muted">Podes guardar a sessão realizada ou continuar de onde ficaste.</p><div class="footer-actions">${btn('closeModal','Continuar','secondary')}${btn('confirmStop','Terminar','danger')}</div>`)}
 else if(a==='confirmStop'){modal.close();finishSession('interrupted')}
 else if(a==='confirmReps'||a==='amrapDone'){const s=clock.getSnapshot(),b=clock.plan.blocks.find(b=>b.id===s.step.blockId),i=a==='amrapDone'?b.items[amrapIndex%b.items.length]:b.items.find(i=>i.id===s.step.itemId);clock.pause();audio.stop();releaseWake();checkpoint();openModal(`${modalHead('Registar execução')}<p class="small muted">${escape(i.exercise.name)}. Regista o que realizaste; a sessão está em pausa.</p><form id="reps-form" data-amrap="${a==='amrapDone'}"><div class="field"><label for="actual-reps">${i.reps?'Repetições realizadas':'Segundos de isometria realizados'}</label><input id="actual-reps" name="reps" type="number" min="0" max="999" required value="${i.reps||i.work}"></div><button class="primary full">Confirmar e retomar</button></form>`)}
 else if(a==='substituteActive'){const s=clock.getSnapshot();if(!s.step.exercise||s.step.kind==='rest'){toast('Substitui durante uma etapa de execução.');return}clock.pause();audio.stop();releaseWake();checkpoint();const alts=alternatives(s.step.exercise,{...clock.plan.config,phase:s.step.kind},store.state.excluded);openModal(`${modalHead('Substituir exercício')}<p class="small muted">Esta série e as seguintes usarão o novo movimento. Os tempos mantêm-se.</p><div class="amrap-list">${alts.length?alts.map(e=>btn('applyActiveSwap',escape(e.name),'secondary',`data-id="${e.id}"`)).join(''):'<p class="small muted">Sem alternativas compatíveis. Podes avançar esta etapa ou manter o movimento.</p>'}</div>`)}
 else if(a==='applyActiveSwap'){const s=clock.getSnapshot(),oldName=s.step.exercise.name;for(const step of clock.plan.timeline)if(step.itemId===s.step.itemId&&step.start>=s.step.start){step.exercise=structuredClone(byId[id]);if(step.kind==='work')Object.assign(step,repetitionTarget(step.exercise,step.duration,clock.plan.config.level))}const item=clock.plan.blocks.find(b=>b.id===s.step.blockId).items.find(i=>i.id===s.step.itemId);item.exercise=structuredClone(byId[id]);Object.assign(item,repetitionTarget(item.exercise,item.work,clock.plan.config.level));clock.changes.push({at:s.elapsed,reason:`Substituição de ${oldName} por ${byId[id].name}`});modal.close();paintedStep='';checkpoint();toast('Exercício substituído. Retoma quando quiseres.')}
 else if(a==='openSaved')usePlan(savedSource(id));
 else if(a==='repeatHistory')usePlan(store.state.history.find(h=>h.id===id).plan);
 else if(a==='variant'){const source=savedSource(id);config={...source.config,included:[]};plan=generate(config,{...store.state,history:[{plan:source},...store.state.history]});plan.name=source.name+' · Variante';usePlan(plan)}
 else if(a==='progression'){const source=structuredClone(savedSource(id));source.id=crypto.randomUUID();source.name+=' · Progressão';for(const b of source.blocks)if(b.type==='main'&&b.format!=='amrap')for(const i of b.items){const shift=Math.min(3,Math.max(0,i.rest-5));i.rest-=shift;i.work+=shift}for(const b of source.blocks)if(b.type==='main')for(const i of b.items)if(i.reps)i.reps+=1;rebuild(source);usePlan(source);toast('Proposta: até +3s de execução e +1 repetição prevista. Revê antes de começar.')}
 else if(a==='favoritePlan'){save(s=>{const p=s.saved.find(p=>p.id===id);p.favorite=!p.favorite});render({scroll:false})}
 else if(a==='deleteSaved'){openModal(`${modalHead('Eliminar este treino?')}<p class="small muted">O histórico de execuções é preservado.</p>${btn('confirmDeleteSaved','Eliminar treino guardado','danger full',`data-id="${id}" style="margin-top:20px"`)}`)}
 else if(a==='confirmDeleteSaved'){save(s=>{s.saved=s.saved.filter(p=>p.id!==id)});modal.close();render({scroll:false})}
 else if(a==='historyDetails')showHistory(id);
 else if(a==='editWorkoutRecord'){sequenceUI.suspend();pauseCounterPanel(document.getElementById('counter-panel'));showWorkoutRecord(el.dataset.source,Number(el.dataset.index))}
 else if(a==='rate'){rating=Number(el.dataset.value);app.querySelectorAll('[data-action="rate"]').forEach(b=>{b.classList.toggle('on',Number(b.dataset.value)<=rating);b.setAttribute('aria-pressed',Number(b.dataset.value)<=rating)})}
 else if(a==='testAudio'){if(page==='active'&&clock?.running){clock.pause();audio.stop();releaseWake();checkpoint();paintClock(clock.getSnapshot())}const activation=audio.unlock();audio.speak('Teste de som. Flexões. Série dois. Quinze repetições.');await activation;const beep=audio.beep('start');paintAudioStatus(audio.status);if(!beep)toast(audio.status.error||'Ativa os bips e aumenta o volume nas definições.');else if(!audio.voice)toast('Bip emitido. A voz pt-PT não está disponível neste navegador.');}
 else if(a==='export'){await exportAllData()}
 else if(a==='importBackup'){document.getElementById('import-file').click()}
 else if(a==='includeExercises'){captureConfig();openModal(`${modalHead('Incluir no próximo treino')}<p class="small muted">Escolhe até 6 movimentos compatíveis com o teu nível e impacto. A seleção respeita os grupos do treino; se não couber, o gerador avisa.</p><form id="include-form"><div style="max-height:50vh;overflow:auto;margin:15px 0">${exercises.filter(e=>categories.indexOf(e.category)<6&&suitableForMain(e,config.level)&&e.difficulty<=config.level&&(!config.lowImpact||e.impact==='low')&&!store.state.excluded.includes(e.id)).map(e=>`<label class="toggle"><span>${escape(e.name)}</span><input type="checkbox" name="include" value="${e.id}" ${config.included.includes(e.id)?'checked':''}></label>`).join('')}</div><button class="primary full">Aplicar seleção</button></form>`)}
 else if(a==='install'&&installPrompt){await installPrompt.prompt();installPrompt=null}
 }catch(err){toast(err.message||'Não foi possível concluir esta ação.');console.error(err)}}
app.addEventListener('submit',submit);content.addEventListener('submit',submit);
async function submit(event){event.preventDefault();const form=event.target,f=new FormData(form);try{
 if(form.id==='cloud-project-form'){
  await cloud.configure(f.get('url'),f.get('key'));showCloudSettings();
 }
 else if(form.id==='cloud-account-form'){
  const mode=event.submitter?.value||'password';
  if(mode==='code'){await cloud.sendCode(f.get('email'));paintCloudStatus()}
  else if(mode==='verify'){await cloud.verifyCode(f.get('email'),f.get('code'));showCloudSettings()}
  else{await cloud.login(f.get('email'),f.get('password'));showCloudSettings()}
 }
 else if(form.id==='workout-feedback-form'){
  const source=form.dataset.source,index=Number(form.dataset.index),feedback=readWorkoutFeedback(f);
  const saved=await save(state=>{
   const record=recordArray(state,source)[index];
   if(!record||String(record.id||'')!==form.dataset.recordId||record.date!==form.dataset.recordDate)throw Error('O histórico mudou. Abre novamente este treino.');
   Object.assign(record,feedback);
  });
  if(source==='counter')restoreCounterBackup(document.getElementById('counter-panel'),store.state.fittempo);
  if(source==='crossfit'&&summary?.id===form.dataset.recordId)Object.assign(summary,feedback);
  modal.close();render({scroll:false});
  if(saved)toast('Notas, dificuldade e calorias guardadas.');
 }
 else if(form.id==='config-form'){captureConfig();newPlan()}
 else if(form.id==='edit-form'){const b=plan.blocks.find(b=>b.id===editing.blockId),i=b.items.find(i=>i.id===editing.itemId);const exercise=f.get('exercise')===i.exercise.id?i.exercise:structuredClone(byId[f.get('exercise')]);plan.config.excluded=[...store.state.excluded];plan=editItem(plan,editing.blockId,editing.itemId,{exercise,sets:Number(f.get('sets')),work:Number(f.get('work')),rest:Number(f.get('rest')),reps:f.get('reps')?Number(f.get('reps')):null,locked:f.has('locked')});save(s=>{s.lastPlan=plan;const saved=s.saved.findIndex(p=>p.id===plan.id);if(saved>=0)s.saved[saved]=structuredClone(plan)});modal.close();render({scroll:false});toast('Plano atualizado. Duração exata preservada.')}
 else if(form.id==='settings-form'){const stored=await save(s=>{s.preferences={...s.preferences,voice:f.has('voice'),beeps:f.has('beeps'),advanceWarning:f.has('advanceWarning'),voiceURI:f.get('voiceURI'),voiceMode:f.get('voiceMode'),voiceVolume:Number(f.get('voiceVolume')),beepVolume:Number(f.get('beepVolume'))}});audio.refreshVoices();modal.close();toast(stored?'Preferências guardadas.':'Preferências aplicadas apenas nesta sessão. Exporta os dados antes de fechar.')}
 else if(form.id==='include-form'){const included=f.getAll('include');if(included.length>6)throw Error('Escolhe no máximo 6 exercícios.');config.included=included;modal.close();render({scroll:false})}
 else if(form.id==='reps-form'){const s=clock.getSnapshot(),n=Number(f.get('reps'));if(!Number.isInteger(n)||n<0||n>999)throw Error('Número de repetições inválido.');if(form.dataset.amrap==='true'){const b=clock.plan.blocks.find(b=>b.id===s.step.blockId);const key=s.step.id+'-movement-'+amrapIndex;clock.completedReps[key]=n;amrapIndex++;if(amrapIndex%b.items.length===0)clock.rounds[s.step.id]=(clock.rounds[s.step.id]||0)+1;clock.changes.push({at:s.elapsed,reason:`AMRAP: ${n} ${b.items[(amrapIndex-1)%b.items.length].reps?'repetições':'segundos'} em ${b.items[(amrapIndex-1)%b.items.length].exercise.name}`})}else{clock.completedReps[s.step.id]=n;if(s.step.format==='emom'){
 if(!clock.completedSteps.includes(s.step.id))clock.completedSteps.push(s.step.id);
 // Finish early within the minute: the remaining execution budget becomes rest without advancing global time.
 const remaining=s.step.end-s.elapsed;if(remaining>0){const split=Math.max(0,s.elapsed-s.step.start);const rest=clock.plan.timeline[s.index+1];s.step.duration=split;s.step.end=s.elapsed;if(rest?.kind==='rest'){rest.start=s.elapsed;rest.duration=rest.end-rest.start}clock.lastIndex=-1;clock.changes.push({at:s.elapsed,reason:'EMOM: execução confirmada; restante minuto para descanso.'})}
 }}modal.close();await audio.unlock();clock.resume();requestWake();checkpoint();paintedStep=''}
 else if(form.id==='summary-form'){summary.plan.name=String(f.get('name')).trim()||summary.plan.name;summary.rating=rating;Object.assign(summary,readWorkoutFeedback(f));summary.plan.notes=summary.notes;summary.plan.rating=rating;summary.plan.favorite=f.has('favorite');if(await save(s=>{const h=s.history.findIndex(h=>h.id===summary.id);if(h>=0)s.history[h]=structuredClone(summary);else s.history.unshift(structuredClone(summary));const p=s.saved.findIndex(p=>p.id===summary.plan.id);if(p>=0)s.saved[p]=structuredClone(summary.plan);else s.saved.unshift(structuredClone(summary.plan))})){page='saved';render();toast('Treino e avaliação guardados.')}}
 }catch(err){const error=document.getElementById('edit-error');if(form.id==='edit-form'&&error)error.textContent=err.message;else toast(err.message);console.error(err)}}
app.addEventListener('input',e=>{if(e.target.id==='custom-minutes'){const minutes=Number(e.target.value);if(e.target.validity.valid)config.minutes=minutes;app.querySelectorAll('[data-action="duration"]').forEach(button=>{const selected=e.target.validity.valid&&Number(button.dataset.value)===minutes;button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected))})}if(e.target.id==='search'){const selection=e.target.selectionStart;search=e.target.value;render({scroll:false});const input=document.getElementById('search');input.focus();input.setSelectionRange(selection,selection)}});
app.addEventListener('change',e=>{if(e.target.id==='only-favorites'){onlyFavorites=e.target.checked;render({scroll:false})}if(e.target.id==='plan-name'){updatePlanName();persistPlan()}});
document.addEventListener('change',async e=>{if(e.target.id==='app-theme'){await save(state=>state.preferences.theme=e.target.value);applyTheme();return}if(e.target.closest('#counter-settings-form')){counterCommand(document.getElementById('counter-panel'),'settings',{voice:document.querySelector('#counter-settings-form [name=voice]').checked,beeps:document.querySelector('#counter-settings-form [name=beeps]').checked});return}if(e.target.id!=='import-file'||!e.target.files[0])return;await importAllData(e.target.files[0]);e.target.value=''});
modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}});
window.addEventListener('pagehide',()=>{if(clock&&page==='active')checkpoint()});
document.addEventListener('visibilitychange',()=>{if(page!=='active')return;if(document.hidden){audio.stop();checkpoint()}else{if(clock.running){audio.unlock().catch(()=>{});requestWake()}clock.lastIndex=-1;clock.lastSecond=-1;paintedStep=''}});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e});
if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
window.addEventListener('online',()=>{toast('Ligação restabelecida.');paintCloudStatus();void cloud?.sync()});
window.addEventListener('offline',paintCloudStatus);
const celebrateWorkout=createWorkoutCelebration();
const sequenceUI=createSequenceUI({store,save,toast,showExercise:showDetails,showRecord:index=>showWorkoutRecord('sequences',index),onComplete:record=>celebrateWorkout(`${record.plan.name} · ${formatTime(record.duration)}`)});
render();
cloud=createCloudSync({store,device:await openCloudDevice(),onChange:paintCloudStatus,onApplied:()=>{
 paintStorageStatus();
 const frame=document.getElementById('counter-frame');
 frame?.contentWindow?.postMessage({type:'bodywod-counter-data',action:'history',data:{history:store.state.fittempo?.history||[]}},'*');
 if(!modal.open&&['launcher','home','saved','history','library'].includes(page))render({scroll:false});
}});
await cloud.initialize();
let cloudPoll=setInterval(()=>{if(!document.hidden)void cloud.sync()},30000);
window.addEventListener('pageshow',()=>{clearInterval(cloudPoll);cloudPoll=setInterval(()=>{if(!document.hidden)void cloud.sync()},30000);void cloud.sync()});
window.addEventListener('focus',()=>{void cloud.sync()});
window.addEventListener('pagehide',()=>{cloud.stop();clearInterval(cloudPoll)});

function cloudIndicator(){
 const state=cloudIndicatorState();
 return `<button type="button" class="cloud-indicator is-${state.name}" data-cloud-indicator data-action="cloudSettings" aria-label="${state.label}" title="${state.label}">${cloudStatusSvg(state.name)}</button>`;
}
function cloudIndicatorState(){
 const status=cloud?.status;
 if(navigator.onLine===false)return {name:'error',label:'Sem ligação à Internet · sincronização pendente'};
 if(status?.phase==='syncing')return {name:'syncing',label:'A sincronizar com o Supabase'};
 if(status?.phase==='error')return {name:'error',label:'Falha na sincronização · abrir detalhes'};
 if(!status?.connected)return {name:'disconnected',label:'Supabase · entrar para sincronizar'};
 if(status?.phase==='synced')return {name:'synced',label:'Treinos sincronizados com o Supabase'};
 return {name:'pending',label:'Alterações por sincronizar com o Supabase'};
}
function cloudStatusSvg(state){
 const cloudPath='M6 19a5 5 0 1 1 .5-9.975 6.5 6.5 0 0 1 12.1 1.1A4.5 4.5 0 0 1 18 19Z';
 const detail={
  error:'<path d="M3 3 21 21"/>',
  synced:'<path d="m9 13 2 2 4-4"/>',
  syncing:'<path class="cloud-activity" d="M9 14a3 3 0 0 1 5-2 M14 10v2h-2 M15 14a3 3 0 0 1-5 2 M10 18v-2h2"/>',
  pending:'<circle cx="12" cy="14" r="1" fill="currentColor" stroke="none"/>'
 };
 return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${cloudPath}"/>${detail[state]||''}</svg>`;
}
function paintCloudStatus(){
 if(!cloud)return;
 const status=cloud.status,state=cloudIndicatorState();
 document.querySelectorAll('[data-cloud-indicator]').forEach(button=>{
  button.className='cloud-indicator is-'+state.name;
  button.setAttribute('aria-label',state.label);button.title=state.label;
  button.innerHTML=cloudStatusSvg(state.name);
 });
 const message=content.querySelector('#cloud-status');
 if(message)message.textContent=status.message;
 const last=content.querySelector('#cloud-last-sync');
 if(last)last.textContent=status.lastSync?'Última sincronização: '+new Date(status.lastSync).toLocaleString('pt-PT'):'';
 content.querySelectorAll('[data-action="cloudSync"],[data-action="cloudLogout"]').forEach(button=>button.disabled=status.busy);
}
function showCloudSettings(){
 if(!cloud){toast('A ligação está a iniciar. Tenta novamente.');return}
 const status=cloud.status,connection=cloud.connection;
 openModal(`${modalHead('Sincronizar dispositivos')}
 <p class="small muted">Projeto Supabase · Rotas NL</p>
 <p id="cloud-status" class="notice" role="status"></p><p id="cloud-last-sync" class="small muted"></p>
 <p class="small">Sincroniza planos guardados, histórico, notas, calorias, favoritos e ritmos do Crossfit e FitTempo.</p>
 <details style="margin:20px 0" ${connection?'':'open'}><summary>Ligação ao projeto</summary>
 <form id="cloud-project-form"><div class="field"><label for="cloud-url">Project URL</label><input id="cloud-url" name="url" type="url" value="${escape(connection?.url||'')}" placeholder="https://xxxxxxxx.supabase.co" required></div>
 <div class="field"><label for="cloud-key">Chave pública publishable ou anon</label><input id="cloud-key" name="key" type="text" value="${escape(connection?.key||'')}" autocomplete="off" spellcheck="false" required></div><button class="secondary full">Guardar ligação</button></form>
 <p class="small muted">Usa o botão Connect no painel Supabase do Rotas NL para obter estes valores.</p></details>
 ${status.connected?`<p>Conta ligada · ${escape(status.email)}</p><div class="footer-actions">${btn('cloudSync','Sincronizar agora','primary')}${btn('cloudLogout','Terminar sessão','secondary')}</div>`:`
 <p class="small muted">Entra com a mesma conta em todos os dispositivos. Ao entrar, os treinos locais são reunidos com os desta conta.</p>
 <form id="cloud-account-form"><div class="field"><label for="cloud-email">Email da conta Rotas NL</label><input id="cloud-email" name="email" type="email" autocomplete="username" required></div>
 <div class="field"><label for="cloud-password">Palavra-passe</label><input id="cloud-password" name="password" type="password" autocomplete="current-password"></div>
 <button class="primary full" ${connection?'':'disabled'}>Entrar e sincronizar</button>
 <details style="margin-top:16px"><summary>Entrar com código por email</summary>
 <button type="submit" name="mode" value="code" class="secondary full" ${connection?'':'disabled'}>Enviar código</button>
 <div class="field"><label for="cloud-code">Código recebido por email</label><input id="cloud-code" name="code" inputmode="numeric" autocomplete="one-time-code"></div>
 <button type="submit" name="mode" value="verify" class="secondary full" ${connection?'':'disabled'}>Confirmar código e sincronizar</button></details></form>`}
 <details style="margin-top:20px"><summary>Preparar o Supabase</summary><p class="small muted">Executa o ficheiro de configuração BodyWOD uma vez no SQL Editor do projeto Rotas NL. Depois entra na conta.</p>${btn('cloudSQL','Descarregar configuração SQL','secondary full')}</details>`);
 paintCloudStatus();
}
function downloadCloudSchema(){
 const url=URL.createObjectURL(new Blob([CLOUD_SCHEMA_SQL],{type:'text/plain'}));
 const link=document.createElement('a');
 link.href=url;link.download='bodywod-supabase.sql';document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
}

function legacyCounterData(){
 try{return validateFitTempo({history:JSON.parse(localStorage.getItem('fittempo_history')||'[]')})}
 catch{return {history:[]}}
}
async function currentCounterData(){
 const live=await requestCounterBackup(document.getElementById('counter-panel'));
 if(live){validateFitTempo(live);return {...live,history:retainWorkoutFeedback(store.state.fittempo?.history,live.history)}}
 return store.state.fittempo||legacyCounterData();
}
async function exportAllData(){
 let fittempo,usedStoredCounter=false;
 try{fittempo=await currentCounterData()}
 catch{fittempo=store.state.fittempo||legacyCounterData();usedStoredCounter=true}
 const snapshot={...store.state,session:clock&&page==='active'?clock.serialize():store.state.session,generatorConfig:structuredClone(config),fittempo,unsavedSummary:summary||store.state.unsavedSummary||null};
 const blob=new Blob([JSON.stringify(makeBackup(snapshot,APP_VERSION),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download=`bodywod-completo-${new Date().toISOString().replace(/[:.]/g,'-')}.json`;
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
 toast(usedStoredCounter?'Ficheiro JSON preparado com a última cópia disponível do contador.':'Ficheiro JSON de Crossfit e FitTempo preparado.');
}
async function importAllData(file){
 try{
 const incoming=parseBackup(await file.text());
 const currentFitTempo=await currentCounterData();
 const merged=mergeBackup({...store.state,fittempo:currentFitTempo},incoming);
 if(merged.session)merged.session.wasRunning=false;
 const durable=await save(s=>Object.assign(s,merged));
 if(incoming.generatorConfig)config={...config,...incoming.generatorConfig};
 summary=store.state.unsavedSummary||summary;plan=clock?.plan||store.state.lastPlan;
 if(incoming.fittempo)restoreCounterBackup(document.getElementById('counter-panel'),merged.fittempo);
 audio.refreshVoices();applyTheme();modal.close();render({scroll:false});toast(durable?'Backup importado. Registos reunidos sem duplicados.':'Dados importados em memória. Guarda um ficheiro JSON antes de fechar.');
 }catch(error){toast(error.message||'Não foi possível importar o backup.');}
}
window.addEventListener('message',event=>{
 const frame=document.getElementById('counter-frame');if(event.source!==frame?.contentWindow)return;
 if(!['bodywod-counter-data-ready','bodywod-counter-data-changed'].includes(event.data?.type))return;
 if(event.data.type==='bodywod-counter-data-ready')applyTheme();
 try{
 const incoming=validateFitTempo(event.data.data);
 if(event.data.type==='bodywod-counter-data-ready'&&store.state.fittempo){
 restoreCounterBackup(document.getElementById('counter-panel'),store.state.fittempo);
 }else save(s=>{s.fittempo={...incoming,history:retainWorkoutFeedback(s.fittempo?.history,incoming.history)}});
 }catch{toast('Não foi possível sincronizar os dados do FitTempo.');}
});

function changeExercisePace(direction){
 if(!clock)return;
 const wasRunning=clock.running;clock.pause();audio.stop();
 const snap=clock.getSnapshot(),step=snap.step;
 if(step.kind!=='work'||!step.reps){if(wasRunning)clock.resume();return}
 const cadence=boundedCadence((step.cadence||3)+(direction==='faster'?-.25:.25)),oldCadence=step.cadence||3,oldDuration=clock.plan.duration;
 const updated=retimeExercisePlan(clock.plan,step.exercise.id,cadence,{elapsed:snap.elapsed});
 clock.plan=updated;clock.previousElapsed=snap.elapsed;clock.finished=false;clock.lastIndex=-1;plan=updated;
 clock.changes.push({at:snap.elapsed,exerciseId:step.exercise.id,oldCadence,cadence,durationBefore:oldDuration,durationAfter:plan.duration,reason:`Ritmo de ${step.exercise.name}: ${cadence} s por repetição; duração atualizada.`});
 save(s=>{s.exerciseCadences={...s.exerciseCadences,[step.exercise.id]:cadence};s.lastPlan=structuredClone(plan)});
 const next=clock.getSnapshot();audio.lastRep=repetitionAt(next.step,next.elapsed-next.step.start);audio.lastElapsed=next.elapsed-next.step.start;audio.clusterRest=clusterPause(next.step,audio.lastElapsed)?.group||null;
 if(wasRunning)clock.resume();checkpoint();paintClock(clock.getSnapshot());toast(`${cadence.toLocaleString('pt-PT')} s por repetição · ritmo guardado · tempo restante ${formatTime(clock.getSnapshot().totalRemaining)}`);
}
}
startBodyWOD().catch(error=>console.error('Não foi possível iniciar o BodyWOD.',error));
