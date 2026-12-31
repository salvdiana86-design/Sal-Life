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
  if (r.created?.length) parts.push(`schede create: ${r.created.join(', ')}`);
  return parts.join(' · ');
}

const ACT_ICON = { approfondisci: 'search', proposta: 'pen', candidatura: 'file', monitora: 'refresh', archivia: 'archive' };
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
    <div class="inc-head"><span class="ptype">${ui.icon(ACT_ICON[i.action] || 'inbox')}${esc(a?.name || i.action)}</span><span class="pill ${tone === 'run' ? 'guido' : tone}">${esc(st)}</span>${waiting ? `<span class="pill" data-tip="Verrà scritto alla prossima sincronizzazione">da scrivere nel foglio</span>` : ''}<span class="grow"></span>${R.open(i) ? `<button class="btn sm ghost" data-inccancel="${esc(i.id)}">Annulla</button>` : ''}</div>
    <h4 class="inc-t">${esc(i.name)}</h4>
    <div class="inc-meta">${i.ref ? `${esc(i.ref)} · ` : ''}richiesto ${esc(whenStamp(i.requestedAt))}${at.completedAt ? ' · completato ' + esc(whenStamp(at.completedAt)) : at.updatedAt ? ' · aggiornato ' + esc(whenStamp(at.updatedAt)) : ''} · <span class="faint">${esc(i.id)}</span></div>
    ${steps}
    ${i.instructions ? `<blockquote class="inc-ins"><span>Le tue istruzioni</span>${esc(i.instructions)}</blockquote>` : ''}
    ${at.result ? `<div class="inc-res"><span><i class="gs" aria-hidden="true">G</i>Risultato di Guido</span><div class="inc-text">${esc(at.result)}</div></div>` : ''}
    ${at.docs?.length || at.gmail ? `<div class="inc-links">${(at.docs || []).map((u, n) => link(u, `Documento ${n + 1}`, 'srcc')).join('')}${at.gmail ? link(at.gmail, 'Apri la bozza in Gmail', 'srcc') : ''}</div>` : ''}
    ${at.errors ? `<div class="pmsg err">${ui.icon('alert')}${esc(at.errors)}</div>` : ''}
    ${at.history?.length ? `<details class="inc-hist"><summary>Storico (${at.history.length})</summary><div class="small muted inc-text">${at.history.map(esc).join('\n')}</div></details>` : ''}
  </article>`;
}

function regData() {
  const sh = R.sheet();
  const rows = R.rows().sort((a, b) => (a.sheet.ref || '').localeCompare(b.sheet.ref || '', 'it', { numeric: true }));
  if (draft.key && !rows.some((p) => p.key === draft.key)) draft.key = '';
  const incs = store
    .list('incarichi')
    .filter((i) => !sh || i.sheetId === sh.id)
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
        <label class="field"><span>3 · Istruzioni per Guido <span class="faint">(facoltative)</span></span><textarea class="ctl" name="text" rows="3" maxlength="2000" placeholder="Es. tono informale, cita il workshop di Follonica, allega il portfolio NEEDLE">${esc(draft.text)}</textarea><small>Le scrive nel foglio così come sono. Approvare un’opportunità e assegnare un incarico restano due cose distinte.</small></label>
        <div style="display:flex;gap:8px 12px;align-items:center;flex-wrap:wrap;margin-top:4px"><button class="btn guido" type="submit">${ui.icon('right')}Assegna a Guido</button></div>
      </form>`
        : sh
          ? `<div class="dcard pad pempty"><b>Nessuna riga nel registro</b>${l?.error ? esc(l.error) : 'Aggiorna dalla fascia blu per leggere il registro: poi potrai assegnare gli incarichi.'}</div>`
          : `<div class="dcard pad pempty"><b>Registro non collegato</b>Collegalo in <a href="#impostazioni">Impostazioni › ATLAS · registro condiviso</a> per assegnare incarichi a Guido.</div>`
    }
    ${incs.length ? `<div class="inc-h"><h3 class="disp">Incarichi</h3><small>${openN} in corso · ${incs.length} in tutto</small></div><div class="incs">${incs.slice(0, 40).map(incHtml).join('')}</div>` : ''}
  </div>`;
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
      draft = { key: f.elements.key.value, action: f.elements.action.value, text: f.elements.text.value };
    };
    f.addEventListener('input', keep);
    f.addEventListener('change', (e) => {
      keep();
      if (e.target.name === 'action') {
        const hint = e.target.closest('.field')?.querySelector('small');
        if (hint) hint.textContent = R.actionOf(draft.action)?.hint || '';
      }
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      keep();
      if (!draft.key) return ui.toast('Scegli un’opportunità del registro');
      try {
        const inc = R.assign({ key: draft.key, action: draft.action, instructions: draft.text });
        draft = { key: '', action: 'approfondisci', text: '' };
        if (R.connected()) await doSync('incarico assegnato');
        else ui.toast(`Incarico ${inc.id} salvato: lo scrivo nel foglio appena colleghi Google`);
      } catch (err) {
        ui.toast(err.message);
      }
      ctx.rerender();
    });
  }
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
