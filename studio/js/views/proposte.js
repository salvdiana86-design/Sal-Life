// Proposte di ATLAS: la coda di ciò che l'agente suggerisce. Niente diventa dato senza approvazione.
import * as U from '../util.js';
import * as ui from '../ui.js';
import * as store from '../store.js';
import * as A from '../atlas.js';
import * as IO from '../io.js';
import * as F from '../forms.js';

const { esc, fmtDateShort } = U;
const V = { show: 'pending' };
const SHOW = [
  ['pending', 'In attesa'],
  ['future', 'Modulo Risorse'],
  ['accepted', 'Accettate'],
  ['rejected', 'Rifiutate'],
  ['all', 'Tutte'],
];
const choice = {}; // proposta → record esistente da aggiornare (doppioni di contatti e opportunità)

// Link della conversazione con ATLAS: resta solo in questo browser (ripreso dal ramo pilota)
const CHATGPT = 'https://chatgpt.com/';
export const CHAT_RE = /^https:\/\/chatgpt\.com\/[A-Za-z0-9/_-]{3,200}$/;
export const chatLink = () => {
  try {
    const u = localStorage.getItem('regia-atlas-chat') || '';
    return CHAT_RE.test(u) ? u : CHATGPT;
  } catch {
    return CHATGPT;
  }
};

const titleOf = (p) => {
  const f = p.fields || {};
  if (p.type === 'interaction') return `${A.findContact(f.contact)?.name || f.contact || 'Contatto'} · ${U.CHANNELS.find(([id]) => id === f.channel)?.[1] || f.channel || 'interazione'}`;
  if (p.type === 'update') {
    const rec = p.target?.coll && store.get(p.target.coll, p.target.id);
    return rec ? rec.name || rec.title : p.target?.name || 'Record non trovato';
  }
  return f.name || f.title || '(senza nome)';
};
const typeName = (p) => A.TYPES[p.type] || A.FUTURE_TYPES[p.type] || 'Tipo sconosciuto';
const val = (v) => (Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v));
const LONG = new Set(['notes', 'summary', 'desc', 'nextAction']);

// Valore attuale leggibile (per modifiche e aggiornamenti di un contatto esistente)
function curVal(k, rec) {
  if (!rec) return '';
  const v = rec[k];
  if (k === 'org' || k === 'contact') return store.get('contacts', v)?.name || '';
  if (k === 'project') return store.get('projects', v)?.name || '';
  if (k === 'entity') return store.get('entities', v)?.name || '';
  if (k === 'areas') return (v || []).map((a) => U.AREAS[a]?.name || a).join(', ');
  if (k === 'area') return U.AREAS[v]?.name || '';
  return val(v);
}

function messages(r) {
  return `${r.errors.map((e) => `<div class="pmsg err">${ui.icon('alert')}${esc(e)}</div>`).join('')}${r.warnings.map((w) => `<div class="pmsg warn">${ui.icon('alert')}${esc(w)}</div>`).join('')}`;
}

