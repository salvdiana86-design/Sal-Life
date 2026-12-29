import * as store from '../store.js';
import * as ui from '../ui.js';
import * as U from '../util.js';
import { openOpp, atlasImport } from './opportunita.js';

const { esc } = U;
function chatLink(){
  const url=localStorage.getItem('regia-atlas-chat')||'';
  return /^https:\/\/chatgpt\.com\/c\/[a-zA-Z0-9-]+$/.test(url)?url:'https://chatgpt.com/';
}
function configure(ctx){
  ui.modal({title:'Collega la tua chat',body:ui.fText('url','Link della conversazione ATLAS',localStorage.getItem('regia-atlas-chat')||'',{full:true,ph:'https://chatgpt.com/c/…'})+'<p>Il link resta in questo browser. Se lo lasci vuoto si apre ChatGPT.</p>',onOk:f=>{
    const url=ui.readForm(f).url;
    if(url&&!/^https:\/\/chatgpt\.com\/c\/[a-zA-Z0-9-]+$/.test(url))throw Error('Usa il link diretto della conversazione su chatgpt.com.');
    localStorage.setItem('regia-atlas-chat',url);ctx.rerender();
  }});
}
const states = { draft:'Da affidare', sent:'In attesa', review:'Da verificare', done:'Approvati' };
let filter = 'active';
const label = id => U.AREAS[id]?.name || id || 'Generale';
const tasks = {
  preventivo:'Confronta quantità e prezzi, evidenzia omissioni e indica le voci da chiarire.',
  bando:'Verifica ammissibilità, scadenza, budget, partner e documenti sulla fonte ufficiale.',
  contratto:'Confronta le versioni e cita pagine, importi e punti che richiedono verifica.',
  cliente:'Individua il referente e prepara una bozza di contatto motivata.',
};
export function brief(job) {
  const hint = Object.entries(tasks).find(([key])=>U.norm(job.request).includes(key))?.[1];
  return ['ATLAS · '+label(job.area),job.project && 'Progetto · '+store.get('projects',job.project)?.name,
    job.opp && 'Opportunità · '+store.get('opps',job.opp)?.name, job.request,hint,
    'Indica fonti, dati mancanti e prossima azione. Non inviare comunicazioni né assumere impegni.'].filter(x=>x&&!x.endsWith('· undefined')).join('\n');
}
function create(area,request='',opp=null) {
  const projects=ui.projectOptions('').filter(([id])=>!id||area==='all'||store.get('projects',id)?.area===area);
  ui.modal({title:'Prepara incarico',ok:'Salva bozza',body:'<div class="fgrid">'+
    ui.fTextarea('request','Cosa vuoi affidare ad ATLAS?',request,{rows:4,ph:'Confronta il preventivo con il computo e segnala le differenze…'})+
    ui.fSelect('area','Area',area==='all'?'':area,[['','Scegli area'],...U.AREA_IDS.map(id=>[id,label(id)])],{req:true})+
    (opp?'':ui.fSelect('project','Progetto', '',projects))+'</div>',onOk:f=>{
      const v=ui.readForm(f);
      if(!v.request||!U.AREA_IDS.includes(v.area)) throw Error('Indica la richiesta e l’area.');
      const linked=opp||store.get('projects',v.project);
      if(linked?.area&&linked.area!==v.area) throw Error('Scegli l’area del progetto o dell’opportunità.');
      filter='active';
      store.put('atlas',{request:v.request,area:v.area,project:v.project||'',opp:opp?.id||'',status:'draft',history:[]});
      ui.toast('Bozza salvata. Aprila per copiare la richiesta.');
    }});
}
export function change(job,status,result=''){
  const current=store.get('atlas',job.id);
  if(!current||current.u!==job.u)throw Error('Incarico aggiornato. Riapri la scheda.');
  if(!({draft:['sent','review'],sent:['review','draft'],review:['done','draft'],done:['review']}[job.status]||[]).includes(status))throw Error('Passaggio non valido');
  const value=result.trim();
  if(status==='review'&&job.status!=='done'&&!value)throw Error('Inserisci il risultato.');
  return store.patch('atlas',job.id,{status,result:value||job.result||'',history:[...(job.history||[]),{status,at:Date.now(),...(value?{result:value}:{})}]});
}
function detail(j) {
  const edit=['draft','sent'].includes(j.status);
  const primary={draft:'Segna come affidato',sent:'Salva per verifica',review:'Approva risultato',done:'Riapri verifica'};
  const back=j.status==='review'||j.status==='sent';
  const previous=j.history.filter(h=>h.result).slice(0,-1);
  ui.modal({title:states[j.status]+' · '+label(j.area),ok:primary[j.status],cancel:'Chiudi',
    body:'<div class="fgrid">'+ui.fTextarea('prompt','Richiesta da copiare',brief(j),{rows:5})+
      '<div class="full" style="display:flex;flex-wrap:wrap;gap:8px"><button type="button" class="btn" data-copy>Copia richiesta</button><a class="btn" href="'+chatLink()+'" target="_blank" rel="noopener noreferrer">Apri chat ATLAS</a></div>'+
      (j.status==='draft'?'<p class="full">Incolla la richiesta in chat, allega i file necessari e inviala prima di segnare l’incarico come affidato.</p>':'')+
      (j.result?'<div class="full" style="white-space:pre-wrap;overflow-wrap:anywhere"><b>'+(edit?'Ultimo risultato':'Risultato')+'</b>\n'+esc(j.result)+'</div>':'')+
      (previous.length?'<details class="full"><summary>Versioni precedenti</summary>'+previous.map(h=>'<p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(h.result)+'</p>').join('')+'</details>':'')+
      (edit?ui.fTextarea('result','Incolla il risultato della chat','',{rows:4}):'')+
      (back?'<button class="btn" type="submit" data-back>Riporta in bozza</button>':'')+
      (j.status==='draft'?'<button type="submit" class="btn" data-ready>Salva risultato per verifica</button>':'')+
      (edit?'<button class="btn" type="button" data-remove>Elimina incarico</button>':'')+'</div>',
    onOpen:f=>{
      f.addEventListener('submit',e=>{f.atlasAction=e.submitter},true);
      const field=f.elements.namedItem('prompt');field.readOnly=true;
      f.querySelector('[data-copy]').onclick=async()=>{try{await navigator.clipboard.writeText(field.value);ui.toast('Richiesta copiata')}catch{field.focus();field.select();ui.toast('Testo selezionato. Usa Copia.')}};
      const del=f.querySelector('[data-remove]');
      if(del)del.onclick=()=>{if(store.get('atlas',j.id)?.u!==j.u)return ui.toast('Scheda aggiornata. Riaprila.');if(confirm('Eliminare l’incarico e i risultati associati?')){store.remove('atlas',j.id);f.querySelector('[data-x]').click()}};
    },
    onOk:f=>{
      const action=f.atlasAction;
      const result=ui.readForm(f).result||'';
      const next=action?.hasAttribute('data-back')?'draft':action?.hasAttribute('data-ready')?'review':({draft:'sent',sent:'review',review:'done',done:'review'})[j.status];
      if(result&&next!=='review')throw Error('Salva il risultato per verifica oppure svuota il campo.');
      const old=filter;
      filter=next;
      try{change(j,next,result)}catch(e){filter=old;throw e}
    }});
}
export function render(root,ctx){
  const area=ctx.area, matches=o=>area==='all'||o.area===area;
  const jobs=store.list('atlas').filter(matches).sort((a,b)=>b.u-a.u);
  const opps=store.list('opps').filter(o=>matches(o)&&U.OPP_OPEN.includes(o.stage)).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'));
  const visible=s=>jobs.filter(j=>s==='active'?j.status!=='done':j.status===s);
  const rows=visible(filter);
  root.innerHTML=`<style>
  .atlasdesk{display:grid;grid-template-columns:minmax(0,1.8fr) minmax(260px,1fr);gap:18px;align-items:start}
  .atlasdesk .card{padding:20px;min-width:0}.atlasdesk h2{font-size:18px;margin:0 0 14px}
  .atlasdesk p{color:var(--ink2);line-height:1.55;font-size:14px}
  .atlasdesk .bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  .atlasdesk .entry{display:block;width:100%;text-align:left;color:var(--ink);background:none;border:0;border-top:1px solid var(--line);padding:16px 0;cursor:pointer;overflow-wrap:anywhere;font:inherit}
  .atlasdesk .entry:hover{background:var(--fill)}.atlasdesk small{display:block;color:var(--ink2);font-size:13px;margin:0 0 6px}
  .atlasdesk .entry b{font-size:16px;line-height:1.5}.atlasdesk .compose{grid-column:1/-1}
  @media(max-width:850px){.atlasdesk{grid-template-columns:minmax(0,1fr)}}
  </style><div class="atlasdesk">
  <div class="card compose"><h2>Nuovo incarico</h2>
  <div class="bar"><button class="btn primary" data-new>Scrivi una richiesta</button><a class="btn" href="${chatLink()}" target="_blank" rel="noopener noreferrer">Apri chat ATLAS</a><button class="btn" data-config>Imposta link chat</button></div>
  <p>Regia prepara la richiesta e conserva i risultati. Invio e risposta passano dalla chat, con copia e incolla.</p>
  <div class="bar">${[['Preventivo','Controlla il preventivo rispetto al computo.'],['Bando','Valuta questo bando e indicami se conviene partecipare.'],['Contratto','Controlla il contratto e le differenze rispetto all’offerta.']].map(([l,q])=>`<button class="chip" data-template="${esc(q)}">${l}</button>`).join('')}</div></div>
  <div class="card"><h2>Incarichi</h2><div class="bar" style="margin-bottom:14px">${Object.entries({active:'Aperti',...states}).map(([id,name])=>`<button class="chip ${filter===id?'on':''}" aria-pressed="${filter===id}" data-filter="${id}">${name} · ${visible(id).length}</button>`).join('')}</div>
  ${rows.map((j,i)=>`<button class="entry" data-job="${i}"><small>${esc([label(j.area),states[j.status],store.get('projects',j.project)?.name,store.get('opps',j.opp)?.name].filter(Boolean).join(' · '))}</small><b>${esc(j.request)}</b></button>`).join('')||'<p>Nessun incarico in questa vista.</p>'}</div>
  <div class="card"><h2>Opportunità aperte · ${opps.length}</h2><div class="bar"><button class="btn sm" data-import>Importa JSON</button><a class="btn sm" href="#opportunita">Tutte le opportunità</a></div><p>Dal registro di Regia, in ordine di scadenza.</p>
  ${opps.slice(0,6).map((o,i)=>`<button class="entry" data-opp="${i}"><small>${esc(label(o.area))} · ${o.due?esc(U.fmtDate(o.due)):'Senza scadenza'}</small><b>${esc(o.name)}</b></button><button class="btn sm" style="margin-bottom:14px" data-eval="${i}">Prepara valutazione</button>`).join('')||'<p>Nessuna opportunità aperta.</p>'}</div></div>`;
  root.querySelector('[data-config]').onclick=()=>configure(ctx);
  root.querySelector('[data-new]').onclick=()=>create(area);
  root.querySelector('[data-import]').onclick=atlasImport;
  const bind=(key,fn)=>root.querySelectorAll('[data-'+key+']').forEach(el=>el.onclick=()=>fn(el.dataset[key]));
  bind('template',q=>create(area,q));
  bind('filter',id=>{filter=id;ctx.rerender()});
  bind('job',i=>detail(rows[i]));
  bind('opp',i=>openOpp(opps[i].id));
  bind('eval',i=>{const o=opps[i];create(o.area||area,['Valuta requisiti, convenienza e prossima azione per '+o.name,o.ente,o.due,o.nextAction,o.links?.[0]?.url].filter(Boolean).join('\n'),o)});
}
