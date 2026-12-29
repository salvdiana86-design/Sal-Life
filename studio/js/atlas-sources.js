import * as G from './gcal.js';
import * as U from './util.js';
import * as ui from './ui.js';

const scope='https://www.googleapis.com/auth/gmail.readonly';
const base='https://gmail.googleapis.com/gmail/v1/users/me/';
const err=message=>new Error(message);

async function authorize(){
  if(!G.configured()) throw err('Configura l’ID client Google in Impostazioni · Google Calendar.');
  await G.loadGis();
  return new Promise((resolve,reject)=>{
    const auth=window.google.accounts.oauth2;
    const client=auth.initTokenClient({
      client_id:G.cfg().clientId,scope,include_granted_scopes:false,
      callback:r=>{
        if(!r.access_token||!auth.hasGrantedAllScopes(r,scope)) reject(err('Accesso Gmail in lettura non concesso.'));
        else resolve(r.access_token);
      },
      error_callback:()=>reject(err('Finestra Google chiusa o bloccata. Riprova.'))
    });
    client.requestAccessToken({prompt:'select_account'});
  });
}
async function gmail(token,path){
  const res=await fetch(base+path,{headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(18000)});
  if(!res.ok) throw err(res.status===401?'Accesso scaduto. Riapri Gmail.':res.status===403?'Verifica Gmail API e il consenso di lettura nel progetto Google.':'Gmail non disponibile ('+res.status+').');
  return res.json();
}
export function plain(part){
  if(!part||part.filename||part.body?.attachmentId||part.mimeType==='message/rfc822')return '';
  if(part.mimeType==='text/plain'&&part.body?.data){
    const raw=atob(part.body.data.replace(/-/g,'+').replace(/_/g,'/'));
    return new TextDecoder().decode(Uint8Array.from(raw,c=>c.charCodeAt(0))).trim();
  }
  for(const item of part.parts||[]){const result=plain(item);if(result)return result}
  return '';
}
function header(m,name){
  return m.payload?.headers?.find(h=>h.name.toLowerCase()===name)?.value||'';
}
function picker(title){
  const {el,close}=ui.modal({title,noFooter:true,body:'<button type="button" class="btn sm" data-x>Chiudi</button><div data-picker style="margin-top:14px"></div>'});
  const box=el.querySelector('[data-picker]');
  function row(title,subtitle,select){
    const b=document.createElement('button');b.type='button';
    b.style.cssText='display:block;width:100%;text-align:left;padding:14px 0;background:none;color:inherit;border:0;border-bottom:1px solid var(--line);font:inherit;cursor:pointer;overflow-wrap:anywhere';
    const note=document.createElement('small');note.style.display='block';note.textContent=subtitle;
    b.append(title,note);
    b.onclick=async()=>{
      if(box.dataset.busy)return;
      box.dataset.busy='1';b.disabled=true;
      try{const task=await select();if(el.isConnected){close();task()}}
      catch(e){ui.toast(e.message)}finally{delete box.dataset.busy;b.disabled=false}
    };
    box.append(b);
  }
  return {el,box,row};
}
export async function chooseMail(start){
  const token=await authorize();
  const account=await gmail(token,'profile?fields=emailAddress');
  const {el,box,row}=picker('Gmail · '+account.emailAddress);
  const input=document.createElement('input'); input.className='ctl';input.type='search';input.placeholder='Cerca per oggetto, mittente o parola';input.setAttribute('aria-label','Cerca in Gmail');
  const search=document.createElement('button');search.className='btn';search.type='button';search.textContent='Cerca';
  box.before(input,search);
  async function load(){
    if(search.disabled||box.dataset.busy)return;
    search.disabled=true;
    box.textContent='Cerco in Gmail…';
    try{
      const data=await gmail(token,'messages?maxResults=8&q='+encodeURIComponent(input.value.trim()||'in:inbox'));
      const list=await Promise.all((data.messages||[]).map(m=>gmail(token,'messages/'+encodeURIComponent(m.id)+'?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date')));
      if(!el.isConnected)return;
      box.textContent=list.length?'Seleziona un messaggio per preparare una bozza. Sono mostrati fino a 8 risultati.':'Nessun messaggio trovato.';
      for(const m of list){
        const subject=header(m,'Subject')||'(senza oggetto)', from=header(m,'From'),date=header(m,'Date');
        row(subject,from+' · '+date,async()=>{
          const message=await gmail(token,'messages/'+encodeURIComponent(m.id)+'?format=full&fields=payload,snippet');
          const body=plain(message.payload);
          const excerpt=body?body.slice(0,6000)+(body.length>6000?'\n[Testo troncato]':''):'[Solo anteprima disponibile] '+(message.snippet||'');
          return ()=>start(['Riassumi la richiesta, individua le scadenze esplicite e prepara una risposta senza inviarla.','Email ricevuta · '+date,from,subject,excerpt].join('\n'));
        });
      }
    }catch(e){box.textContent=e.message}finally{search.disabled=false}
  }
  search.onclick=load;el.onsubmit=e=>{e.preventDefault();load()};await load();
}
export async function chooseEvent(start){
  if(!G.connected())throw err('Collega Google Calendar in Impostazioni, poi riapri la scrivania.');
  const from=U.today(),to=U.addDays(from,13);
  await G.ensureRange(from,to);
  const events=G.eventsFor(from,to).sort((a,b)=>a.date.localeCompare(b.date));
  const {row,box}=picker('Calendar · prossimi 14 giorni');
  box.textContent=events.length?'Scegli un appuntamento.':'Nessun evento caricato. Controlla i calendari selezionati e la connessione.';
  for(const e of events){
    const when=[e.date,e.time||'Intera giornata',e.endTime,e.cal].filter(Boolean).join(' · ');
    row(e.title,when,()=>()=>start('Prepara ordine del giorno, domande e decisioni da prendere per questo incontro.\n'+e.title+'\n'+when));
  }
}