function card(p) {
  const open = p.status === 'pending';
  const r = A.prepare(p, null, { mergeInto: choice[p.id] });
  const keys = [...new Set([...A.fieldsFor(p), ...Object.keys(p.fields || {})])].filter((k) => (p.fields || {})[k] !== undefined && (p.fields || {})[k] !== '');
  const dups = open ? A.duplicatesOf(p) : [];
  const what = p.type === 'contact' ? ['un contatto simile', 'Crea un contatto nuovo'] : ['un’opportunità simile', 'Crea un’opportunità nuova'];
  const showCur = !!r.current && p.type !== 'interaction';
  const rows = keys
    .map((k) => {
      const v = val(p.fields[k]);
      const input = open ? (LONG.has(k) || v.length > 80 ? `<textarea class="ctl" rows="2" data-f="${esc(k)}" aria-label="${esc(A.label(k))}">${esc(v)}</textarea>` : `<input class="ctl" data-f="${esc(k)}" value="${esc(v)}" aria-label="${esc(A.label(k))}">`) : `<span>${esc(v)}</span>`;
      return `<tr><th scope="row">${esc(A.label(k))}</th><td>${input}</td>${showCur ? `<td class="faint">${esc(curVal(k, r.current)) || '—'}</td>` : ''}</tr>`;
    })
    .join('');
  const meta = [p.agent?.id ? `${p.agent.id.toUpperCase()}${p.agent.version ? ' ' + p.agent.version : ''}` : '', p.receivedAt ? 'ricevuta ' + fmtDateShort(p.receivedAt.slice(0, 10)) : '', p.confidence != null ? `fiducia ${Math.round(p.confidence * 100)}%` : ''].filter(Boolean).join(' · ');
  const state =
    p.status === 'accepted'
      ? `<span class="pill ok">Accettata ${p.decidedAt ? fmtDateShort(p.decidedAt.slice(0, 10)) : ''}</span>${p.result?.id ? `<button class="btn sm" data-openrec="${esc(p.id)}">${ui.icon('external')}Apri</button>` : ''}`
      : p.status === 'rejected'
        ? `<span class="pill">Rifiutata ${p.decidedAt ? fmtDateShort(p.decidedAt.slice(0, 10)) : ''}</span>`
        : p.status === 'invalid'
          ? '<span class="pill">Non valida</span>'
          : '';
  return `<article class="card pcard ${p.status}" data-p="${esc(p.id)}">
    <div class="ph"><span class="pill ptype">${esc(typeName(p))}</span><b>${esc(titleOf(p))}</b><span class="grow"></span><small class="faint">${esc(meta)}</small></div>
    ${p.reason ? `<p class="preason">${esc(p.reason)}</p>` : '<p class="preason faint">Nessuna motivazione indicata.</p>'}
    ${p.sources?.length ? `<p class="small faint" style="margin:-4px 0 8px">Fonti: ${p.sources.map((s) => (U.safeUrl(s) ? `<a href="${esc(U.safeUrl(s))}" target="_blank" rel="noopener">${esc(s)}</a>` : esc(s))).join(', ')}</p>` : ''}
    ${
      dups.length
        ? `<div class="pdup"><span>Esiste già ${what[0]}. Cosa vuoi fare?</span><label class="check"><input type="radio" name="dup-${esc(p.id)}" value="" ${!choice[p.id] ? 'checked' : ''}><span>${what[1]}</span></label>${dups.map((c) => `<label class="check"><input type="radio" name="dup-${esc(p.id)}" value="${esc(c.id)}" ${choice[p.id] === c.id ? 'checked' : ''}><span>Aggiorna <b>${esc(c.name)}</b></span></label>`).join('')}</div>`
        : ''
    }
    <div data-msgs>${open || p.status === 'future' ? messages(r) : ''}</div>
    ${rows ? `<div class="tbl-wrap"><table class="tbl ptbl"><thead><tr><th>Campo</th><th>${open ? 'Proposto (modificabile)' : 'Valore'}</th>${showCur ? '<th>Attuale</th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>` : ''}
    <div class="pact">${state}${open ? `<button class="btn primary sm" data-acc="${esc(p.id)}">${ui.icon('ok')}Accetta</button>` : ''}${open || p.status === 'future' || p.status === 'invalid' ? `<button class="btn sm ghost" data-rej="${esc(p.id)}">Rifiuta</button>` : ''}</div>
  </article>`;
}

export function render(root, ctx) {
  const all = Object.values(ctx.st.proposals || {});
  const count = (s) => (s === 'all' ? all.length : s === 'rejected' ? all.filter((p) => p.status === 'rejected' || p.status === 'invalid').length : all.filter((p) => p.status === s).length);
  const list = all
    .filter((p) => V.show === 'all' || p.status === V.show || (V.show === 'rejected' && p.status === 'invalid'))
    .sort((a, b) => (b.receivedAt || '').localeCompare(a.receivedAt || '') || a.key.localeCompare(b.key));
  const clean = all.filter((p) => p.status === 'pending' && !A.prepare(p).errors.length && !A.prepare(p).warnings.length && !A.duplicatesOf(p).length);
  root.innerHTML = `<div class="toolbar"><div class="seg" role="tablist">${SHOW.map(([k, l]) => `<button role="tab" data-show="${k}" class="${V.show === k ? 'on' : ''}" aria-selected="${V.show === k}">${l}${count(k) ? ` <span class="faint">${count(k)}</span>` : ''}</button>`).join('')}</div><span class="grow"></span>
      <a class="btn" href="${esc(chatLink())}" target="_blank" rel="noopener noreferrer" title="${chatLink() === CHATGPT ? 'Imposta il link della chat in Impostazioni › ATLAS' : 'La tua chat con ATLAS'}">${ui.icon('external')}Apri ATLAS</a>
      <button class="btn" data-act="export">${ui.icon('download')}Contesto per ATLAS</button>
      <label class="btn primary">${ui.icon('upload')}Importa proposte<input type="file" accept=".json,application/json" data-import hidden></label></div>
    ${V.show === 'pending' && clean.length > 1 ? `<div class="note-box" style="margin-bottom:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span>${clean.length} proposte senza avvisi né doppioni.</span><button class="btn sm" data-act="accall">Accettale tutte</button></div>` : ''}
    ${
      list.length
        ? `<div class="plist2">${list.map(card).join('')}</div>`
        : all.length
          ? '<div class="card empty"><b>Niente in questa vista</b>Le altre proposte sono nelle schede qui sopra.</div>'
          : `<div class="card" style="padding:24px;max-width:760px"><h3 style="margin-top:0">Come funziona con ATLAS</h3>
        <ol class="steps"><li><b>Esporta il contesto</b>: un file con contatti, opportunità, progetti, attività ed entità. Niente movimenti, Netto o dati fiscali.</li>
        <li><b>Dallo ad ATLAS in ChatGPT</b> insieme alle istruzioni (sono già dentro il file, oppure copiale dal pulsante).</li>
        <li><b>Importa qui la risposta</b>: il file JSON di ATLAS diventa un elenco di proposte. Le controlli, le correggi se serve, e accetti o rifiuti.</li></ol>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="export">${ui.icon('download')}Esporta il contesto</button><button class="btn" data-act="copy">${ui.icon('copy')}Copia le istruzioni per ChatGPT</button></div></div>`
    }`;

  root.querySelectorAll('[data-show]').forEach((b) => b.addEventListener('click', () => ((V.show = b.dataset.show), ctx.rerender())));
  root.querySelectorAll('[data-act=export]').forEach((b) => b.addEventListener('click', exportDialog));
  root.querySelector('[data-act=copy]')?.addEventListener('click', copyInstructions);
  const inp = root.querySelector('[data-import]');
  inp.addEventListener('change', async () => {
    const f = inp.files[0];
    inp.value = '';
    if (f) await importFile(f);
  });
  root.querySelector('[data-act=accall]')?.addEventListener('click', async () => {
    if (!(await ui.confirmDialog({ title: `Accettare ${clean.length} proposte?`, text: 'Sono quelle senza avvisi, errori o doppioni. Le altre restano in attesa.', ok: 'Accetta tutte' }))) return;
    // prima i contatti, poi il resto: un'opportunità che cita un contatto appena accettato non ha più avvisi
    const isClean = (p) => p.status === 'pending' && !A.prepare(p).errors.length && !A.prepare(p).warnings.length && !A.duplicatesOf(p).length;
    let n = 0;
    for (let pass = 0; pass < 2; pass++) {
      const batch = (pass ? store.list('proposals').filter(isClean) : clean).sort((a, b) => (a.type === 'contact' ? 0 : 1) - (b.type === 'contact' ? 0 : 1));
      for (const p of batch) {
        try {
          A.accept(p.id);
          n++;
        } catch {}
      }
    }
    ui.toast(`${n} proposte accettate`);
  });
  root.querySelectorAll('.pcard').forEach((el) => {
    const pid = el.dataset.p;
    const edited = () => {
      const p = store.get('proposals', pid);
      const out = {};
      el.querySelectorAll('[data-f]').forEach((i) => {
        if (i.value !== val(p.fields[i.dataset.f])) out[i.dataset.f] = i.value;
      });
      return out;
    };
    el.querySelectorAll('[data-f]').forEach((i) =>
      i.addEventListener('change', () => {
        const r = A.prepare(store.get('proposals', pid), edited(), { mergeInto: choice[pid] });
        el.querySelector('[data-msgs]').innerHTML = messages(r);
      })
    );
    el.querySelectorAll(`input[name="dup-${CSS.escape(pid)}"]`).forEach((r) =>
      r.addEventListener('change', () => {
        choice[pid] = r.value || undefined;
        ctx.rerender();
      })
    );
    el.querySelector('[data-acc]')?.addEventListener('click', () => {
      try {
        const res = A.accept(pid, edited(), { mergeInto: choice[pid] });
        delete choice[pid];
        ui.toast('Proposta accettata', { action: 'Apri', onAction: () => openRecord(res) });
      } catch (e) {
        ui.toast(e.message);
        el.querySelector('[data-msgs]').innerHTML = messages(A.prepare(store.get('proposals', pid), edited(), { mergeInto: choice[pid] }));
      }
    });
    el.querySelector('[data-rej]')?.addEventListener('click', () => {
      A.reject(pid);
      ui.toast('Proposta rifiutata');
    });
    el.querySelector('[data-openrec]')?.addEventListener('click', () => openRecord(store.get('proposals', pid).result));
  });
}

function openRecord(res) {
  if (!res?.id) return;
  const c = F.ctx();
  if (res.coll === 'contacts') c.openContact?.(res.id);
  else if (res.coll === 'opps') c.openOpp(res.id);
  else if (res.coll === 'projects') c.openProject(res.id, 'panoramica');
  else if (res.coll === 'tasks') F.openTask(res.id);
}

export async function importFile(file) {
  try {
    const r = A.importPackage(await file.text(), file.name);
    const parts = [r.added ? `${r.added} nuove` : '', r.future ? `${r.future} per il modulo Risorse` : '', r.dup ? `${r.dup} già importate` : '', r.invalid ? `${r.invalid} non valide` : ''].filter(Boolean);
    ui.toast(parts.length ? `Proposte di ATLAS: ${parts.join(', ')}` : 'Nessuna proposta nuova');
    if (location.hash !== '#proposte') location.hash = '#proposte';
  } catch (e) {
    ui.toast(e.message);
  }
}

export async function copyInstructions() {
  try {
    await navigator.clipboard.writeText(A.INSTRUCTIONS);
    ui.toast('Istruzioni copiate: incollale in ChatGPT');
  } catch {
    ui.modal({ title: 'Istruzioni per ATLAS', ok: 'Fatto', body: `<p class="small muted" style="margin-top:0">Seleziona e copia il testo.</p><textarea class="ctl" rows="14" readonly>${esc(A.INSTRUCTIONS)}</textarea>`, onOk: () => {} });
  }
}

export function exportDialog() {
  ui.modal({
    title: 'Contesto per ATLAS',
    ok: 'Scarica il file',
    body: `<p class="muted" style="margin-top:0">Un file JSON da dare ad ATLAS: contatti, opportunità, progetti, attività ed entità, con le istruzioni per rispondere. Non contiene mai movimenti della partita IVA, dati di Netto Pro, parametri fiscali né compensi dei progetti.</p>
      <div class="field full"><label for="atlas-req">Cosa chiedi ad ATLAS <span class="faint">(facoltativo)</span></label>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin:2px 0 6px">${A.REQUEST_TEMPLATES.map(([k, l]) => `<button type="button" class="chip" data-tpl="${k}">${esc(l)}</button>`).join('')}</div>
        <textarea class="ctl" id="atlas-req" name="request" rows="3" maxlength="4000" placeholder="Es. Trova bandi di rigenerazione urbana in Campania con scadenza nei prossimi 60 giorni"></textarea></div>
      <label class="check"><input type="checkbox" name="notes" checked><span>Includi le note e i resoconti dei contatti</span></label>
      <label class="check"><input type="checkbox" name="amounts"><span>Includi gli importi delle opportunità (livello riservato L2)</span></label>
      <p class="small faint" style="margin-bottom:0">Dopo averlo scaricato, caricalo in ChatGPT e chiedi ad ATLAS di rispondere con un file "${A.FORMAT}".</p>`,
    onOpen: (f) => {
      f.querySelectorAll('[data-tpl]').forEach((b) =>
        b.addEventListener('click', () => {
          f.elements.request.value = A.REQUEST_TEMPLATES.find(([k]) => k === b.dataset.tpl)[2];
          f.elements.request.focus();
        })
      );
    },
    onOk: (f) => {
      const pkg = A.contextPackage({ notes: f.elements.notes.checked, amounts: f.elements.amounts.checked, request: f.elements.request.value });
      IO.download(new Blob([JSON.stringify(pkg, null, 1)], { type: 'application/json' }), `Regia Pro contesto per ATLAS ${U.today()}.json`);
      ui.toast('Contesto esportato');
    },
  });
}
