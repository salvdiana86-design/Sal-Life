// Impostazioni: account e sincronizzazione, Netto Pro, Google Calendar, Notion, obiettivi, dati.
import * as store from '../store.js';
import * as U from '../util.js';
import * as ui from '../ui.js';
import * as S from '../sync.js';
import * as G from '../gcal.js';
import * as DR from '../gdrive.js';
import * as GA from '../gauth.js';
import * as IO from '../io.js';
import * as D from '../demo.js';
import * as F from '../forms.js';
import * as calc from '../calc.js';
import * as A from '../atlas.js';
import * as INC from './incarichi.js';
import * as PR from './proposte.js';

const { esc, AREAS, AREA_IDS } = U;
let codeStep = false;
let authMode = 'login'; // 'login' oppure 'signup'
let sentTo = ''; // email a cui è partita la conferma

// Accesso Google permanente (funzione Supabase «google-auth»)
function permHtml(g) {
  const on = GA.enabled();
  const inf = GA.info();
  const signed = S.signedIn();
  const since = inf?.since ? `attivo dal ${U.fmtDate(inf.since.slice(0, 10))}` : 'attivo';
  const ended = !on && inf?.endedAt ? `<p class="small late-t" style="margin:6px 0 0">Si è interrotto il ${U.fmtDate(inf.endedAt.slice(0, 10))}${inf.why === 'revoked' ? ': l’accesso è stato revocato su Google' : ''}. Riattivalo con un tocco.</p>` : '';
  return `<div class="permbox ${on ? 'on' : ''}">
    <div class="pb-h"><span class="pb-i">${ui.icon(on ? 'ok' : 'key')}</span><div class="pb-t"><b>Accesso permanente a Google</b><small>${on ? `${since} · Calendar, Drive e registro di ATLAS si ricollegano da soli` : 'Ti colleghi una volta sola, poi Regia non ti chiede più «Collega Google»'}</small></div>
    ${
      on
        ? `<button class="btn sm" data-act="gacheck">${ui.icon('refresh')}Verifica</button><button class="btn sm ghost" data-act="gaunlink">Disattiva</button>`
        : `<button class="btn sm primary" data-act="galink" ${g.clientId && signed ? '' : 'disabled'}>Attiva</button>`
    }</div>
    ${!signed && !on ? `<p class="small faint" style="margin:6px 0 0">Serve l’accesso con il tuo account (sezione Sincronizzazione): il permesso si lega a quello.</p>` : ''}${ended}${on && GA.error() ? `<p class="small late-t" style="margin:6px 0 0">${esc(GA.error())}</p>` : ''}
    <details class="pb-d"><summary class="small">Come funziona e cosa serve su Supabase</summary>
      <p class="small muted">Una piccola funzione su Supabase (<code>google-auth</code>, gratuita, nessuna API a pagamento) conserva cifrato il permesso di lunga durata e dà a Regia, quando serve, un permesso nuovo di un’ora. Il permesso di lunga durata non arriva mai sul dispositivo; Netto non viene toccato. Puoi disattivarlo qui o da myaccount.google.com › Sicurezza › App di terze parti.</p>
      <ol class="small muted" style="padding-left:18px;line-height:1.7;margin:0">
        <li>Supabase › SQL Editor: esegui <a href="https://github.com/salvdiana86-design/Sal-Life/blob/main/studio/server/google-auth.sql" target="_blank" rel="noopener">google-auth.sql</a> (crea la tabella protetta).</li>
        <li>Supabase › Edge Functions › nuova funzione <code>google-auth</code> dall’editor: incolla <a href="https://github.com/salvdiana86-design/Sal-Life/blob/main/studio/server/google-auth/index.ts" target="_blank" rel="noopener">index.ts</a> e pubblica.</li>
        <li>Edge Functions › Secrets: <code>GOOGLE_CLIENT_ID</code> (lo stesso di qui sopra) e <code>GOOGLE_CLIENT_SECRET</code> (Google Cloud › Credenziali › il tuo client web).</li>
        <li>Torna qui e premi <b>Attiva</b>: una finestra di Google, poi basta.</li>
      </ol></details>
  </div>`;
}

