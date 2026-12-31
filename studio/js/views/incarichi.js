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

export function incHtml(i) {
  const a = R.actionOf(i.action);
  const at = i.atlas || {};
  const st = i.cancelledAt && at.state !== 'annullato' ? 'Annullamento richiesto' : R.STATES[at.state || ''] || 'Richiesto';
  const tone = at.state === 'completato' ? 'ok' : at.state === 'errore' ? 'late' : '';
  const waiting = !i.out?.row || (!i.out?.decision && !i.cancelledAt) || (i.cancelledAt && !i.out?.cancel);
  return `<div class="inc" data-inc="${esc(i.id)}">
    <div class="inc-head"><b>${esc(a?.name || i.action)}</b><span class="pill ${tone}">${esc(st)}</span>${waiting ? `<span class="pill" data-tip="Verrà scritto alla prossima sincronizzazione">da scrivere nel foglio</span>` : ''}<span class="grow"></span>${R.open(i) ? `<button class="btn sm ghost" data-inccancel="${esc(i.id)}">Annulla</button>` : ''}</div>
    <div class="small muted">${esc(i.name)}${i.ref ? ` · ${esc(i.ref)}` : ''} · richiesto il ${esc(i.requestedAt)} · ${esc(i.id)}</div>
    ${i.instructions ? `<div class="small inc-text"><span class="faint">Istruzioni:</span> ${esc(i.instructions)}</div>` : ''}
    ${at.result ? `<div class="inc-text">${esc(at.result)}</div>` : ''}
    ${at.docs?.length || at.gmail ? `<div class="inc-links">${(at.docs || []).map((u, n) => link(u, `Documento ${n + 1}`, 'btn sm')).join('')}${at.gmail ? link(at.gmail, 'Apri la bozza in Gmail', 'btn sm') : ''}</div>` : ''}
    ${at.errors ? `<div class="small late-t">${esc(at.errors)}</div>` : ''}
    ${at.completedAt || at.updatedAt ? `<div class="small faint">${at.completedAt ? 'Completato il ' + esc(at.completedAt) : 'Aggiornato il ' + esc(at.updatedAt)}</div>` : ''}
    ${at.history?.length ? `<details><summary class="small">Storico (${at.history.length})</summary><div class="small muted inc-text">${at.history.map(esc).join('\n')}</div></details>` : ''}
  </div>`;
}

export function sectionHtml() {
  const sh = R.sheet();
  const rd = R.ready();
  const miss = [!rd.clientId && 'ID client', !rd.apiKey && 'chiave API', !rd.projectNumber && 'numero del progetto'].filter(Boolean);
  const l = R.last();
  const rows = R.rows().sort((a, b) => (a.sheet.ref || '').localeCompare(b.sheet.ref || '', 'it', { numeric: true }));
  if (draft.key && !rows.some((p) => p.key === draft.key)) draft.key = '';
  const incs = store
    .list('incarichi')
    .filter((i) => !sh || i.sheetId === sh.id)
    .sort((a, b) => (R.order(a) < R.order(b) ? 1 : -1));
  const act = R.actionOf(draft.action) || R.ACTIONS[0];
  return `<section class="card" id="registro"><h3>${ui.icon('link')} ATLAS · registro condiviso <span class="pill">collaudo</span></h3>
    <p class="muted" style="margin:0 0 10px">Regia legge il registro di ATLAS su Google Fogli e mette le proposte in <a href="#proposte">Proposte di ATLAS</a>. Tu assegni gli incarichi a <b>Guido</b>: Regia li scrive nella scheda <b>Incarichi</b> e nella colonna <b>Decisione di Saso</b>, Guido li lavora con il modulo ATLAS alla sua esecuzione successiva. Esecuzioni, monitoraggi ed errori di Guido arrivano in home. Regia vede solo il file che scegli, non invia email e non tocca Netto Pro.</p>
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
    ${
      sh && rows.length
        ? `<div class="section-title">Assegna un incarico a Guido (modulo ATLAS)</div>
      <form class="fgrid" data-incform data-keep>
        ${ui.fSelect('key', 'Opportunità del registro', draft.key, [['', 'Scegli…'], ...rows.map((p) => [p.key, `${p.sheet.ref ? p.sheet.ref + ' · ' : ''}${p.fields?.name || p.sheet.name || p.key} — ${PSTATUS[p.status] || p.status}`])], { full: true })}
        ${ui.fSelect('action', 'Azione', act.id, R.ACTIONS.map((a) => [a.id, a.name]), { full: true, hint: act.hint })}
        <label class="field full"><span>Istruzioni per Guido (facoltative)</span><textarea class="ctl" name="text" rows="3" maxlength="2000" placeholder="Es. tono informale, cita il workshop di Follonica, allega il portfolio NEEDLE">${esc(draft.text)}</textarea><small>Le scrive nel foglio così come sono. Approvare un’opportunità e assegnare un incarico restano due cose distinte.</small></label>
        <div class="full" style="display:flex;gap:8px 12px;align-items:center;flex-wrap:wrap"><button class="btn primary" type="submit" style="flex-shrink:0">Assegna l’incarico</button><span class="small faint">Guido lo prende alla prossima esecuzione di ATLAS: non è in tempo reale.</span></div>
      </form>`
        : sh && !l?.error
          ? `<p class="small muted" style="margin:10px 0 0">Sincronizza per leggere le righe del registro: poi potrai assegnare gli incarichi.</p>`
          : ''
    }
    ${incs.length ? `<div class="section-title">Incarichi (${incs.length})</div><div class="incs">${incs.slice(0, 30).map(incHtml).join('')}</div>` : ''}
    <p class="small faint" style="margin:10px 0 0">Si sincronizza da sola all’apertura, quando torni su Regia e ogni ${5} minuti, finché l’accesso a Google è attivo (circa un’ora, poi basta un tocco su «Collega Google»). Il ponte via file qui sotto resta solo per emergenza.</p>
  </section>`;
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
