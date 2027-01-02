// Impostazioni › ATLAS · registro condiviso: la prova minima del giro completo (collaudo anticipato).
// Pochi pulsanti: collega il registro, sincronizza, assegna un incarico, guarda cosa ha fatto ATLAS.
import * as store from '../store.js';
import * as U from '../util.js';
import * as ui from '../ui.js';
import * as R from '../registro.js';
import { esc } from '../util.js';

let draft = { key: '', action: 'approfondisci', text: '' };
const PSTATUS = { pending: 'in coda', future: 'in coda', invalid: 'da correggere', accepted: 'accettata', rejected: 'scartata' };
const fmtAt = (iso) => (iso ? `${U.fmtDate(iso.slice(0, 10))} ${new Date(iso).toTimeString().slice(0, 5)}` : '');
const link = (url, text, cls = '') => (U.safeUrl(url) ? `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : esc(text));

export function summary(r) {
  if (!r) return '';
  if (r.error) return r.error;
  const parts = [`${r.rows} ${r.rows === 1 ? 'riga letta' : 'righe lette'} dal Registro`];
  if (r.added) parts.push(`${r.added} ${r.added === 1 ? 'nuova proposta' : 'nuove proposte'} in coda`);
  if (r.refreshed) parts.push(`${r.refreshed} in coda ${r.refreshed === 1 ? 'aggiornata' : 'aggiornate'}`);
  if (r.updates) parts.push(`${r.updates} ${r.updates === 1 ? 'modifica' : 'modifiche'} da approvare`);
  if (r.fromIncarichi + r.fromDiario) parts.push(`${r.fromIncarichi + r.fromDiario} proposte da incarichi e Diario`);
  if (r.changed) parts.push(`${r.changed} ${r.changed === 1 ? 'incarico aggiornato' : 'incarichi aggiornati'} da ATLAS`);
  if (r.appended) parts.push(`${r.appended} ${r.appended === 1 ? 'incarico scritto' : 'incarichi scritti'} nel foglio`);
  if (r.decisions) parts.push(`${r.decisions} ${r.decisions === 1 ? 'decisione scritta' : 'decisioni scritte'}`);
  if (r.cancels) parts.push(`${r.cancels} ${r.cancels === 1 ? 'annullamento scritto' : 'annullamenti scritti'}`);
  if (r.amended) parts.push(`istruzioni integrate in ${r.amended} ${r.amended === 1 ? 'incarico' : 'incarichi'}`);
  if (r.merged) parts.push(`${r.merged} ${r.merged === 1 ? 'incarico doppio unito' : 'incarichi doppi uniti'}`);
  if (r.created?.length) parts.push(`schede create: ${r.created.join(', ')}`);
  return parts.join(' · ');
}

const ACT_ICON = { approfondisci: 'search', proposta: 'pen', candidatura: 'file', monitora: 'refresh', archivia: 'archive' };
// Presentazione su misura: per proposte e candidature Guido ne crea una nuova per ogni opportunità
export const DECK_ACTIONS = ['proposta', 'candidatura'];
const DECK_HEAD = 'Presentazione su misura:';
const DECK_RE = /^Presentazione su misura:[^\n]*\n*/;
const DECK_ANY = /Presentazione su misura:[^\n]*\n*/;
const AMEND_RE = /\n*— Integrazione del ([0-9/]+ [0-9:]+): /;
// Istruzioni: testo iniziale e integrazioni datate, la riga della presentazione diventa un'etichetta
function instrHtml(text) {
  const parts = String(text || '').split(AMEND_RE);
  const base = parts[0];
  const chip = (t) => (DECK_ANY.test(t) ? `<em class="dk-chip">${ui.icon('slides')}Presentazione su misura</em>` : '');
  const clean = (t) => esc(t.replace(DECK_ANY, '').trim());
  let h = `${chip(base)}${clean(base)}`;
  for (let k = 1; k < parts.length; k += 2) h += `<div class="inc-amend"><b>Integrazione del ${esc(parts[k])}</b>${chip(parts[k + 1] || '')}${clean(parts[k + 1] || '')}</div>`;
  return h;
}
const LOG_TXT = { amend: () => 'Istruzioni integrate', merged: (r) => `Unito l’incarico uguale ${r} (creato in doppio o su un altro dispositivo)`, mergedInto: (r) => `Unito a ${r}, che resta l’incarico da seguire`, forced: (r) => `Creato di proposito come nuovo incarico, accanto a ${r}` };
function histHtml(i) {
  const mine = (Array.isArray(i.log) ? i.log : []).map((e) => `${e.at} · Regia · ${(LOG_TXT[e.type] || (() => e.type))(e.ref || '')}`);
  const guido = i.atlas?.history || [];
  const all = [...mine, ...guido];
  return all.length ? `<details class="inc-hist"><summary>Storico (${all.length})</summary><div class="small muted inc-text">${all.map(esc).join('\n')}</div></details>` : '';
}
export function deckLine(name, brand) {
  const who = brand ? `coerente con l’identità di ${brand}` : 'coerente con l’identità del fronte giusto (NEEDLE, DOMOTEK o DIANICA)';
  return `${DECK_HEAD} creane una nuova dedicata a «${String(name || '').slice(0, 120)}», non riusare presentazioni generiche: ${who}, con i progetti e le competenze più pertinenti a questa opportunità. Salvala su Drive, mettila tra i Documenti dell’incarico e allegala alla bozza Gmail (se l’allegato non si può, metti il link nel testo).`;
}
export function withDeck(text, on, action, name, brand) {
  const t = String(text || '').trim().replace(DECK_RE, '');
  return on && DECK_ACTIONS.includes(action) ? `${deckLine(name, brand)}${t ? '\n\n' + t : ''}` : t;
}
export function brandOf(prop, opp) {
  const raw = U.norm(String(prop?.fields?.area || ''));
  const id = opp?.area || (raw && U.AREA_IDS.find((a) => [a, U.AREAS[a].name, U.AREAS[a].short].some((v) => U.norm(v) === raw))) || '';
  return id && U.AREAS[id] ? U.AREAS[id].short : '';
}
export function deckToggle(name, on, shown) {
  return `<label class="deckt" data-deck ${shown ? '' : 'hidden'}><input type="checkbox" name="${esc(name)}" ${on ? 'checked' : ''}><span class="ai2">${ui.icon('slides')}</span><span class="dk-t"><b>Presentazione su misura</b><small>Guido ne crea una nuova per questa opportunità e la mette nella bozza</small></span><i class="dk-sw" aria-hidden="true"></i></label>`;
}
function docLabel(u, n, seen) {
  const k = /docs\.google\.com\/presentation|\.pptx?(\?|$)/i.test(u) ? 'Presentazione' : /docs\.google\.com\/spreadsheets|\.xlsx?(\?|$)/i.test(u) ? 'Foglio' : /\.pdf(\?|$)/i.test(u) ? 'PDF' : 'Documento';
  seen[k] = (seen[k] || 0) + 1;
  return k === 'Documento' ? `Documento ${n + 1}` : seen[k] > 1 ? `${k} ${seen[k]}` : k;
}
const STEPS = [
  ['', 'Richiesto'],
  ['presa_in_carico', 'Preso in carico'],
  ['in_lavorazione', 'In lavorazione'],
  ['completato', 'Completato'],
];
const whenStamp = (s) => (s ? `${U.relDay(String(s).slice(0, 10))}${String(s).length > 10 ? ' alle ' + String(s).slice(11, 16) : ''}` : '');

export function incHtml(i) {
  const a = R.actionOf(i.action);
  const at = i.atlas || {};
  const stKey = at.state || '';
  const st = i.cancelledAt && stKey !== 'annullato' ? 'Annullamento richiesto' : R.STATES[stKey] || 'Richiesto';
  const tone = stKey === 'completato' ? 'ok' : stKey === 'errore' ? 'late' : stKey === 'annullato' || i.cancelledAt ? '' : 'run';
  const waiting = !i.out?.row || (!i.out?.decision && !i.cancelledAt) || (i.cancelledAt && !i.out?.cancel);
  const idx = Math.max(0, STEPS.findIndex(([k]) => k === stKey));
  const broken = stKey === 'errore' || stKey === 'annullato' || !!i.cancelledAt;
  const steps = `<ol class="inc-steps" aria-label="Avanzamento: ${esc(st)}">${STEPS.map(([k, l], n) => `<li class="${broken ? (n === 0 ? 'done' : '') : n < idx || (n === idx && stKey === 'completato') ? 'done' : n === idx ? 'cur' : ''}"><span></span>${esc(l)}</li>`).join('')}${broken ? `<li class="${stKey === 'errore' ? 'err' : 'off'}"><span></span>${esc(stKey === 'errore' ? 'Errore' : 'Annullato')}</li>` : ''}</ol>`;
  return `<article class="inc ${tone}" data-inc="${esc(i.id)}">
    <div class="inc-head"><span class="ptype">${ui.icon(ACT_ICON[i.action] || 'inbox')}${esc(a?.name || i.action)}</span><span class="pill ${tone === 'run' ? 'guido' : tone}">${esc(st)}</span>${waiting ? `<span class="pill" data-tip="Verrà scritto alla prossima sincronizzazione">da scrivere nel foglio</span>` : ''}<span class="grow"></span>${R.open(i) ? `<button class="btn sm ghost" data-inccancel="${esc(i.id)}">Annulla</button>` : `<button class="btn sm ${stKey === 'completato' && !i.readAt ? 'guido' : ''}" data-incnext="${esc(i.id)}">${stKey === 'completato' && !i.readAt ? 'Leggi e decidi' : 'Prossimo passo'}</button>`}</div>
    <h4 class="inc-t">${esc(i.name)}</h4>
    <div class="inc-meta">${i.ref ? `${esc(i.ref)} · ` : ''}richiesto ${esc(whenStamp(i.requestedAt))}${at.completedAt ? ' · completato ' + esc(whenStamp(at.completedAt)) : at.updatedAt ? ' · aggiornato ' + esc(whenStamp(at.updatedAt)) : ''} · <span class="faint">${esc(i.id)}</span></div>
    ${steps}
    ${i.instructions ? `<blockquote class="inc-ins"><span>Le tue istruzioni</span>${instrHtml(i.instructions)}</blockquote>` : ''}
    ${at.result ? `<div class="inc-res"><span><i class="gs" aria-hidden="true">G</i>Risultato di Guido</span><div class="inc-text">${esc(at.result)}</div></div>` : ''}
    ${at.docs?.length || at.gmail ? `<div class="inc-links">${((seen) => (at.docs || []).map((u, n) => link(u, docLabel(u, n, seen), 'srcc')).join(''))({})}${at.gmail ? link(at.gmail, 'Apri la bozza in Gmail', 'srcc') : ''}</div>` : ''}
    ${at.errors ? `<div class="pmsg err">${ui.icon('alert')}${esc(at.errors)}</div>` : ''}
    ${histHtml(i)}
  </article>`;
}

function regData() {
  const sh = R.sheet();
  const rows = R.rows().sort((a, b) => (a.sheet.ref || '').localeCompare(b.sheet.ref || '', 'it', { numeric: true }));
  if (draft.key && !rows.some((p) => p.key === draft.key)) draft.key = '';
  const incs = store
    .list('incarichi')
    .filter((i) => (!sh || i.sheetId === sh.id) && !i.mergedInto)
    .sort((a, b) => (R.order(a) < R.order(b) ? 1 : -1));
  return { sh, rows, incs };
}
export const incCount = () => regData().incs.filter(R.open).length;

// Impostazioni: solo il collegamento al registro (proposte e incarichi stanno nella sezione Guido)
export function sectionHtml() {
  const { sh, incs } = regData();
  const rd = R.ready();
  const miss = [!rd.clientId && 'ID client', !rd.apiKey && 'chiave API', !rd.projectNumber && 'numero del progetto'].filter(Boolean);
  const l = R.last();
  return `<section class="card" id="registro"><h3>${ui.icon('link')} ATLAS · registro condiviso</h3>
    <p class="muted" style="margin:0 0 10px">Regia legge il registro di Guido su Google Fogli: le proposte arrivano in <a href="#proposte">Guido</a>, dove assegni anche gli incarichi. Regia li scrive nella scheda <b>Incarichi</b> e nella colonna <b>Decisione di Saso</b>; Guido li lavora con il modulo ATLAS alla sua esecuzione successiva. Regia vede solo il file che scegli, non invia email e non tocca Netto Pro.</p>
    ${miss.length ? `<div class="banner warn" style="margin:0 0 10px">${ui.icon('alert')}<span>Per collegare il registro mancano, nella sezione Google qui sopra: <b>${esc(miss.join(', '))}</b>.</span></div>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${
      sh
        ? `${link(sh.url, sh.name, 'btn')}${R.connected() ? `<span class="pill ok">Google ✓</span><button class="btn primary" data-act="regsync" ${R.isBusy() ? 'disabled' : ''}>${ui.icon('refresh')}${R.isBusy() ? 'Sincronizzo…' : 'Sincronizza ora'}</button>` : `<button class="btn primary" data-act="regconn" ${rd.clientId ? '' : 'disabled'}>Collega Google</button>`}<button class="btn ghost" data-act="regchoose" ${miss.length ? 'disabled' : ''}>Cambia registro</button><button class="btn ghost" data-act="regunlink">Scollega</button>`
        : `<button class="btn primary" data-act="regchoose" ${miss.length ? 'disabled' : ''}>${ui.icon('table')}Collega Google e scegli il registro</button>`
    }</div>
    ${
      l && sh
        ? `<p class="small ${l.error ? 'late-t' : 'faint'}" style="margin:8px 0 0">Ultima sincronizzazione ${esc(fmtAt(l.at))} (${esc(l.why)}): ${esc(summary(l))}</p>${l.warnings?.length ? `<details style="margin-top:4px"><summary class="small">Avvisi (${l.warnings.length})</summary><ul class="small muted" style="margin:4px 0 0;padding-left:18px">${l.warnings.slice(0, 30).map((w) => `<li>${esc(w)}</li>`).join('')}</ul></details>` : ''}`
        : ''
    }
    ${sh ? `<p style="margin:12px 0 0"><a class="btn sm" href="#proposte/incarichi">${ui.icon('right')}Proposte e incarichi (${incs.length}) in Guido</a></p>` : ''}
    <p class="small faint" style="margin:10px 0 0">Si sincronizza da sola all’apertura, quando torni su Regia e ogni ${5} minuti, finché l’accesso a Google è attivo (circa un’ora, poi basta un tocco su «Collega Google»). Il ponte via file resta solo per emergenza, in fondo alla sezione Guido.</p>
  </section>`;
}

// Sezione Guido › Incarichi: assegna e segui il lavoro di Guido
export function workHtml() {
  const { sh, rows, incs } = regData();
  const l = R.last();
  const act = R.actionOf(draft.action) || R.ACTIONS[0];
  const openN = incs.filter(R.open).length;
  return `<div id="incarichi" class="incview">
    ${
      sh && rows.length
        ? `<form class="dcard pad incform" data-incform data-keep>
        <div class="dh" style="padding:0 0 12px"><h3>Assegna un incarico a Guido</h3><small>Guido lo prende alla prossima esecuzione di ATLAS: non è in tempo reale</small></div>
        <label class="field"><span>1 · Su quale opportunità</span><select class="ctl" name="key">${[['', 'Scegli dal registro…'], ...rows.map((p) => [p.key, `${p.sheet.ref ? p.sheet.ref + ' · ' : ''}${p.fields?.name || p.sheet.name || p.key} — ${PSTATUS[p.status] || p.status}`])].map(([v, t]) => `<option value="${esc(v)}" ${v === draft.key ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        <fieldset class="actcs"><legend>2 · Cosa deve fare</legend>${R.ACTIONS.map((x) => `<label class="actc"><input type="radio" name="action" value="${esc(x.id)}" ${x.id === act.id ? 'checked' : ''}><span class="ai2">${ui.icon(ACT_ICON[x.id] || 'inbox')}</span><b>${esc(x.label)}</b><small>${esc(x.hint)}</small></label>`).join('')}</fieldset>
        ${deckToggle('deck', draft.deck !== false, DECK_ACTIONS.includes(act.id))}
        <label class="field"><span>3 · Istruzioni per Guido <span class="faint">(facoltative)</span></span><textarea class="ctl" name="text" rows="3" maxlength="1500" placeholder="Es. tono informale, cita il workshop di Follonica, metti in evidenza i progetti simili">${esc(draft.text)}</textarea><small>Le scrive nel foglio così come sono. Approvare un’opportunità e assegnare un incarico restano due cose distinte.</small></label>
        <div style="display:flex;gap:8px 12px;align-items:center;flex-wrap:wrap;margin-top:4px"><button class="btn guido" type="submit">${ui.icon('right')}Assegna a Guido</button></div>
      </form>`
        : sh
          ? `<div class="dcard pad pempty"><b>Nessuna riga nel registro</b>${l?.error ? esc(l.error) : 'Aggiorna dalla fascia blu per leggere il registro: poi potrai assegnare gli incarichi.'}</div>`
          : `<div class="dcard pad pempty"><b>Registro non collegato</b>Collegalo in <a href="#impostazioni">Impostazioni › ATLAS · registro condiviso</a> per assegnare incarichi a Guido.</div>`
    }
    ${incs.length ? `<div class="inc-h"><h3 class="disp">Incarichi</h3><small>${openN} in corso · ${incs.length} in tutto</small></div><div class="incs">${incs.slice(0, 40).map(incHtml).join('')}</div>` : ''}
  </div>`;
}

// «Incarico già assegnato»: si apre quello esistente. Da qui si integrano le sue istruzioni oppure,
// solo con una conferma esplicita, si crea comunque un incarico nuovo.
export function dupDialog(existing, want = {}, ctx) {
  const a = R.actionOf(existing.action);
  const st = existing.atlas?.state || '';
  const note = !existing.out?.row
    ? 'Non è ancora nel foglio: l’integrazione parte insieme all’incarico.'
    : st === 'presa_in_carico' || st === 'in_lavorazione'
      ? 'Guido ci sta già lavorando: l’integrazione arriva nel foglio e la vede quando rilegge le istruzioni.'
      : 'Guido non l’ha ancora preso: leggerà le istruzioni con l’integrazione.';
  const deckShown = DECK_ACTIONS.includes(existing.action) && !!want.deck && !DECK_ANY.test(existing.instructions || '');
  const card = incHtml(existing).replace(/<button[^>]*data-inc(cancel|next)[^>]*>.*?<\/button>/gs, '');
  const flash = () =>
    setTimeout(() => {
      const el = document.querySelector(`#incarichi [data-inc="${CSS.escape(existing.id)}"]`);
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 2200);
    }, 60);
  let closeMe = null;
  ui.modal({
    title: 'Incarico già assegnato',
    body: `<div tabindex="-1" autofocus></div><p class="dup-lead">${ui.icon('alert')}<span>C’è già un incarico «${esc(a?.label || existing.action)}» aperto su «${esc(existing.name)}». Eccolo: niente doppioni.</span></p>
      <div class="incs">${card}</div>
      <section class="nextstep dupadd" aria-label="Aggiungi istruzioni">
        <h4>Vuoi aggiungere istruzioni?</h4>
        <p class="small faint" style="margin:0">${esc(note)}</p>
        ${deckToggle('adeck', true, deckShown)}
        <label class="field"><span>Da aggiungere a quelle dell’incarico</span><textarea class="ctl" name="atext" rows="3" maxlength="1500" placeholder="Es. scrivi anche all’ufficio tecnico, proponi un incontro a metà gennaio">${esc(want.text || '')}</textarea></label>
        <p class="small faint" style="margin:0">Le istruzioni di prima restano; l’integrazione va in fondo con la data. Preferisci un incarico separato? <button type="button" class="linkbtn" data-force>Crea comunque un nuovo incarico</button></p>
      </section>`,
    ok: 'Integra le istruzioni',
    cancel: 'Chiudi',
    onOpen: (m, close) => {
      closeMe = close;
      m.querySelector('[data-force]')?.addEventListener('click', () =>
        ui.modal({
          title: 'Creare un secondo incarico uguale?',
          body: `<p>Su «${esc(existing.name)}» c’è già «${esc(a?.label || existing.action)}» aperto (${esc(existing.id)}). Se confermi, Guido riceve un altro incarico separato con le istruzioni che hai scritto, e li lavora entrambi.</p>`,
          ok: 'Sì, crea un nuovo incarico',
          cancel: 'No, torna indietro',
          onOk: async () => {
            const text = withDeck(m.elements.atext.value, !!m.elements.adeck?.checked && deckShown, existing.action, want.name || existing.name, want.brand || '');
            try {
              const nu = R.assign({ key: existing.key, action: existing.action, instructions: text, force: true });
              closeMe?.();
              if (R.connected()) await doSync('nuovo incarico confermato');
              else ui.toast(`Incarico ${nu.id} salvato: lo scrivo nel foglio appena colleghi Google`);
              want.done?.(nu);
              ctx?.rerender?.();
            } catch (err) {
              ui.toast(err.message);
              return false;
            }
            return true;
          },
        })
      );
    },
    onOk: async (m) => {
      const extra = String(m.elements.atext.value || '').trim();
      const deck = deckShown && !!m.elements.adeck?.checked;
      if (!extra && !deck) {
        ui.toast('Scrivi cosa aggiungere, oppure chiudi');
        m.elements.atext.focus();
        return false;
      }
      const text = deck ? `${deckLine(want.name || existing.name, want.brand || '')}${extra ? '\n' + extra : ''}` : extra;
      try {
        R.amend(existing.id, text);
      } catch (err) {
        ui.toast(err.message);
        return false;
      }
      if (R.connected()) await doSync('istruzioni integrate');
      else ui.toast('Istruzioni integrate: le scrivo nel foglio appena colleghi Google');
      want.done?.(existing);
      ctx?.rerender?.();
      flash();
      return true;
    },
  });
  flash();
}