export function render(root, ctx) {
  const st = store.state();
  const s = S.getStatus();
  const n = ctx.netto;
  const g = G.cfg();
  const rules = Object.entries(st.settings.clientRules || {});
  const splitSum = AREA_IDS.reduce((a, k) => a + (Number(st.settings.split[k]) || 0), 0);
  root.innerHTML = `<div class="grid" style="max-width:880px">

  <section class="card"><h3>${ui.icon('cloud')} Account e sincronizzazione</h3>
    ${
      s.email
        ? `<p style="margin:0 0 10px">Collegato come <b>${esc(s.email)}</b> (stesso account di Netto). ${statusLine(s)}</p>
           <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="btn" data-act="syncnow">${ui.icon('refresh')}Sincronizza ora</button>
           <label class="check">${'<input type="checkbox" data-cloud ' + (S.cloudOn() ? 'checked' : '') + '>'}<span>Sincronizza i dati del gestionale tra i dispositivi</span></label>
           <span style="flex:1"></span><button class="btn ghost" data-act="logout">Esci</button></div>
           <p class="small faint" style="margin:10px 0 0">Progetti, attività e ore viaggiano cifrati in un record separato dello stesso server di Netto. Netto non lo legge e i suoi dati non vengono mai modificati.</p>`
        : `${
            codeStep
              ? ''
              : `<div class="seg" role="tablist" style="margin-bottom:12px"><button type="button" data-auth="login" class="${authMode === 'login' ? 'on' : ''}" role="tab" aria-selected="${authMode === 'login'}">Accedi</button><button type="button" data-auth="signup" class="${authMode === 'signup' ? 'on' : ''}" role="tab" aria-selected="${authMode === 'signup'}">Crea account</button></div>`
          }
           ${
             sentTo && authMode === 'login' && !codeStep
               ? `<div class="note-box" style="margin:0 0 12px">Ti ho mandato un'email a <b>${esc(sentTo)}</b>. Apri il link di conferma, poi torna qui e accedi con email e password.</div>`
               : ''
           }
           <p class="muted" style="margin:0 0 12px">${
             authMode === 'signup'
               ? "Crea un account per avere gli stessi dati su iPhone e PC. È lo stesso tipo di account di Netto: funziona anche lì. Se hai già l'account di Netto non serve crearne un altro, usa <b>Accedi</b>."
               : "Entra con l'email e la password di <b>Netto</b> (le stesse della sincronizzazione). Servono per leggere da Netto Pro incassi e spese della P.IVA, in sola lettura, e per avere gli stessi dati su iPhone e PC. Senza accesso il gestionale funziona lo stesso, con i dati solo su questo dispositivo."
           }</p>
           <form class="fgrid" data-login>${
             codeStep
               ? ui.fText('code', 'Codice a due fattori (app di autenticazione)', '', { im: 'numeric', af: true, full: true })
               : authMode === 'signup'
                 ? `${ui.fText('email', 'Email', sentTo || '', { type: 'email', req: true, full: true })}<label class="field"><span>Password</span><input class="ctl" name="pw" type="password" autocomplete="new-password" minlength="8" required><small>Almeno 8 caratteri</small></label><label class="field"><span>Ripeti la password</span><input class="ctl" name="pw2" type="password" autocomplete="new-password" minlength="8" required></label>`
                 : `${ui.fText('email', 'Email', sentTo || '', { type: 'email', req: true })}<label class="field"><span>Password</span><input class="ctl" name="pw" type="password" autocomplete="current-password" required></label>`
           }<div class="full" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn primary">${codeStep ? 'Verifica codice' : authMode === 'signup' ? 'Crea account' : 'Accedi'}</button><span class="small faint">${authMode === 'signup' && !codeStep ? 'La password serve anche a cifrare i dati: se la dimentichi, i dati sincronizzati non si possono più leggere.' : 'La password non lascia il dispositivo: si usa per cifrare, come in Netto.'}</span></div></form>
           ${s.phase === 'error' && s.error ? `<p class="small late-t">${esc(s.error)}</p>` : ''}`
    }
  </section>

  <section class="card"><h3>${ui.icon('wallet')} Netto Pro · contabilità P.IVA in sola lettura</h3>
    ${
      n?.items
        ? `<p style="margin:0 0 10px">${n.source === 'file' ? 'Letto da file di backup' : 'Collegato'}: <b>${n.items.length}</b> movimenti P.IVA (${n.items.filter((i) => i.kind === 'fattura').length} fatture). Ultima lettura ${n.fetchedAt ? U.fmtDate(n.fetchedAt.slice(0, 10)) + ' ' + n.fetchedAt.slice(11, 16) : '—'}.</p>
           <div style="display:flex;gap:8px;flex-wrap:wrap">${s.email ? `<button class="btn" data-act="nrefresh">${ui.icon('refresh')}Aggiorna da Netto</button>` : ''}<a class="btn" href="#economia/netto">Abbina movimenti</a><label class="btn">${ui.icon('upload')}Carica backup di Netto<input type="file" accept=".json,application/json" data-nfile hidden></label><button class="btn ghost danger" data-act="nclear">Scollega</button></div>`
        : `<p class="muted" style="margin:0 0 10px">${s.email ? 'Nessun dato letto ancora.' : 'Accedi qui sopra: fatture, incassi e spese della P.IVA arriveranno da soli.'} In alternativa carica il file di backup esportato da Netto Pro (Impostazioni → Backup).</p>
           <div style="display:flex;gap:8px;flex-wrap:wrap">${s.email ? `<button class="btn primary" data-act="nrefresh">${ui.icon('refresh')}Leggi da Netto Pro</button>` : ''}<label class="btn">${ui.icon('upload')}Carica backup di Netto<input type="file" accept=".json,application/json" data-nfile hidden></label></div>`
    }
    ${
      rules.length
        ? `<div class="section-title">Regole per cliente</div><div class="links-list">${rules
            .map(([k, r]) => `<div class="lrow"><span style="flex:1">${esc(k)}</span>${r.project ? `<span class="small muted">${esc(store.get('projects', r.project)?.name || '')}</span>` : ''}${ui.areaTag(r.area)}<button class="btn sm icon ghost" data-delrule="${esc(k)}" aria-label="Elimina regola">${ui.icon('x')}</button></div>`)
            .join('')}</div>`
        : ''
    }
  </section>

  <section class="card"><h3>${ui.icon('calendar')} Google: Calendar e Drive</h3>
    <p class="muted" style="margin:0 0 10px"><b>Calendar</b>: legge i tuoi calendari e scrive scadenze, appuntamenti e consegne in un calendario dedicato <b>“${esc(U.APP_NAME)}”</b>; il calendario principale non viene mai modificato. <b>Drive</b>: i file che carichi nei progetti finiscono nella cartella <b>${esc(U.APP_NAME)} › Area › Progetto</b> del tuo Drive.</p>
    <form class="fgrid" data-gform>${ui.fText('clientId', 'ID client OAuth di Google', g.clientId, { full: true, ph: '1234567890-abc….apps.googleusercontent.com', hint: 'Si crea una volta su Google Cloud: istruzioni qui sotto' })}
      ${ui.fText('apiKey', 'Chiave API (Google Picker)', g.apiKey, { ph: 'AIza…', type: 'password', hint: 'Serve solo per scegliere il registro di ATLAS. Resta nascosta.' })}${ui.fText('projectNumber', 'Numero del progetto Google', g.projectNumber, { ph: '123456789012', hint: 'Google Cloud › Dashboard del progetto' })}
      ${ui.fCheck('write', 'Scrivi scadenze e appuntamenti nel calendario dedicato', g.write !== false)}${ui.fCheck('writeProjects', 'Scrivi anche le consegne dei progetti', g.writeProjects !== false)}</form>
    ${permHtml(g)}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">${
      G.connected()
        ? `<span class="pill ok">Collegato</span><button class="btn" data-act="gpush">${ui.icon('refresh')}Aggiorna il calendario dedicato</button><button class="btn" data-act="gcals">Scegli i calendari da leggere</button><button class="btn ghost" data-act="gdisc">Scollega</button>`
        : `<button class="btn primary" data-act="gconn" ${g.clientId ? '' : 'disabled'}>Collega Google Calendar</button>`
    }</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center">${
      DR.connected()
        ? `<span class="pill ok">Drive collegato</span>${st.settings.gdrive?.rootLink ? `<a class="btn" href="${esc(st.settings.gdrive.rootLink)}" target="_blank" rel="noopener">${ui.icon('external')}Apri la cartella ${esc(U.APP_NAME)}</a>` : ''}<button class="btn ghost" data-act="ddisc">Scollega Drive</button>`
        : `<button class="btn" data-act="dconn" ${g.clientId ? '' : 'disabled'}>${ui.icon('cloud')}Collega Google Drive</button>${st.settings.gdrive?.rootLink ? `<a class="btn ghost" href="${esc(st.settings.gdrive.rootLink)}" target="_blank" rel="noopener">${ui.icon('external')}Cartella su Drive</a>` : ''}`
    }</div>
    ${G.error() ? `<p class="small late-t">${esc(G.error())}</p>` : ''}${g.lastPush ? `<p class="small faint">Ultimo aggiornamento del calendario dedicato: ${U.fmtDate(g.lastPush.slice(0, 10))} ${g.lastPush.slice(11, 16)}</p>` : ''}
    <details style="margin-top:10px"><summary class="small" style="cursor:pointer">Come creare l'ID client (una volta, gratis, circa 10 minuti)</summary>
      <ol class="small muted" style="padding-left:18px;line-height:1.7">
        <li>Vai su <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">console.cloud.google.com</a> e crea un progetto (es. “Regia Pro”).</li>
        <li>In <i>API e servizi → Libreria</i> attiva <b>Google Calendar API</b>, <b>Google Drive API</b>, <b>Google Sheets API</b> e <b>Google Picker API</b>.</li>
        <li>In <i>Schermata consenso OAuth</i> scegli “Esterno”, inserisci nome e la tua email; in <i>Utenti di test</i> aggiungi la tua email Google.</li>
        <li>In <i>Credenziali → Crea credenziali → ID client OAuth</i> scegli “Applicazione web” e in <i>Origini JavaScript autorizzate</i> inserisci <code>${esc(location.origin)}</code>.</li>
        <li>Per il registro di ATLAS: in <i>Credenziali → Crea credenziali → Chiave API</i> limitala a <b>Google Picker API</b> e al sito <code>${esc(location.origin)}/*</code>; copiala qui sopra con il numero del progetto.</li>
        <li>Copia l'ID client qui sopra e premi “Collega Google Calendar” e “Collega Google Drive”.</li>
      </ol>
      <p class="small faint">Con l'app in modalità di test Google mostra l'avviso “app non verificata”: è la tua, scegli <i>Continua</i>. Senza accesso permanente il collegamento dura circa un'ora; poi basta un tocco su “Collega” per riprenderlo. Drive chiede due permessi: creare i file del gestionale e vedere l'elenco dei file nelle cartelle dei progetti.</p></details>
  </section>

  <section class="card"><h3>${ui.icon('file')} Notion</h3>
    <p class="muted" style="margin:0 0 10px">Compatibile con il tuo database <i>PROGETTI Domotek – Dianica – Needle</i>: riconosce Attività, Azienda, Cliente, Stato, Scadenza, Priorità, Prossima azione e ORE di lavoro.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><label class="btn">${ui.icon('upload')}Importa attività da CSV di Notion<input type="file" accept=".csv,text/csv" data-csv="attivita" hidden></label><label class="btn">${ui.icon('upload')}Importa progetti da CSV<input type="file" accept=".csv,text/csv" data-csv="progetti" hidden></label>
      <button class="btn" data-act="nt">${ui.icon('download')}Esporta attività per Notion</button><button class="btn" data-act="np">${ui.icon('download')}Esporta progetti per Notion</button></div>
    <p class="small faint" style="margin:10px 0 0">Da Notion: menu ••• del database → Esporta → CSV. Per riportare le attività in Notion: ••• → Unisci con CSV. Ogni scheda progetto ha anche “Copia scheda per Notion”. Nei collegamenti del progetto puoi incollare link a pagine Notion.</p>
  </section>

  <section class="card"><h3>${ui.icon('flag')} Aree e obiettivi<span class="grow"></span><button class="btn sm" data-act="newarea">${ui.icon('plus')} Nuova area</button><button class="btn sm primary" data-act="targets">Modifica quote</button></h3>
    <div class="mstats" style="margin-bottom:8px">${AREA_IDS.map((a) => `<div class="mstat"><span><i class="dot ${a}"></i> ${esc(AREAS[a].name)}</span><b>${U.fmtNum(Number(st.settings.split[a]) || 0)}%</b><small>${U.fmtEur0(((Number(st.settings.targetNet) || 0) * (Number(st.settings.split[a]) || 0)) / 100)} al mese</small></div>`).join('')}</div>
    <p class="small ${splitSum === 100 ? 'faint' : 'late-t'}" style="margin:0">Obiettivo netto ${U.fmtEur0(st.settings.targetNet)} al mese · ${st.settings.weeklyHours} ore a settimana${splitSum === 100 ? '' : ` · le quote fanno ${splitSum}%`}. Obiettivi, parametri fiscali e confronti sono in <a href="#obiettivi">Obiettivi e strategia</a>.</p>
  </section>

  <section class="card"><h3>${ui.icon('building')} Struttura societaria<span class="grow"></span><button class="btn sm" data-act="newent">${ui.icon('plus')} Nuova entità</button></h3>
    <p class="muted" style="margin:0 0 10px">Le <b>entità</b> sono chi firma, incassa e paga; le <b>aree</b> restano linee di lavoro. Ogni progetto e opportunità ha un'entità contraente, proposta in base all'area.</p>
    <div class="tasks">${store
      .list('entities')
      .sort((a, b) => (a.id === 'salvatore' ? -1 : b.id === 'salvatore' ? 1 : a.name.localeCompare(b.name, 'it')))
      .map((e) => {
        const owner = (e.owners || [])[0]?.entity;
        const used = Object.values(st.projects).filter((p) => calc.entityOf(st, p) === e.id).length;
        return `<button class="task" data-ent="${esc(e.id)}" style="border:0;background:none;width:100%;text-align:left;cursor:pointer;grid-template-columns:20px minmax(0,1fr) auto">${ui.icon('building', 'faint')}<span class="tt"><span>${esc(e.name)} ${e.status !== 'attiva' ? `<span class="pill">${esc(U.statusName(U.ENTITY_STATUS, e.status))}</span>` : ''}</span><span class="meta"><span>${esc(U.statusName(U.ENTITY_KINDS, e.kind))}${e.regime ? ' · ' + esc(e.regime) : ''}</span>${owner && st.entities[owner] ? `<span>partecipata da ${esc(st.entities[owner].name)}</span>` : ''}${(e.defaultAreas || []).length ? `<span>proposta per ${e.defaultAreas.map((a) => esc(AREAS[a]?.name || a)).join(', ')}</span>` : ''}</span></span><span class="small faint">${used ? used + (used === 1 ? ' progetto' : ' progetti') : ''}</span></button>`;
      })
      .join('')}</div>
  </section>

  ${INC.sectionHtml()}

  <section class="card"><h3>${ui.icon('inbox')} ATLAS · ponte via file <span class="pill">emergenza</span></h3>
    <p class="muted" style="margin:0 0 10px">Scambio con ATLAS in ChatGPT senza server: esporti il contesto, ATLAS risponde con un file di proposte, tu le approvi in <a href="#proposte">Proposte di ATLAS</a>. Nel contesto non entrano mai movimenti della partita IVA, dati di Netto Pro, parametri fiscali né compensi.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="atlasexp">${ui.icon('download')}Esporta il contesto</button><button class="btn" data-act="atlascopy">${ui.icon('copy')}Copia le istruzioni per ChatGPT</button><label class="btn">${ui.icon('upload')}Importa proposte<input type="file" accept=".json,application/json" data-atlasimp hidden></label></div>
    <form data-atlaschat style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;margin-top:12px"><div class="field" style="flex:1;min-width:220px;margin:0"><label for="atlas-chat">Link della chat di ATLAS</label><input class="ctl" id="atlas-chat" name="url" type="url" placeholder="https://chatgpt.com/g/… oppure /c/…" value="${esc(PR.chatLink() === 'https://chatgpt.com/' ? '' : PR.chatLink())}"></div><button class="btn" type="submit">Salva</button></form>
    <p class="small faint" style="margin:10px 0 0">Il link resta solo su questo dispositivo e apre ATLAS dal pulsante “Apri ATLAS”. Formati: <a href="atlas/SPECIFICHE.md" target="_blank" rel="noopener">specifiche ${esc(A.CONTEXT_FORMAT)} e ${esc(A.FORMAT)}</a>. Ogni proposta ha una chiave unica: importare due volte lo stesso file non crea doppioni.</p>
  </section>

  <section class="card"><h3>${ui.icon('wallet')} Come sono organizzati incassi e spese</h3>
    <ul class="small muted" style="margin:0;padding-left:18px;line-height:1.7"><li><b>Incassi</b>: le entrate, ognuna assegnabile a una commessa.</li><li><b>Spese generali</b>: tasse e Inarcassa, riconosciute in automatico.</li><li><b>Spese varie</b>: tutte le altre spese, raccolte in automatico senza doverle assegnare.</li></ul>
  </section>

  <section class="card" id="aspetto"><h3>Aspetto</h3>
    <p class="small muted" style="margin:0 0 10px">Chiaro, scuro o automatico (segue l'impostazione del telefono o del computer). La scelta vale su questo dispositivo; la cambi anche con la luna in alto.</p>
    <div class="seg" role="group" aria-label="Tema">${[['', 'Automatico'], ['light', 'Chiaro'], ['dark', 'Scuro']]
      .map(([k, l]) => `<button type="button" data-theme-set="${k}" class="${(document.documentElement.dataset.theme || '') === k ? 'on' : ''}" aria-pressed="${(document.documentElement.dataset.theme || '') === k}">${l}</button>`)
      .join('')}</div>
  </section>

  <section class="card"><h3>${ui.icon('download')} Dati</h3>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><button class="btn" data-act="xlsx">${ui.icon('download')}Esporta tutto in Excel</button>${Object.entries(IO.TABLES)
      .map(([k, t]) => `<button class="btn" data-csvout="${k}">CSV ${esc(t.name)}</button>`)
      .join('')}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><button class="btn" data-act="backup">${ui.icon('download')}Backup completo</button><label class="btn">${ui.icon('upload')}Ripristina backup<input type="file" accept=".json,application/json" data-restore hidden></label></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${D.hasDemo() ? `<button class="btn" data-act="nodemo">Rimuovi i dati di esempio</button>` : `<button class="btn" data-act="demo">Carica dati di esempio</button>`}<span style="flex:1"></span><button class="btn ghost danger" data-act="wipe">${ui.icon('trash')}Elimina tutti i dati del gestionale</button></div>
    <p class="small faint" style="margin:10px 0 0">I dati sono salvati su questo dispositivo${s.email && S.cloudOn() ? ' e, cifrati, nel cloud' : ''}. Un backup ogni tanto non guasta.</p>
  </section>

  <section class="card"><h3>Installa come app</h3>
    <p class="small muted" style="margin:0">iPhone: apri il link <b>direttamente in Safari</b> (non dentro altre app, che non hanno l'opzione) → Condividi → “Aggiungi alla schermata Home”. PC Windows: in Chrome o Edge, icona di installazione nella barra degli indirizzi. Funziona anche senza connessione; si sincronizza quando torna la rete.</p>
    <p class="small faint" style="margin:8px 0 0">${esc(U.APP_NAME)} · versione ${esc(ctx.version)}</p>
  </section></div>`;
  bind(root, ctx);
}

