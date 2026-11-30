import {installSequenceReordering} from './sequence-drag.js';
import {orderedSequencePlans,moveSavedSequence,saveSequencePlan,moveSequenceItem,sequenceUpcoming,isSequenceRest,sequenceRestExercise,sequenceById,sequenceExercises,sequencePhase,orderSequencePhases,sequenceSections,formatSequenceDuration,sequencePaceTest,sequenceDefaults,applySequenceDefaults,isSequencePaceVerified,setSequenceCadence,confirmSequencePace,parseSequenceSeconds,sequenceCategories,sequenceCategory,newSequence,duplicateSequence,emptySequences,sequenceItem,sequenceCadence,sequenceTimeline,validateSequence,measuredCadence,SequenceRunner,sequenceId} from './sequences.js';
import {CoachAudio,spokenNumber} from './audio.js';
import {formatTime} from './timer.js';
import {exerciseDemonstration} from './movement.js';
export function createSequenceUI({store,save,toast,showExercise,showRecord=()=>{},onComplete=()=>{}}){
 const htmlEscape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let root=null,runner=null,raf=null,generation=0,lastRep=0,lastSecond=-1,lastCheckpoint=0,wake=null,wakeEpoch=0,paceTest=null,calibration=null,category='Todos',search='',reordering=null,savedReordering=null,savedListOpen=false;
 const expandedItems=new Set();
 const coach=new CoachAudio(()=>({...store.state.preferences,voice:true,voiceMode:'full'}));
 const data=()=>store.state.fittempoSequences||emptySequences();
 function update(fn){return save(s=>{s.fittempoSequences??=emptySequences();fn(s.fittempoSequences)})}
 const action=(name,label,extra='',style='secondary')=>`<button type="button" class="${style}" data-seq="${name}" ${extra}>${label}</button>`;
 const decimalText=value=>Number(value).toLocaleString('pt-PT',{useGrouping:false,maximumFractionDigits:2});
 const number=(label,field,value,min,max,step=1)=>`<label>${label}<input type="${step===.01?'text':'number'}" inputmode="${step===.01?'decimal':'numeric'}" data-field="${field}" value="${step===.01?decimalText(value):value}" ${step===.01?`data-decimal="true" data-min="${min}" data-max="${max}" placeholder="Ex.: 1,33"`:`min="${min}" max="${max}" step="${step}"`} required></label>`;
 function estimate(){try{const steps=sequenceTimeline(data().draft,data().cadences);return formatSequenceDuration(steps.at(-1).end)}catch{return '—'}}
 function library(){const order=['Aquecimento','Peito e tríceps','Ombros e braços','Pernas e glúteos','Costas e cadeia posterior','Abdominais e core','Cardio e corpo inteiro','Retorno à calma','Descanso'];let previous='';const found=sequenceExercises.filter(e=>sequenceCategory(e,category)&&[e.name,...(e.aliases||[])].some(name=>name.toLocaleLowerCase('pt').includes(search.toLocaleLowerCase('pt')))).sort((a,b)=>order.indexOf(a.category)-order.indexOf(b.category));return `<div class="sequence-library">${found.length?found.map(e=>{const heading=category==='Todos'&&previous!==e.category?`<h3 class="sequence-category-heading">${htmlEscape(e.category)}</h3>`:'';previous=e.category;return `${heading}<div class="sequence-library-row"><span><strong>${htmlEscape(e.name)}</strong><small>${htmlEscape(e.category)}</small></span><div class="sequence-library-actions">${e.id===sequenceRestExercise.id?'':action('details','ⓘ Ver exercício',`data-id="${e.id}" aria-label="Ver exercício: ${htmlEscape(e.name)}"`)}${action('add','+ Adicionar',`data-id="${e.id}" aria-label="Adicionar ${htmlEscape(e.name)}"`)}</div></div>`}).join(''):'<p class="muted">Nenhum exercício encontrado.</p>'}</div>`}
 function builder(){const d=data(),draft=d.draft,savedPlans=orderedSequencePlans(d.plans),defaults=sequenceDefaults(draft),paceIds=[...new Set(draft.items.filter(i=>i.mode==='reps').map(i=>i.exerciseId))];return `<div class="sequence-intro"><h2>Monta o teu treino</h2><p class="sub">Escolhe os movimentos, mede o teu ritmo e treina com voz.</p>${action('new','+ Nova sequência','','primary full')}</div>
 ${d.session?`<div class="notice"><p>Há uma sequência em pausa. Para treinar com os valores editados abaixo, toca em Começar.</p>${action('recover','Recuperar sequência')}${action('discardSession','Descartar sessão guardada','','text-button')}</div>`:''}
 ${d.plans.length?`<details class="sequence-saved saved-sequences" ${savedListOpen?'open':''}><summary>Sequências guardadas (${d.plans.length})</summary><p class="small muted">Arrasta pela pega ⠿ ou usa as setas para escolher a ordem.</p><div class="saved-sequences-list" role="list">${savedPlans.map((p,index)=>`<div class="saved-sequence-row" data-saved-id="${p.id}" role="listitem"><button type="button" class="sequence-drag-handle" data-saved-drag aria-label="Arrastar treino ${htmlEscape(p.name)}" title="Arrasta ou usa as setas do teclado para organizar">⠿</button><span class="saved-sequence-name">${htmlEscape(p.name)}</span><div class="saved-sequence-order">${action('savedUp','↑',`data-id="${p.id}" aria-label="Mover ${htmlEscape(p.name)} para cima" ${index===0?'disabled':''}`,'mini-button')}${action('savedDown','↓',`data-id="${p.id}" aria-label="Mover ${htmlEscape(p.name)} para baixo" ${index===savedPlans.length-1?'disabled':''}`,'mini-button')}</div><div class="saved-sequence-actions">${action('startSaved','▶ Treinar',`data-id="${p.id}" aria-label="Treinar ${htmlEscape(p.name)}"`,'primary')}${action('load','Editar',`data-id="${p.id}" aria-label="Editar ${htmlEscape(p.name)}"`)}${action('duplicate','Duplicar',`data-id="${p.id}" aria-label="Duplicar ${htmlEscape(p.name)}"`)}</div></div>`).join('')}</div></details>`:''}
 <label class="sequence-name">Nome da sequência<input id="sequence-name" maxlength="80" value="${htmlEscape(draft.name)}"></label>
 <section class="card sequence-defaults" aria-label="Valores gerais da sequência"><h3>Valores gerais</h3><p class="small muted">Define antes de adicionar exercícios. Depois podes ajustar cada um.</p><div class="sequence-fields"><label>Séries gerais<input id="sequence-default-sets" type="number" inputmode="numeric" min="1" max="100" step="1" value="${defaults.sets}" required></label><label>Repetições gerais<input id="sequence-default-reps" type="number" inputmode="numeric" min="1" max="1000" step="1" value="${defaults.reps}" required></label></div>${action('applyDefaults','Aplicar também aos exercícios já inseridos',draft.items.length?'':'disabled','secondary full')}<p class="small muted">Nos exercícios por tempo, aplica apenas o número de séries.</p></section>
 <div class="sequence-total" role="status"><span>DURAÇÃO PREVISTA</span><strong id="sequence-total">${estimate()}</strong><small>Execução + descansos · falas e pausas manuais à parte</small></div>
 <p class="sequence-drag-hint">Arrasta pela pega ⠿ para reorganizar dentro de cada fase.</p><form id="sequence-builder"><div class="sequence-items">${draft.items.length?sequenceSections(draft,d.cadences).map(section=>`<section class="sequence-phase" aria-label="${section.label}"><div class="sequence-phase-heading"><h3>${section.label}</h3><span class="sequence-phase-time" data-phase="${section.key}">${formatSequenceDuration(section.duration)}</span></div>${section.items.map(({item,index:i,duration})=>{const e=sequenceById[item.exerciseId],verified=item.mode==='reps'&&isSequencePaceVerified(d,e.id),canUp=i>0&&sequencePhase(draft.items[i-1])===section.key,canDown=i<draft.items.length-1&&sequencePhase(draft.items[i+1])===section.key;return `<details name="sequence-exercises" class="sequence-item card ${verified?'pace-verified':''}" data-item="${item.id}" ${expandedItems.has(item.id)?'open':''}><summary class="sequence-item-summary"><button type="button" class="sequence-drag-handle" data-sequence-drag aria-label="Arrastar ${htmlEscape(e.name)}" title="Arrasta para mover. Usa as setas do teclado para subir ou descer.">⠿</button><span class="sequence-verified-mark" aria-label="Velocidade confirmada" ${verified?'':'hidden'}>✓</span><span class="sequence-item-name" title="${htmlEscape(e.name)}">${i+1}. ${htmlEscape(e.name)}</span><span class="sequence-item-brief">${item.sets}×${item.mode==='reps'?item.reps:decimalText(item.seconds)+' s'}</span><span class="sequence-row-duration">${formatSequenceDuration(duration)}</span><span class="sequence-disclosure" aria-hidden="true">⌄</span></summary><div class="sequence-item-body"><div class="row between"><h3>${htmlEscape(e.name)}</h3><div class="sequence-order">${action('up','↑',`data-item="${item.id}" aria-label="Subir ${htmlEscape(e.name)}" ${canUp?'':'disabled'}`,'mini-button')}${action('down','↓',`data-item="${item.id}" aria-label="Descer ${htmlEscape(e.name)}" ${canDown?'':'disabled'}`,'mini-button')}${action('remove','×',`data-item="${item.id}" aria-label="Retirar ${htmlEscape(e.name)}"`,'mini-button')}</div></div>
 ${isSequenceRest(item)?`<div class="sequence-fields">${number('Duração do descanso (segundos)','seconds',item.seconds,.01,3600,.01)}</div><p class="small muted">Pausa cronometrada. Substitui o descanso automático na entrada desta pausa.</p>`:`<div class="sequence-fields"><label>Contar por<select data-field="mode"><option value="reps" ${item.mode==='reps'?'selected':''}>Repetições</option><option value="time" ${item.mode==='time'?'selected':''}>Tempo</option></select></label>${item.mode==='reps'?number('Repetições por série','reps',item.reps,1,1000):number('Segundos por série','seconds',item.seconds,.01,3600,.01)}${number('Séries','sets',item.sets,1,100)}${number('Descanso (s)','rest',item.rest,0,600)}${item.mode==='reps'?number('Segundos por repetição','cadence',sequenceCadence(e.id,d.cadences),.25,60,.01):''}</div>
 ${action('details','ⓘ Ver exercício',`data-id="${e.id}" aria-label="Ver exercício: ${htmlEscape(e.name)}"`,'secondary full')}${item.mode==='reps'?`<div class="sequence-pace-actions">${action('testPace','▶ Testar velocidade',`data-id="${e.id}"`)}${action('measure','◷ Medir / ajustar ritmo',`data-id="${e.id}"`)}</div><label class="sequence-verified"><input type="checkbox" data-confirm-pace="${e.id}" ${verified?'checked':''}> Velocidade confirmada</label>`:'<p class="small muted">Movimento por tempo: mantém a posição ou executa durante os segundos indicados.</p>'}`}${action('restAfter','◷ Inserir descanso a seguir',`data-item="${item.id}"`,'secondary full')}</div></details>`}).join('')}</section>`).join(''):'<div class="notice">Adiciona o primeiro exercício na lista abaixo.</div>'}</div></form>
 <p class="small muted">O descanso automático aplica-se após cada série e na troca de exercício. Um bloco Descanso substitui essa pausa na entrada do bloco e conta para a duração total.</p>
 <div class="sequence-review"><p class="small muted" id="sequence-confirmed-count">${paceIds.filter(id=>isSequencePaceVerified(d,id)).length} de ${paceIds.length} velocidades confirmadas</p>${action('testAll','▶ Testar velocidades antes de treinar',paceIds.length?'':'disabled','secondary full')}</div>
 <div class="footer-actions">${action('save',d.plans.some(plan=>plan.id===draft.id)?'Guardar alterações':'Guardar sequência')}${action('start','▶ Começar',draft.items.length?'':'disabled','primary')}</div>
 <details class="sequence-catalogue" open><summary>Adicionar exercícios e descansos</summary><label for="sequence-category">Categoria</label><select id="sequence-category">${['Todos',...sequenceCategories].map(c=>`<option ${category===c?'selected':''}>${c}</option>`).join('')}</select><label>Pesquisar exercício<input id="sequence-search" type="search" value="${htmlEscape(search)}" placeholder="Ex.: flexões ou burpees"></label><div id="sequence-library">${library()}</div></details>
 ${d.history.length?`<details class="sequence-saved"><summary>Treinos de sequência concluídos (${d.history.length})</summary>${d.history.slice().reverse().map(h=>`<div class="sequence-library-row"><span><strong>${htmlEscape(h.plan.name)}</strong><small>${new Date(h.date).toLocaleDateString('pt-PT')} · ${formatTime(h.duration)}</small></span><div class="sequence-library-actions">${action('record','Notas e calorias',`data-id="${htmlEscape(h.id)}"`)}${action('duplicateHistory','Duplicar',`data-id="${htmlEscape(h.id)}" aria-label="Duplicar treino concluído ${htmlEscape(h.plan.name)}"`)}</div></div>`).join('')}</details>`:''}`}
 function calibrationView(){const c=calibration,e=sequenceById[c.exerciseId];return `<section class="card sequence-calibration"><div class="eyebrow">SIMULAÇÃO DO RITMO</div><h2>${htmlEscape(e.name)}</h2><p class="sub">Indica o tempo de cada repetição ou mede o teu ritmo com uma simulação.</p><div class="sequence-manual-pace"><label for="calibration-seconds">Tempo por repetição (segundos)</label><input id="calibration-seconds" type="text" inputmode="decimal" placeholder="Ex.: 1,33 ou 1.33" value="${decimalText(sequenceCadence(e.id,data().cadences))}" ${c.running||c.waiting?'disabled':''}><p class="small muted">Aceita décimas e centésimas: 1,33 = 1 segundo e 33 centésimas.</p>${action('measureSet','Guardar tempo e voltar',c.running||c.waiting?'disabled':'','secondary full')}</div><h3>Ou medir com uma simulação</h3><p class="sub">Faz as repetições ao teu ritmo e toca em Terminei. A média fica guardada.</p>${exerciseDemonstration(e)}<label>Número de repetições a simular<input id="calibration-reps" type="number" min="1" max="100" step="1" value="${c.reps}" ${c.running||c.waiting?'disabled':''}></label><p class="small muted">Quantidade inteira, por exemplo 5 repetições. O tempo em segundos define-se no campo acima.</p><strong id="calibration-time">00:00</strong><p id="calibration-status" role="status">${c.waiting?'Prepara-te. Espera pelo aviso “Começa”.':c.running?'A medir. Faz as repetições e toca em Terminei.':'Pronto para medir.'}</p>${action(c.running?'measureEnd':'measureStart',c.running?`Terminei as ${c.reps} repetições`:'▶ Iniciar simulação',c.waiting?'disabled':'','primary full')}${action('measureCancel','Cancelar','','text-button')}</section>`}
 function activeView(){const s=runner.snapshot(),e=sequenceById[s.step.exerciseId];return `<section class="sequence-active"><div class="eyebrow">${paceTest?'TESTE DE VELOCIDADE':'SEQUÊNCIA'} · ${htmlEscape(runner.plan.name)}</div><h2 id="sequence-exercise">${htmlEscape(e.name)}</h2><p class="sub" id="sequence-phase"></p><section class="sequence-total-progress" aria-label="Progresso total do treino"><div class="sequence-progress-heading"><span>${paceTest?'PROGRESSO DO TESTE':'PROGRESSO TOTAL DO TREINO'}</span><strong id="sequence-progress-percent">0%</strong></div><div class="sequence-progress-track"><progress id="sequence-progress" max="100" value="0" aria-label="Progresso total do treino"></progress><div id="sequence-progress-markers" aria-hidden="true"></div></div><div class="sequence-progress-times"><span id="sequence-progress-elapsed"></span><span id="sequence-progress-remaining"></span></div></section><aside class="sequence-upcoming" aria-label="Preparar o próximo exercício" ${paceTest?'hidden':''}><span id="sequence-next-label">PRÓXIMO EXERCÍCIO</span><strong id="sequence-next"></strong><p id="sequence-next-detail"></p><small id="sequence-next-stage"></small></aside><div class="sequence-counter" id="sequence-reps">0</div><div class="sequence-counter-label" id="sequence-counter-label"></div><div class="sequence-clock" id="sequence-stage-clock"></div><div id="sequence-pace-controls" class="sequence-live-pace" aria-label="Ajustar velocidade do exercício"><div class="sequence-pace-buttons">${action('pace','− Mais lento','data-direction="slower" aria-label="Abranda o exercício"') }<strong id="sequence-pace-value"></strong>${action('pace','+ Mais rápido','data-direction="faster" aria-label="Acelera o exercício"')}</div><small>Ritmo guardado para este exercício</small></div><div class="stats"><div class="stat"><strong id="sequence-set"></strong><span>SÉRIE</span></div><div class="stat"><strong id="sequence-remaining"></strong><span>TEMPO RESTANTE</span></div><div class="stat"><strong id="sequence-duration"></strong><span>TOTAL PREVISTO</span></div></div><p class="small muted" id="sequence-voice-status" role="status"></p>${paceTest?'':action('skip','⏭ Saltar exercício','','secondary full sequence-skip')}<div class="footer-actions">${action('pause','Pausar','','primary full')}${action('stop',paceTest?'Voltar à sequência':'Terminar','','secondary')}</div><details class="sequence-technique"><summary>Ver como fazer</summary><div id="sequence-visual"></div></details><p class="small muted">A contagem guia o ritmo previsto; não deteta os teus movimentos.</p></section>`}
 function paceResultView(){const t=paceTest,e=sequenceById[t.exerciseId];return `<section class="card sequence-test-result"><div class="eyebrow">TESTE CONCLUÍDO</div><h2>${htmlEscape(e.name)}</h2><p class="sub">${t.adjusted?'Ajustaste o ritmo durante o teste. Ritmo atual:':'Experimentaste 5 repetições a'} <strong>${decimalText(t.cadence)} s por repetição</strong>. O ritmo está ajustado para ti?</p><p class="small muted">Este teste não conta como treino efetuado.</p>${action('testConfirm',t.queue.length?'✓ Confirmar e testar seguinte':'✓ Confirmar velocidade','','primary full')}${action('testRepeat','▶ Testar novamente','','secondary full')}${action('testAdjust','Ajustar velocidade','','secondary full')}${t.queue.length?action('testNext','Saltar para o exercício seguinte','','text-button'):''}${action('testBack','Voltar à sequência','','text-button')}</section>`}
 function render(){if(!root?.isConnected)return;reordering?.cancel();savedReordering?.cancel();const savedList=root.querySelector('details.saved-sequences');if(savedList)savedListOpen=savedList.open;root.querySelectorAll('details.sequence-item').forEach(item=>{if(item.open)expandedItems.add(item.dataset.item);else expandedItems.delete(item.dataset.item)});root.innerHTML=calibration?calibrationView():runner?activeView():paceTest?.completed?paceResultView():builder();if(runner){paint(true);root.scrollIntoView({block:'start'})}}
 function paintProgressMarkers(){
  const layer=root.querySelector('#sequence-progress-markers');
  if(layer)layer.innerHTML=runner.exerciseMarkers().map(marker=>`<span class="sequence-progress-marker" style="left:${marker.percent}%"></span>`).join('');
 }
 function paint(visual=false){if(!root?.isConnected||!runner)return;const s=runner.snapshot(),e=sequenceById[s.step.exerciseId],set=(id,text)=>{const el=root.querySelector('#'+id);if(el)el.textContent=text};
 set('sequence-exercise',e.name);set('sequence-phase',s.waiting?'Prepara-te · a contagem começa depois da voz':s.step.kind==='rest'?'Descanso':s.running?'Em movimento':'Em pausa');
 set('sequence-reps',s.step.kind==='rest'?Math.ceil(s.remaining):s.step.reps?s.rep:Math.floor(s.elapsed));set('sequence-counter-label',s.step.kind==='rest'?'SEGUNDOS DE DESCANSO':s.step.reps?`DE ${s.step.reps} REPETIÇÕES`:'SEGUNDOS DECORRIDOS');set('sequence-stage-clock',formatTime(s.remaining));set('sequence-set',`${s.step.round} / ${s.step.sets}`);set('sequence-remaining',formatTime(s.totalRemaining));set('sequence-duration',formatTime(s.total));
 const upcoming=sequenceUpcoming(runner.steps,s.index),next=upcoming.exercise,stage=upcoming.stage;
 set('sequence-next-label',next?'PRÓXIMO EXERCÍCIO':'RETA FINAL');
 set('sequence-next',next?sequenceById[next.exerciseId].name:'Último exercício');
 set('sequence-next-detail',next?`${next.sets} ${next.sets===1?'série':'séries'} · ${next.reps?next.reps+' repetições por série':formatSequenceDuration(next.duration)+' por série'}`:'Depois, treino concluído.');
 set('sequence-next-stage',stage?.kind==='rest'?`Antes: descanso de ${formatSequenceDuration(stage.duration)}${upcoming.series?' · depois, série '+upcoming.series.round+' de '+upcoming.series.sets:''}`:upcoming.series?`Ainda neste exercício: série ${upcoming.series.round} de ${upcoming.series.sets}`:'');set('sequence-voice-status',coach.status.error||(!coach.voice?'Voz guia · a usar a seleção automática de Português (Portugal) do dispositivo.':'Voz guia ativa · '+coach.status.voice));
 const counted=s.step.kind==='work'&&!!s.step.reps;
 root.querySelector('#sequence-pace-controls').hidden=!counted;
 set('sequence-pace-value',`${decimalText(s.step.cadence)} s / rep.`);
 root.querySelector('[data-seq=pace][data-direction=faster]').disabled=!counted||s.done||s.step.cadence<=.25;
 root.querySelector('[data-seq=pace][data-direction=slower]').disabled=!counted||s.done||s.step.cadence>=60;
 const skip=root.querySelector('[data-seq=skip]');if(skip)skip.textContent=s.step.kind==='rest'?'⏭ Saltar descanso':'⏭ Saltar exercício';
 const pause=root.querySelector('[data-seq=pause]');if(pause)pause.textContent=s.running?'Pausar':'Retomar';const elapsed=Math.max(0,s.total-s.totalRemaining),progress=s.total>0?Math.min(100,Math.max(0,elapsed/s.total*100)):0;
 root.querySelector('#sequence-progress').value=progress;
 set('sequence-progress-percent',`${Math.floor(progress)}%`);
 set('sequence-progress-elapsed',`${formatTime(Math.floor(elapsed))} de ${formatTime(s.total)}`);
 set('sequence-progress-remaining',`Faltam ${formatTime(s.totalRemaining)}`);
 if(visual)paintProgressMarkers();
 if(visual)root.querySelector('#sequence-visual').innerHTML=(isSequenceRest(s.step)?'':exerciseDemonstration(e))+`<p class="small muted">${htmlEscape(e.instructions[0])}</p>`;
 }
 function refreshSectionTotals(){
  root.querySelector('#sequence-total').textContent=estimate();
  for(const section of sequenceSections(data().draft,data().cadences)){
   const heading=root.querySelector(`[data-phase="${section.key}"]`);if(heading)heading.textContent=formatSequenceDuration(section.duration);
   for(const {item,duration}of section.items){const row=[...root.querySelectorAll('details.sequence-item')].find(el=>el.dataset.item===item.id);if(!row)continue;row.querySelector('.sequence-item-brief').textContent=`${item.sets}×${item.mode==='reps'?item.reps:decimalText(item.seconds)+' s'}`;row.querySelector('.sequence-row-duration').textContent=formatSequenceDuration(duration);const verified=item.mode==='reps'&&isSequencePaceVerified(data(),item.exerciseId);row.classList.toggle('pace-verified',verified);row.querySelector('.sequence-verified-mark').hidden=!verified}
  }
 }
 function checkpoint(){if(runner&&!runner.finished&&!paceTest)update(d=>d.session=runner.serialize())}
 function release(){wakeEpoch++;wake?.release().catch(()=>{});wake=null}
 async function wakeUp(){const epoch=wakeEpoch;try{if(navigator.wakeLock&&!document.hidden){const lock=await navigator.wakeLock.request('screen');if(epoch!==wakeEpoch||!(runner?.running||calibration?.running||calibration?.waiting))lock.release().catch(()=>{});else wake=lock}}catch{}}
 function safeSpeech(text,callback,{atStart=false}={}){const token=++generation;let finished=false;const done=()=>{if(!finished&&token===generation){finished=true;callback()}};if(!coach.speak(text,{after:done,onStart:atStart?done:null}))done()}
 function startCue(instruction,begin){safeSpeech(instruction,()=>safeSpeech('Começa.',begin,{atStart:true}))}
 function announce({immediate=false,fromRest=false,prefix=''}={}){runner.prepare();const s=runner.snapshot(),e=sequenceById[s.step.exerciseId];const begin=()=>{if(runner?.running){runner.begin();paint()}};
 const instruction=`${e.name}. Série ${spokenNumber(s.step.round)} de ${spokenNumber(s.step.sets)}. ${s.step.reps?spokenNumber(s.step.reps)+' repetições.':spokenNumber(Math.ceil(s.remaining))+' segundos.'}`;
 if(s.step.kind==='rest'){
  const next=runner.steps.slice(s.index+1).find(step=>step.kind==='work'),nextExercise=next&&sequenceById[next.exerciseId];
  begin();coach.speak(`${prefix}${nextExercise?`A seguir: ${nextExercise.name}. Série ${spokenNumber(next.round)} de ${spokenNumber(next.sets)}. `:''}Descansa ${spokenNumber(Math.ceil(s.remaining))} segundos.`);
 }else if(immediate){begin();coach.speak(`${prefix}${fromRest?'Começa.':instruction+' Começa.'}`)}
 else{paint();startCue(instruction,begin)}
 }

 function completed(){generation++;cancelAnimationFrame(raf);release();if(paceTest){runner=null;paceTest.completed=true;render();coach.speak('Teste concluído. Confirma se a velocidade está ajustada.',{priority:'notification'});return}const record={id:sequenceId(),date:new Date().toISOString(),duration:runner.snapshot().total,skippedItems:[...runner.skippedItems],plan:runner.plan};update(d=>{d.history.push(record);d.session=null});runner=null;render();coach.speak('Parabéns! Terminaste a tua sequência.',{priority:'notification'});onComplete(record)}
 function advance(prefix=''){if(!runner)return;const fromRest=runner.snapshot().step.kind==='rest';generation++;runner.advance();if(runner.finished){completed();return}lastRep=0;lastSecond=-1;paint(true);announce({immediate:true,fromRest,prefix});checkpoint()}
 function tick(){if(!runner)return;const s=runner.snapshot();paint();
 if(s.running&&!s.waiting){
  if(s.step.kind==='work'&&s.step.reps&&s.rep>lastRep){lastRep=s.rep;coach.beep('rep');if(s.done){if(s.index<runner.steps.length-1)advance(spokenNumber(s.rep)+'. ');else{runner.prepare();safeSpeech(spokenNumber(s.rep),()=>advance())}}else coach.speak(spokenNumber(s.rep),{priority:'count'})}
  else if(s.done){advance()}
  else if(!s.step.reps||s.step.kind==='rest'){const second=Math.ceil(s.remaining);if(second!==lastSecond){lastSecond=second;if(second<=5&&second>0){coach.beep('tick');coach.speak(spokenNumber(second),{priority:'count'})}}}
  if(performance.now()-lastCheckpoint>2000){lastCheckpoint=performance.now();checkpoint()}
 }
 if(runner)raf=requestAnimationFrame(tick);
 }
 function pause(){reordering?.cancel();savedReordering?.cancel();generation++;if(paceTest?.completed)coach.stop();if(calibration){cancelAnimationFrame(raf);calibration=null;coach.stop();render()}if(runner){runner.pause();coach.stop();cancelAnimationFrame(raf);checkpoint();paint()}release()}
 async function resume(){const token=++generation,activation=coach.unlock();if(token!==generation||!root?.isConnected)return;lastRep=runner.snapshot().rep;runner.prepare();wakeUp();announce();cancelAnimationFrame(raf);raf=requestAnimationFrame(tick);await activation}
 function calibrateTick(){if(!calibration?.running)return;const el=root?.querySelector('#calibration-time');if(el)el.textContent=((performance.now()-calibration.start)/1000).toLocaleString('pt-PT',{minimumFractionDigits:2,maximumFractionDigits:2})+' s';raf=requestAnimationFrame(calibrateTick)}
 function readDefaults(){const sets=root.querySelector('#sequence-default-sets'),reps=root.querySelector('#sequence-default-reps');if(!sets.reportValidity()||!reps.reportValidity())throw Error('Verifica os valores gerais.');return {sets:Number(sets.value),reps:Number(reps.value)}}
 async function startPaceTest(exerciseId,queue=[]){
  generation++;coach.stop();const cadence=sequenceCadence(exerciseId,data().cadences),plan=sequencePaceTest(exerciseId);
  paceTest={exerciseId,cadence,queue,completed:false};runner=new SequenceRunner(plan,{[exerciseId]:cadence});lastRep=0;render();await resume();
 }
 async function nextPaceTest(){const [next,...rest]=paceTest.queue;if(next)await startPaceTest(next,rest);else{paceTest=null;runner=null;generation++;coach.stop();render()}}
 function validateBuilder(){
  const form=root.querySelector('#sequence-builder'),invalid=[...form.querySelectorAll('input,select')].find(input=>!input.validity.valid);
  if(invalid){const row=invalid.closest('details.sequence-item');if(row){row.open=true;expandedItems.add(row.dataset.item)}invalid.reportValidity();return false}return true;
 }
 async function click(event){const button=event.target.closest('[data-seq]');if(!button)return;const a=button.dataset.seq,id=button.dataset.id,itemId=button.dataset.item;try{
 if(['save','start','testPace','testAll','add','restAfter'].includes(a)&&!validateBuilder())return;
 if(a==='details'){showExercise(id)}
 else if(a==='record'){showRecord(data().history.findIndex(record=>record.id===id))}
 else if(a==='applyDefaults'){const defaults=readDefaults();update(d=>d.draft=applySequenceDefaults(d.draft,defaults));render();toast('Valores gerais aplicados. Podes ajustar cada exercício.')}
 else if(a==='add'){update(d=>{if(d.draft.items.length>=100)throw Error('Máximo de 100 exercícios.');d.draft.defaults=readDefaults();d.draft.items.push(sequenceItem(id,d.draft.defaults));d.draft=orderSequencePhases(d.draft,d.cadences)});render()}
 else if(a==='restAfter'){update(d=>{if(d.draft.items.length>=100)throw Error('Máximo de 100 exercícios.');const index=d.draft.items.findIndex(item=>item.id===itemId),rest=sequenceItem(sequenceRestExercise.id);rest.phase=sequencePhase(d.draft.items[index]);d.draft.items.splice(index+1,0,rest);expandedItems.clear();expandedItems.add(rest.id)});root.querySelectorAll('details.sequence-item[open]').forEach(row=>row.open=false);render()}
 else if(['up','down','remove'].includes(a)){update(d=>{const i=d.draft.items.findIndex(item=>item.id===itemId);if(a==='remove')d.draft.items.splice(i,1);else{const to=i+(a==='up'?-1:1);if(to>=0&&to<d.draft.items.length&&sequencePhase(d.draft.items[to])===sequencePhase(d.draft.items[i]))[d.draft.items[i],d.draft.items[to]]=[d.draft.items[to],d.draft.items[i]]}});render()}
 else if(a==='save'){const durable=await update(saveSequencePlan);render();if(durable)toast('Sequência guardada.')}
 else if(a==='startSaved'){
 const source=data().plans.find(plan=>plan.id===id);if(!source)throw Error('Sequência não encontrada.');
 const plan=orderSequencePhases(source,data().cadences);validateSequence(plan);
 paceTest=null;runner=new SequenceRunner(plan,data().cadences);lastRep=0;render();await resume();checkpoint();
 }
 else if(a==='load'){
 await update(d=>{const source=d.plans.find(plan=>plan.id===id);if(!source)throw Error('Sequência não encontrada.');d.draft=orderSequencePhases(source,d.cadences)});render();
 const name=root.querySelector('#sequence-name');name.scrollIntoView({block:'center',behavior:'smooth'});name.focus({preventScroll:true});name.select();
 }
 else if(a==='savedUp'||a==='savedDown'){
 const plans=orderedSequencePlans(data().plans),index=plans.findIndex(plan=>plan.id===id),target=plans[index+(a==='savedUp'?-1:1)];
 if(target){const saved=update(d=>d.plans=moveSavedSequence(d.plans,id,target.id,a==='savedDown'));render();if(await saved)toast('Ordem dos treinos guardada.')}
 }
 else if(a==='duplicate'||a==='duplicateHistory'){
  const source=a==='duplicate'?data().plans.find(plan=>plan.id===id):data().history.find(record=>record.id===id)?.plan;
  if(!source)throw Error('Sequência não encontrada.');
  const copy=orderSequencePhases(duplicateSequence(source),data().cadences);
  const saved=update(d=>{
   d.draft=structuredClone(copy);
   saveSequencePlan(d);
  });
  render();
  root.querySelector('#sequence-name').focus();
  if(await saved)toast('Cópia guardada. Já podes editá-la.');
 }
 else if(a==='new'){const defaults=readDefaults();update(d=>d.draft=newSequence(defaults));render();root.querySelector('#sequence-name').focus()}
 else if(a==='discardSession'){update(d=>d.session=null);render()}
 else if(a==='skip'){
 if(!runner||paceTest)return;const running=runner.running;generation++;coach.stop();cancelAnimationFrame(raf);const activation=coach.unlock();runner.skip();
 if(runner.finished){completed();return}
 lastRep=0;lastSecond=-1;render();
 if(running){wakeUp();announce({immediate:true});raf=requestAnimationFrame(tick)}
 checkpoint();toast('Avançaste para '+sequenceById[runner.snapshot().step.exerciseId].name+'.');await activation;
 }
 else if(a==='pace'){
 const s=runner?.snapshot();if(!s||s.step.kind!=='work'||!s.step.reps||s.done)return;
 const cadence=Math.round(Math.min(60,Math.max(.25,s.step.cadence+(button.dataset.direction==='faster'?-.1:.1)))*100)/100;
 runner.retime(cadence);update(d=>setSequenceCadence(d,s.step.exerciseId,cadence));
 if(paceTest){paceTest.cadence=cadence;paceTest.adjusted=true}
 lastRep=runner.snapshot().rep;checkpoint();paintProgressMarkers();paint();toast(`${decimalText(cadence)} s por repetição · ritmo guardado`);
 }
 else if(a==='testPace'){await startPaceTest(id)}
 else if(a==='testAll'){const [first,...rest]=[...new Set(data().draft.items.filter(i=>i.mode==='reps').map(i=>i.exerciseId))];if(first)await startPaceTest(first,rest)}
 else if(a==='testRepeat'){await startPaceTest(paceTest.exerciseId,paceTest.queue)}
 else if(a==='testConfirm'){const t=paceTest;if(Math.abs(t.cadence-sequenceCadence(t.exerciseId,data().cadences))>1e-8)throw Error('O ritmo mudou. Testa novamente antes de confirmar.');update(d=>confirmSequencePace(d,t.exerciseId,true));await nextPaceTest()}
 else if(a==='testNext'){await nextPaceTest()}
 else if(a==='testBack'){generation++;coach.stop();paceTest=null;runner=null;render()}
 else if(a==='testAdjust'){const id=paceTest.exerciseId;generation++;coach.stop();paceTest=null;calibration={exerciseId:id,reps:5,running:false,waiting:false};render()}
 else if(a==='start'){
  const fields=[...root.querySelector('#sequence-builder').querySelectorAll('[data-field="sets"],[data-field="reps"]')];
  update(d=>{
   for(const field of fields){const item=d.draft.items.find(item=>item.id===field.closest('[data-item]').dataset.item);if(item)item[field.dataset.field]=Number(field.value)}
   validateSequence(d.draft);
   const saved=d.plans.findIndex(plan=>plan.id===d.draft.id);if(saved>=0)saveSequencePlan(d);
  });
  paceTest=null;runner=new SequenceRunner(data().draft,data().cadences);lastRep=0;render();await resume();checkpoint()}
 else if(a==='recover'){paceTest=null;runner=SequenceRunner.restore(data().session);lastRep=runner.snapshot().rep;render();toast('Sequência recuperada em pausa.')}
 else if(a==='pause'){if(runner.running)pause();else await resume()}
 else if(a==='stop'){const testing=!!paceTest;pause();runner=null;if(paceTest)paceTest=null;else update(d=>d.session=null);render();toast(testing?'Teste terminado. O treino mantém-se disponível.':'Sequência terminada. O plano mantém-se disponível.')}
 else if(a==='measure'){calibration={exerciseId:id,reps:5,running:false,waiting:false};render()}
 else if(a==='measureSet'){const value=parseSequenceSeconds(root.querySelector('#calibration-seconds').value);update(d=>setSequenceCadence(d,calibration.exerciseId,value));calibration=null;render();toast(`Tempo guardado: ${decimalText(value)} s por repetição.`)}
 else if(a==='measureCancel'){pause();render()}
 else if(a==='measureStart'){const reps=Number(root.querySelector('#calibration-reps').value);if(!Number.isInteger(reps)||reps<1||reps>100)throw Error('Escolhe entre 1 e 100 repetições.');const sample=calibration;calibration.reps=reps;calibration.waiting=true;render();const activation=coach.unlock();if(calibration!==sample||!root?.isConnected)return;wakeUp();startCue(`${sequenceById[calibration.exerciseId].name}. Faz ${spokenNumber(reps)} repetições ao teu ritmo.`,()=>{if(!calibration)return;calibration.waiting=false;calibration.running=true;calibration.start=performance.now();render();calibrateTick()});await activation}
 else if(a==='measureEnd'){const c=calibration,value=measuredCadence((performance.now()-c.start)/1000,c.reps);generation++;coach.stop();cancelAnimationFrame(raf);update(d=>setSequenceCadence(d,c.exerciseId,value));calibration=null;release();render();toast(`Ritmo guardado: ${value.toLocaleString('pt-PT')} s por repetição.`)}
 }catch(error){toast(error.message)}}
 function change(event){const el=event.target;try{
 if(el.id==='sequence-default-sets'||el.id==='sequence-default-reps'){if(!el.checkValidity()){if(event.type==='change')el.reportValidity();return}const defaults=readDefaults();update(d=>d.draft.defaults=defaults);return}
 if(el.dataset.confirmPace){update(d=>confirmSequencePace(d,el.dataset.confirmPace,el.checked));render();return}
 if(el.id==='sequence-category'){category=el.value;root.querySelector('#sequence-library').innerHTML=library();return}
 if(el.id==='sequence-name'){update(d=>d.draft.name=el.value.trim().slice(0,80)||'A minha sequência');return}
 if(!el.dataset.field)return;
 const itemId=el.closest('[data-item]').dataset.item,field=el.dataset.field;let value;
 if(el.dataset.decimal){
  try{value=parseSequenceSeconds(el.value,{min:Number(el.dataset.min),max:Number(el.dataset.max)});el.setCustomValidity('')}
  catch(error){el.setCustomValidity(error.message);if(event.type==='change')el.reportValidity();return}
 }else{if(!el.checkValidity()){if(event.type==='change')el.reportValidity();return}value=field==='mode'?el.value:Number(el.value)}
 update(d=>{const item=d.draft.items.find(i=>i.id===itemId);if(field==='cadence')setSequenceCadence(d,item.exerciseId,value);else item[field]=value;validateSequence(d.draft);
  if(field==='sets'||field==='reps'){
   const savedItem=d.plans.find(plan=>plan.id===d.draft.id)?.items.find(entry=>entry.id===itemId);
   if(savedItem&&savedItem.mode===item.mode)savedItem[field]=value;
  }
 });
 if(field==='mode')render();else{
  refreshSectionTotals();const ids=[...new Set(data().draft.items.filter(i=>i.mode==='reps').map(i=>i.exerciseId))];root.querySelector('#sequence-confirmed-count').textContent=`${ids.filter(id=>isSequencePaceVerified(data(),id)).length} de ${ids.length} velocidades confirmadas`;
  if(el.dataset.decimal&&event.type==='change')el.value=decimalText(value);
  if(field==='cadence')root.querySelectorAll('details.sequence-item').forEach(row=>{const item=data().draft.items.find(i=>i.id===row.dataset.item);if(item?.exerciseId===data().draft.items.find(i=>i.id===itemId)?.exerciseId){const input=row.querySelector('[data-field=cadence]');if(input&&input!==el){input.value=decimalText(value);input.setCustomValidity('')}row.classList.toggle('pace-verified',isSequencePaceVerified(data(),item.exerciseId));const check=row.querySelector('[data-confirm-pace]');if(check)check.checked=isSequencePaceVerified(data(),item.exerciseId)}});
 }
 }catch(error){toast(error.message);render()}}
 document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});window.addEventListener('pagehide',pause);
 return {mount(element){reordering?.destroy();savedReordering?.destroy();root=element;savedReordering=installSequenceReordering(root,async(id,target,after)=>{try{const saved=update(d=>d.plans=moveSavedSequence(d.plans,id,target,after));render();if(await saved)toast('Ordem dos treinos guardada.')}catch(error){toast(error.message)}},{handles:'[data-saved-drag]',rows:'.saved-sequence-row',group:'.saved-sequences-list',key:'savedId'});reordering=installSequenceReordering(root,(itemId,targetId,after)=>{try{update(d=>d.draft=moveSequenceItem(d.draft,itemId,targetId,after));render();toast('Ordem dos exercícios guardada.')}catch(error){toast(error.message)}});if(!store.state.fittempoSequences)update(()=>{});const ordered=orderSequencePhases(data().draft,data().cadences);if(JSON.stringify(ordered.items)!==JSON.stringify(data().draft.items))update(d=>d.draft=ordered);root.addEventListener('toggle',event=>{
 const opened=event.target;
 if(opened.matches('details.saved-sequences')){savedListOpen=opened.open;return}
 if(!opened.matches('details.sequence-item')||!opened.open)return;
 expandedItems.clear();expandedItems.add(opened.dataset.item);
 root.querySelectorAll('details.sequence-item[open]').forEach(item=>{if(item!==opened)item.open=false});
 },true);root.addEventListener('click',click);root.addEventListener('change',change);root.addEventListener('input',event=>{if(event.target.id==='sequence-name'||event.target.id==='sequence-default-sets'||event.target.id==='sequence-default-reps')change(event);if(event.target.dataset.field&&event.target.dataset.field!=='mode')change(event);if(event.target.id==='sequence-search'){search=event.target.value;root.querySelector('#sequence-library').innerHTML=library()}});render()},suspend:pause};
}