// Finestra del risultato: leggi cosa ha fatto Guido e decidi subito il prossimo passo
const NEXT = { approfondisci: 'proposta', proposta: 'monitora', candidatura: 'monitora', monitora: 'proposta', archivia: 'approfondisci' };
export function openResult(id, ctx) {
  const inc = store.get('incarichi', id);
  if (!inc) return;
  const at = inc.atlas || {};
  const unread = at.state === 'completato' && !inc.readAt;
  const prop = store.list('proposals').find((x) => x.key === inc.key && x.sheet);
  const canNext = !!(R.sheet()?.id && prop);
  const oppId = inc.opp || (prop?.status === 'accepted' && prop.result?.coll === 'opps' ? prop.result.id : '');
  const opp = oppId ? store.get('opps', oppId) : null;
  const brand = brandOf(prop, opp);
  const emails = [...new Set(`${at.result || ''} ${prop?.fields?.email || ''}`.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) || [])].slice(0, 2);
  const sugg = [...emails.map((e) => `Scrivi a ${e}`), 'Chiedi un incontro conoscitivo', 'Metti in evidenza i progetti simili', 'Tono cordiale e breve', 'Proponi un sopralluogo'];
  const def = R.actionOf(NEXT[inc.action]) ? NEXT[inc.action] : 'proposta';
  const card = incHtml(inc).replace(/<button[^>]*data-inc(cancel|next)[^>]*>.*?<\/button>/gs, '');
  ui.modal({
    title: `${R.actionOf(inc.action)?.name || inc.action} · Guido`,
    body: `<div tabindex="-1" autofocus></div><div class="incs">${card}</div>
      ${unread || opp ? `<div class="rq-acts">${opp ? `<button type="button" class="btn sm" data-openopp>${ui.icon('target')}Apri l’opportunità</button>` : ''}${unread ? `<button type="button" class="btn sm ghost" data-markread>${ui.icon('ok')}Segna come letto e basta</button>` : ''}</div>` : ''}
      ${
        canNext
          ? `<section class="nextstep" aria-label="Prossimo passo">
        <h4>E adesso? Decidi il prossimo passo</h4>
        <fieldset class="actcs sm"><legend class="sr-only">Cosa deve fare Guido</legend>${R.ACTIONS.map((x) => `<label class="actc"><input type="radio" name="nact" value="${esc(x.id)}" ${x.id === def ? 'checked' : ''}><span class="ai2">${ui.icon(ACT_ICON[x.id] || 'inbox')}</span><b>${esc(x.label)}</b><small>${esc(x.hint)}</small></label>`).join('')}</fieldset>
        <p class="nhint" data-nhint>${esc(R.actionOf(def)?.hint || '')}</p>
        ${deckToggle('ndeck', true, DECK_ACTIONS.includes(def))}
        <label class="field"><span>Istruzioni per Guido</span><textarea class="ctl" name="ntext" rows="3" maxlength="1500" placeholder="Es. scrivi a ${esc(emails[0] || 'info@…')}${brand ? ' presentando ' + esc(brand) : ''}, tono cordiale, proponi un incontro a gennaio"></textarea></label>
        <div class="sugg" aria-label="Suggerimenti da aggiungere">${sugg.map((t) => `<button type="button" class="chip" data-sugg="${esc(t)}">${ui.icon('plus')}${esc(t)}</button>`).join('')}</div>
        <p class="small faint" style="margin:0">Guido prepara la bozza Gmail e, se attivo, la presentazione su misura: non invia nulla senza la tua approvazione.</p>
      </section>`
          : `<p class="small faint" style="margin:10px 0 0">Questa opportunità non è nel registro collegato: il prossimo passo si assegna da <a href="#proposte/incarichi" data-gowork>Guido › Incarichi</a>.</p>`
      }`,
    ok: canNext ? 'Assegna a Guido' : unread ? 'Segna come letto' : 'Chiudi',
    cancel: canNext || unread ? 'Chiudi' : '',
    onOpen: (m, close) => {
      m.querySelectorAll('input[name=nact]').forEach((r) =>
        r.addEventListener('change', () => {
          m.querySelector('[data-nhint]').textContent = R.actionOf(r.value)?.hint || '';
          m.querySelector('[data-deck]').hidden = !DECK_ACTIONS.includes(r.value);
        })
      );
      m.querySelectorAll('[data-sugg]').forEach((b) =>
        b.addEventListener('click', () => {
          const ta = m.querySelector('[name=ntext]');
          ta.value = (ta.value.trim() ? ta.value.trim().replace(/[.;,]?$/, '. ') : '') + b.dataset.sugg;
          b.disabled = true;
          ta.focus();
        })
      );
      m.querySelector('[data-markread]')?.addEventListener('click', () => {
        R.markRead(id);
        close();
        ui.toast('Segnato come letto');
      });
      m.querySelector('[data-openopp]')?.addEventListener('click', () => {
        close();
        ctx?.openOpp?.(oppId);
      });
      m.querySelector('[data-gowork]')?.addEventListener('click', () => close());
    },
    onOk: async (m) => {
      if (!canNext) {
        if (unread) R.markRead(id);
        return true;
      }
      const action = m.elements.nact.value;
      const text = m.elements.ntext.value;
      let nu;
      try {
        nu = R.assign({ key: inc.key, action, instructions: withDeck(text, m.elements.ndeck?.checked, action, prop.fields?.name || prop.sheet?.name || inc.name, brand) });
      } catch (err) {
        if (err.code !== 'duplicate') {
          ui.toast(err.message);
          return false;
        }
        if (unread) R.markRead(id);
        setTimeout(() => dupDialog(err.existing, { text, deck: !!m.elements.ndeck?.checked, name: prop.fields?.name || prop.sheet?.name || inc.name, brand }, ctx), 0);
        return true;
      }
      if (unread) R.markRead(id);
      if (R.connected()) await doSync('prossimo passo');
      else ui.toast(`Incarico ${nu.id} salvato: lo scrivo nel foglio appena colleghi Google`);
      return true;
    },
  });
}