function statusLine(s) {
  if (s.phase === 'syncing') return '<span class="muted">Sincronizzazione in corso…</span>';
  if (s.phase === 'error') return `<span class="late-t">${esc(s.error)}</span>`;
  if (s.phase === 'local') return '<span class="muted">Sincronizzazione del gestionale spenta: dati solo su questo dispositivo.</span>';
  return s.lastSync ? `<span class="muted">Ultima sincronizzazione ${U.fmtDate(s.lastSync.slice(0, 10))} ${new Date(s.lastSync).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}.</span>` : '';
}

function bind(root, ctx) {
  root.querySelectorAll('[data-theme-set]').forEach((b) => b.addEventListener('click', () => window.dispatchEvent(new CustomEvent('regia-theme', { detail: b.dataset.themeSet }))));
  const act = (name, fn) => root.querySelector(`[data-act=${name}]`)?.addEventListener('click', fn);
  const login = root.querySelector('[data-login]');
  login?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = login.querySelector('button');
    btn.disabled = true;
    try {
      if (codeStep) {
        await S.verifyCode(login.code.value);
        codeStep = false;
      } else if (authMode === 'signup') {
        const r = await S.signup(login.email.value, login.pw.value, login.pw2.value);
        if (r.checkEmail) {
          sentTo = r.email;
          authMode = 'login';
          ctx.rerender();
          ui.toast('Account creato: conferma l\'email');
          return;
        }
        sentTo = '';
        authMode = 'login';
        ctx.rerender();
        ui.toast('Account creato e collegato');
        return;
      } else {
        const r = await S.login(login.email.value, login.pw.value);
        if (r.needsCode) codeStep = true;
        else sentTo = '';
      }
      ctx.rerender();
      if (!codeStep) ui.toast('Accesso effettuato');
    } catch (err) {
      ui.toast(err.message);
      btn.disabled = false;
    }
  });
  root.querySelectorAll('[data-auth]').forEach((b) => b.addEventListener('click', () => ((authMode = b.dataset.auth), ctx.rerender())));
  act('syncnow', () => S.syncNow().then(() => ui.toast(S.getStatus().error || 'Sincronizzato')));
  root.querySelector('[data-cloud]')?.addEventListener('change', (e) => {
    S.setCloud(e.target.checked);
    ctx.rerender();
  });
  act('logout', async () => {
    if (!(await ui.confirmDialog({ title: 'Uscire dal gestionale?', text: 'I dati restano su questo dispositivo. Netto resta collegato come prima.', ok: 'Esci', danger: false }))) return;
    await S.logout();
    ctx.rerender();
  });
  act('nrefresh', async (e) => {
    e.currentTarget.disabled = true;
    try {
      const n = await S.refreshNetto();
      ui.toast(`Letti ${n.items.length} movimenti P.IVA da Netto Pro`);
    } catch (err) {
      ui.toast(err.message);
    }
    ctx.rerender();
  });
  act('nclear', async () => {
    if (await ui.confirmDialog({ title: 'Scollegare Netto Pro?', text: 'I movimenti letti da Netto spariscono dal gestionale (in Netto non cambia nulla). Gli abbinamenti fatti restano e torneranno validi se ricolleghi.', ok: 'Scollega' })) S.clearNetto();
  });
  root.querySelectorAll('[data-nfile]').forEach((inp) =>
    inp.addEventListener('change', async () => {
      try {
        const n = S.importNettoFile(await inp.files[0].text());
        ui.toast(`Letti ${n.items.length} movimenti P.IVA dal backup`);
      } catch (err) {
        ui.toast(err.message);
      }
    })
  );
  root.querySelectorAll('[data-delrule]').forEach((b) =>
    b.addEventListener('click', () => {
      const r = { ...(store.settings().clientRules || {}) };
      delete r[b.dataset.delrule];
      store.setSettings({ clientRules: r });
    })
  );
  // Google
  const gf = root.querySelector('[data-gform]');
  ui.autosave(gf, (v) => {
    store.setSettings({ gcal: { ...G.cfg(), clientId: v.clientId, apiKey: String(v.apiKey || '').trim(), projectNumber: String(v.projectNumber || '').replace(/\s/g, ''), write: v.write, writeProjects: v.writeProjects } });
    const b = root.querySelector('[data-act=gconn]');
    if (b) b.disabled = !v.clientId;
  });
  act('galink', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      await GA.link();
      ui.toast('Accesso permanente attivo: Google si ricollega da solo');
    } catch (err) {
      ui.toast(err.message);
    }
    ctx.rerender();
  });
  act('gacheck', async () => {
    const t = await GA.refresh(true);
    ui.toast(t ? 'Accesso permanente funzionante' : GA.error() || 'Accesso permanente non disponibile');
    ctx.rerender();
  });
  act('gaunlink', async () => {
    const ok = await ui.confirmDialog({ title: 'Disattivare l’accesso permanente?', text: 'Regia revoca il permesso presso Google e lo cancella da Supabase. Poi torna l’accesso classico: un tocco su «Collega Google» ogni ora.', ok: 'Disattiva' });
    if (!ok) return;
    try {
      await GA.unlink();
      ui.toast('Accesso permanente disattivato');
    } catch (err) {
      ui.toast(err.message);
    }
    ctx.rerender();
  });
  act('gconn', async () => {
    try {
      await G.connect();
      ui.toast('Google Calendar collegato');
    } catch (err) {
      ui.toast(err.message);
    }
    ctx.rerender();
  });
  act('dconn', async () => {
    try {
      await DR.connect();
      ui.toast('Google Drive collegato');
    } catch (err) {
      ui.toast(err.message);
    }
    ctx.rerender();
  });
  act('ddisc', () => {
    DR.disconnect();
    ctx.rerender();
  });
  act('gdisc', () => {
    G.disconnect();
    ctx.rerender();
  });
  act('gpush', async () => {
    await G.push();
    ui.toast(G.error() || 'Calendario aggiornato');
    ctx.rerender();
  });
  act('gcals', async () => {
    try {
      const cals = await G.listCalendars();
      const cur = G.cfg().readCals?.length ? G.cfg().readCals : cals.filter((c) => c.primary).map((c) => c.id);
      ui.modal({
        title: 'Calendari da mostrare',
        body: `<div style="display:flex;flex-direction:column;gap:4px">${cals
          .filter((c) => c.id !== G.cfg().calendarId)
          .map((c) => `<label class="check"><input type="checkbox" name="c" value="${esc(c.id)}" ${cur.includes(c.id) ? 'checked' : ''}><i class="dot" style="background:${esc(/^#[0-9a-f]{3,6}$/i.test(c.color || '') ? c.color : '#999')}"></i><span>${esc(c.name)}${c.primary ? ' (principale)' : ''}</span></label>`)
          .join('')}</div>`,
        onOk: (f) => {
          const sel = [...f.querySelectorAll('[name=c]:checked')].map((x) => x.value);
          const names = Object.fromEntries(cals.map((c) => [c.id, c.name]));
          store.setSettings({ gcal: { ...G.cfg(), readCals: sel, calNames: names } });
          G.resetCache();
        },
      });
    } catch (err) {
      ui.toast(err.message);
    }
  });
  // Notion e CSV
  root.querySelectorAll('[data-csv]').forEach((inp) =>
    inp.addEventListener('change', async () => {
      try {
        const r = IO.importCSV(inp.dataset.csv, await inp.files[0].text());
        ui.toast(`Importate ${r.n} righe${r.skipped ? `, ${r.skipped} già presenti saltate` : ''}`);
      } catch (err) {
        ui.toast(err.message);
      }
      inp.value = '';
    })
  );
  act('nt', () => IO.downloadText(IO.notionTasksCSV(), `Attivita per Notion ${U.today()}.csv`));
  act('np', () => IO.downloadText(IO.notionProjectsCSV(), `Progetti per Notion ${U.today()}.csv`));
  // Obiettivi
  act('targets', () => F.openTargets());
  act('newarea', () => F.newArea());
  act('newent', () => F.openEntity(null));
  INC.bind(root, ctx);
  act('atlasexp', () => PR.exportDialog());
  act('atlascopy', () => PR.copyInstructions());
  root.querySelector('[data-atlasimp]')?.addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) await PR.importFile(f);
  });
  root.querySelectorAll('[data-ent]').forEach((b) => b.addEventListener('click', () => F.openEntity(b.dataset.ent)));
  root.querySelector('[data-atlaschat]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const url = e.target.elements.url.value.trim();
    if (url && !PR.CHAT_RE.test(url)) return ui.toast('Usa il link della chat su chatgpt.com');
    try {
      url ? localStorage.setItem('regia-atlas-chat', url) : localStorage.removeItem('regia-atlas-chat');
      ui.toast(url ? 'Link di ATLAS salvato su questo dispositivo' : 'Link di ATLAS rimosso');
    } catch {
      ui.toast('Questo browser non permette di salvare il link');
    }
  });
  // Dati
  act('xlsx', () => IO.exportExcel().catch((e) => ui.toast(e.message)));
  root.querySelectorAll('[data-csvout]').forEach((b) => b.addEventListener('click', () => IO.downloadText(IO.tableCSV(b.dataset.csvout), `${IO.TABLES[b.dataset.csvout].name} ${U.today()}.csv`)));
  act('backup', () => IO.downloadText(IO.backupJSON(), `${U.APP_NAME} backup ${U.today()}.json`, 'application/json'));
  root.querySelector('[data-restore]')?.addEventListener('change', async (e) => {
    try {
      const incoming = IO.readBackup(await e.target.files[0].text());
      ui.modal({
        title: 'Ripristina backup',
        body: `<p class="muted" style="margin-top:0">Come vuoi usare il backup?</p><label class="check"><input type="radio" name="m" value="merge" checked><span><b>Unisci</b>: aggiunge e aggiorna, non cancella nulla</span></label><label class="check"><input type="radio" name="m" value="replace"><span><b>Sostituisci</b>: i dati attuali vengono rimpiazzati dal backup</span></label>`,
        ok: 'Ripristina',
        onOk: async (f) => {
          const mode = f.querySelector('[name=m]:checked').value;
          if (mode === 'replace') {
            if (!(await ui.confirmDialog({ title: 'Sostituire tutti i dati?', text: 'I dati attuali del gestionale verranno rimpiazzati dal backup.', ok: 'Sostituisci', typeWord: 'SOSTITUISCI' }))) return false;
            const now = Date.now();
            const cur = store.state();
            const deleted = { ...incoming.deleted };
            for (const c of store.COLLS) for (const id of Object.keys(cur[c])) if (!incoming[c]?.[id]) deleted[c + ':' + id] = now;
            store.replace({ ...incoming, deleted, settings: { ...incoming.settings, u: now } }, 'local');
          } else store.replace(store.merge(store.state(), incoming), 'local');
          ui.toast('Backup ripristinato');
        },
      });
    } catch (err) {
      ui.toast(err.message);
    }
    e.target.value = '';
  });
  act('demo', () => {
    ctx.loadDemo();
  });
  act('nodemo', () => {
    const n = D.removeDemo();
    ui.toast(`Rimossi ${n} elementi di esempio`);
  });
  act('wipe', async () => {
    if (!(await ui.confirmDialog({ title: 'Eliminare tutti i dati del gestionale?', text: 'Progetti, attività, movimenti inseriti qui e ore verranno cancellati, anche dagli altri dispositivi sincronizzati. Netto non viene toccato. Fai prima un backup se hai dubbi.', ok: 'Elimina tutto', typeWord: 'ELIMINA' }))) return;
    const st = store.state();
    const pairs = [];
    for (const c of store.COLLS) for (const id of Object.keys(st[c])) pairs.push([c, id]);
    store.removeMany(pairs);
    ui.toast('Dati eliminati');
  });
}