async function doSync(why) {
  try {
    const r = await R.sync({ why });
    ui.toast(summary(r));
  } catch (e) {
    ui.toast(e.message);
  }
}

export function bind(root, ctx) {
  const on = (sel, fn) => root.querySelectorAll(sel).forEach((b) => b.addEventListener('click', fn));
  on('[data-act=regchoose]', async () => {
    try {
      const sh = await R.choose();
      if (!sh) return;
      ui.toast('Registro collegato: ' + sh.name);
      await doSync('collegamento');
    } catch (e) {
      ui.toast(e.message);
    }
    ctx.rerender();
  });
  on('[data-act=regconn]', async () => {
    try {
      await R.connect();
      await doSync('collegamento');
    } catch (e) {
      ui.toast(e.message);
    }
    ctx.rerender();
  });
  on('[data-act=regsync]', async () => {
    await doSync('manuale');
    ctx.rerender();
  });
  on('[data-act=regunlink]', () =>
    ui.modal({
      title: 'Scollegare il registro?',
      body: '<p>Regia smette di leggere e scrivere il foglio. Il foglio resta com’è su Google Drive; proposte e incarichi già in Regia restano.</p>',
      ok: 'Scollega',
      danger: true,
      onOk: () => {
        R.unlink();
        ctx.rerender();
      },
    })
  );
  const f = root.querySelector('[data-incform]');
  if (f) {
    const keep = () => {
      draft = { key: f.elements.key.value, action: f.elements.action.value, text: f.elements.text.value, deck: f.elements.deck ? f.elements.deck.checked : true };
    };
    f.addEventListener('input', keep);
    f.addEventListener('change', (e) => {
      keep();
      if (e.target.name === 'action') {
        const dk = f.querySelector('[data-deck]');
        if (dk) dk.hidden = !DECK_ACTIONS.includes(draft.action);
      }
    });
    let saving = false;
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (saving) return;
      keep();
      if (!draft.key) return ui.toast('Scegli un’opportunità del registro');
      const btn = f.querySelector('button[type=submit]');
      const label = btn?.innerHTML;
      saving = true;
      if (btn) {
        btn.disabled = true;
        btn.setAttribute('aria-busy', 'true');
        btn.textContent = 'Salvataggio…';
      }
      const prop = store.list('proposals').find((x) => x.key === draft.key && x.sheet);
      const opp = prop?.status === 'accepted' && prop.result?.coll === 'opps' ? store.get('opps', prop.result.id) : null;
      const pname = prop?.fields?.name || prop?.sheet?.name || draft.key;
      const brand = brandOf(prop, opp);
      try {
        const inc = R.assign({ key: draft.key, action: draft.action, instructions: withDeck(draft.text, draft.deck !== false, draft.action, pname, brand) });
        draft = { key: '', action: 'approfondisci', text: '', deck: true };
        if (R.connected()) await doSync('incarico assegnato');
        else ui.toast(`Incarico ${inc.id} salvato: lo scrivo nel foglio appena colleghi Google`);
        ctx.rerender();
      } catch (err) {
        if (err.code === 'duplicate') {
          // il modulo resta com'era finché non decidi: integrare, creare un nuovo incarico o lasciar perdere
          const want = { text: draft.text, deck: draft.deck !== false, name: pname, brand, done: () => (draft = { key: '', action: 'approfondisci', text: '', deck: true }) };
          dupDialog(err.existing, want, ctx);
        } else ui.toast(err.message);
        if (btn?.isConnected) {
          btn.disabled = false;
          btn.removeAttribute('aria-busy');
          btn.innerHTML = label;
        }
      } finally {
        saving = false;
      }
    });
  }
  root.querySelectorAll('[data-incnext]').forEach((b) => b.addEventListener('click', () => openResult(b.dataset.incnext, ctx)));
  root.querySelectorAll('[data-inccancel]').forEach((b) =>
    b.addEventListener('click', () =>
      ui.modal({
        title: 'Annullare l’incarico?',
        body: '<p>Regia scrive la data in «Annullato il» e ATLAS smette di lavorarci. La riga resta nel foglio, con il suo storico.</p>',
        ok: 'Annulla l’incarico',
        cancel: 'Indietro',
        danger: true,
        onOk: async () => {
          try {
            R.cancel(b.dataset.inccancel);
            if (R.connected()) await doSync('annullamento');
          } catch (err) {
            ui.toast(err.message);
          }
          ctx.rerender();
        },
      })
    )
  );
}
