// Proposte di ATLAS: la coda di ciò che l'agente suggerisce. Niente diventa dato senza approvazione.
import * as U from '../util.js';
import * as ui from '../ui.js';
import * as store from '../store.js';
import * as A from '../atlas.js';
import * as IO from '../io.js';
import * as F from '../forms.js';
import * as R from '../registro.js';
import * as INC from './incarichi.js';

const { esc, fmtDateShort } = U;
const V = { show: 'pending', type: '' };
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

// ---------- Campi come proprietà: scelte leggibili invece dei codici ----------
const ENUMS = {
  prio: U.PRIORITIES.map((x) => [x.id, x.name]),
  status: U.TASK_STATUS.map((x) => [x.id, x.name]),
  stage: U.OPP_STAGES.map((x) => [x.id, x.name]),
  channel: U.CHANNELS,
};
const enumFor = (p, k) => {
  if (k === 'kind') return (p.type === 'contact' || p.target?.coll === 'contacts' ? U.CONTACT_KINDS : U.OPP_KINDS).map((x) => [x.id, x.name]);
  if (k === 'type' && (p.type === 'contact' || p.target?.coll === 'contacts')) return U.CONTACT_TYPES.map((x) => [x.id, x.name]);
  if (k === 'status' && p.target?.coll === 'projects') return U.PROJECT_STATUS.map((x) => [x.id, x.name]);
  if (k === 'area') return U.AREA_IDS.map((a) => [a, U.AREAS[a].short]);
  return ENUMS[k] || null;
};
const DATES = new Set(['due', 'nextFollow', 'lastContact', 'date', 'nextDate', 'expected', 'start']);
const LISTS = { project: 'dl-projects', client: 'dl-contacts', contact: 'dl-contacts', org: 'dl-contacts', ente: 'dl-contacts', entity: 'dl-entities', opp: 'dl-opps' };
const TYPE_ICON = { task: 'check', opportunity: 'target', contact: 'users', update: 'pen', interaction: 'phone' };
const norm = (s) => U.norm(String(s || ''));
const areaOf = (v) => (v ? U.AREA_IDS.find((a) => norm(a) === norm(v) || norm(U.AREAS[a].name) === norm(v) || norm(U.AREAS[a].short) === norm(v)) || '' : '');

function propInput(p, k, v, open) {
  const lab = esc(A.label(k));
  if (k === 'areas') v = v.split(',').map((x) => U.AREAS[areaOf(x.trim())]?.short || x.trim()).filter(Boolean).join(', ');
  if (!open) {
    const e = enumFor(p, k);
    const shown = e ? e.find(([id, n]) => norm(id) === norm(v) || norm(n) === norm(v))?.[1] || v : DATES.has(k) && /^\d{4}-\d{2}-\d{2}$/.test(v) ? U.fmtDate(v) : v;
    return `<span class="pv">${esc(shown)}</span>`;
  }
  const e = enumFor(p, k);
  if (e) {
    const hit = e.find(([id, n]) => norm(id) === norm(v) || norm(n) === norm(v));
    const opts = [...(hit ? [] : [[v, v]]), ...e];
    // il valore iniziale resta identico al proposto: così «modificato» scatta solo se lo cambi
    return `<select class="pin" data-f="${esc(k)}" aria-label="${lab}">${opts.map(([id, n]) => `<option value="${esc(hit && id === hit[0] ? v : id)}" ${(hit ? id === hit[0] : id === v) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  }
  if (DATES.has(k) && /^\d{4}-\d{2}-\d{2}$/.test(v)) return `<input class="pin" type="date" data-f="${esc(k)}" value="${esc(v)}" aria-label="${lab}">`;
  if (LONG.has(k) || v.length > 80) return `<textarea class="pin" rows="${Math.min(6, Math.max(2, Math.ceil(v.length / 60)))}" data-f="${esc(k)}" aria-label="${lab}">${esc(v)}</textarea>`;
  return `<input class="pin" data-f="${esc(k)}" value="${esc(v)}" aria-label="${lab}" ${LISTS[k] ? `list="${LISTS[k]}"` : ''} ${k === 'email' ? 'inputmode="email"' : k === 'phone' ? 'inputmode="tel"' : ''}>`;
}

function srcChip(s) {
  const url = U.safeUrl(s);
  if (!url) return `<span class="pill">${esc(String(s).slice(0, 40))}</span>`;
  let name = '';
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    name = /mail\.google/.test(h) ? 'Gmail' : /docs\.google|drive\.google/.test(h) ? 'Google Drive' : /calendar\.google/.test(h) ? 'Calendar' : /chatgpt\.com/.test(h) ? 'ChatGPT' : h;
  } catch {
    name = 'link';
  }
  return `<a class="srcc" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(url)}">${ui.icon('external')}${esc(name)}</a>`;
}

function card(p) {
  const open = p.status === 'pending';
  const r = A.prepare(p, null, { mergeInto: choice[p.id] });
  const keys = [...new Set([...A.fieldsFor(p), ...Object.keys(p.fields || {})])].filter((k) => (p.fields || {})[k] !== undefined && (p.fields || {})[k] !== '');
  const dups = open ? A.duplicatesOf(p) : [];
  const what = p.type === 'contact' ? ['un contatto simile', 'Crea un contatto nuovo'] : ['un’opportunità simile', 'Crea un’opportunità nuova'];
  const showCur = !!r.current && p.type !== 'interaction';
  const titleKey = p.type === 'task' ? 'title' : 'name';
  const shortKeys = keys.filter((k) => !(LONG.has(k) || val(p.fields[k]).length > 80) && !(p.type !== 'update' && k === titleKey));
  const longKeys = keys.filter((k) => LONG.has(k) || val(p.fields[k]).length > 80);
  const prop = (k, wide) => {
    const v = val(p.fields[k]);
    const cur = showCur ? curVal(k, r.current) : '';
    return `<label class="prop ${wide ? 'wide' : ''}"><span class="pk">${esc(A.label(k))}</span><span class="pvw">${propInput(p, k, v, open)}${showCur ? `<small class="pcur">attuale: ${esc(cur) || '—'}</small>` : ''}</span></label>`;
  };
  const conf = p.confidence != null ? Math.round(p.confidence * 100) : null;
  const who = p.agent?.id ? (p.agent.id.toLowerCase() === 'guido' ? 'Guido' : p.agent.id.toUpperCase()) : 'ATLAS';
  const when = p.receivedAt ? fmtDateShort(p.receivedAt.slice(0, 10)) : '';
  const area = areaOf(p.fields?.area);
  const state =
    p.status === 'accepted'
      ? `<span class="pill ok">${ui.icon('ok')}Accettata${p.decidedAt ? ' il ' + fmtDateShort(p.decidedAt.slice(0, 10)) : ''}</span>${p.result?.id ? `<button class="btn sm" data-openrec="${esc(p.id)}">${ui.icon('external')}Apri</button>` : ''}`
      : p.status === 'rejected'
        ? `<span class="pill">Scartata${p.decidedAt ? ' il ' + fmtDateShort(p.decidedAt.slice(0, 10)) : ''}</span>`
        : p.status === 'invalid'
          ? '<span class="pill late">Non valida</span>'
          : p.status === 'future'
            ? '<span class="pill">Per il modulo Risorse</span>'
            : '';
  return `<article class="pc ${p.status}" data-p="${esc(p.id)}" aria-label="${esc(typeName(p))}: ${esc(titleOf(p))}">
    <div class="pc-main">
      <div class="pc-top"><span class="ptype">${ui.icon(TYPE_ICON[p.type] || 'inbox')}${esc(typeName(p))}</span>${area ? ui.fpill(area) : ''}<span class="grow"></span><span class="pc-who"><span class="gs" aria-hidden="true">G</span>${esc(who)}${when ? ' · ' + esc(when) : ''}</span></div>
      <h3 class="pc-t">${esc(titleOf(p))}</h3>
      ${p.reason ? `<p class="pc-why">${esc(p.reason)}</p>` : '<p class="pc-why faint">Nessuna motivazione indicata.</p>'}
      ${conf !== null || p.sources?.length ? `<div class="pc-meta">${conf !== null ? `<span class="conf" data-tip="Quanto Guido è sicuro di questa proposta"><span class="cbar"><i style="width:${conf}%"></i></span>fiducia ${conf}%</span>` : ''}${(p.sources || []).map(srcChip).join('')}</div>` : ''}
      ${
        dups.length
          ? `<fieldset class="pdup2"><legend>Esiste già ${what[0]}. Cosa vuoi fare?</legend><label class="opt"><input type="radio" name="dup-${esc(p.id)}" value="" ${!choice[p.id] ? 'checked' : ''}><span>${what[1]}</span></label>${dups.map((c) => `<label class="opt"><input type="radio" name="dup-${esc(p.id)}" value="${esc(c.id)}" ${choice[p.id] === c.id ? 'checked' : ''}><span>Aggiorna <b>${esc(c.name)}</b></span></label>`).join('')}</fieldset>`
          : ''
      }
      <div data-msgs>${open || p.status === 'future' ? messages(r) : ''}</div>
      <div class="pc-acts">${state}${open ? `<button class="btn primary" data-acc="${esc(p.id)}">${ui.icon('ok')}Accetta</button>` : ''}${open || p.status === 'future' || p.status === 'invalid' ? `<button class="btn ghost" data-rej="${esc(p.id)}">Scarta</button>` : ''}${open ? '<span class="pc-hint">Puoi correggere i campi prima di accettare</span>' : ''}</div>
    </div>
    ${keys.length ? `<div class="pc-props" role="group" aria-label="Campi della proposta">${p.type === 'update' ? '' : `<label class="prop wide pt"><span class="pk">${esc(A.label(titleKey))}</span><span class="pvw">${propInput(p, titleKey, val(p.fields[titleKey]), open)}</span></label>`}${shortKeys.map((k) => prop(k)).join('')}${longKeys.map((k) => prop(k, true)).join('')}</div>` : ''}
  </article>`;
}

const TYPE_FILTERS = [
  ['', 'Tutte'],
  ['task', 'Attività'],
  ['opportunity', 'Opportunità'],
  ['contact', 'Contatti'],
  ['update', 'Modifiche'],
  ['interaction', 'Interazioni'],
];

function band(st, pendingN) {
  const linked = R.linked();
  const l = linked ? R.last() : null;
  const when = l?.at ? `${U.relDay(l.at.slice(0, 10))} alle ${new Date(l.at).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}` : '';
  const status = linked ? (l?.error ? 'ultima lettura non riuscita' : when ? `registro letto ${when}` : 'registro collegato, mai letto qui') : 'registro di ATLAS non collegato';
  const act = linked
    ? R.connected()
      ? `<button class="gact" data-preg="sync" ${R.isBusy() ? 'disabled' : ''} aria-label="Rileggi il registro adesso" data-tip="Rileggi il registro adesso">${ui.icon('refresh')}</button>`
      : `<button class="gact txt" data-preg="connect">Collega Google</button>`
    : `<button class="gact txt" data-preg="settings">Collega il registro</button>`;
  return `<section class="gband pband" aria-label="Registro condiviso con Guido">
    <span class="gid"><span class="gav" aria-hidden="true">G</span><span><b>Guido · ATLAS</b><small>${esc(status)}</small></span></span>
    <span class="grow"></span>
    <span class="gnum" style="cursor:default"><b>${pendingN}</b><span class="gm">${pendingN === 1 ? 'proposta da valutare' : 'proposte da valutare'}</span></span>
    <a class="gsig" href="${esc(chatLink())}" target="_blank" rel="noopener noreferrer" title="${chatLink() === CHATGPT ? 'Imposta il link della chat in Impostazioni › ATLAS' : 'La tua chat con Guido'}" style="text-decoration:none">${ui.icon('external')} Chat di Guido</a>
    ${act}
  </section>`;
}

function bindBand(root) {
  root.querySelectorAll('[data-preg]').forEach((b) =>
    b.addEventListener('click', async () => {
      const a = b.dataset.preg;
      if (a === 'settings') {
        location.hash = '#impostazioni';
        return setTimeout(() => document.getElementById('registro')?.scrollIntoView({ block: 'start' }), 250);
      }
      try {
        if (a === 'connect') await R.connect();
        const r = await R.sync({ why: 'dalla sezione Guido' });
        ui.toast(INC.summary(r));
      } catch (e) {
        ui.toast(e.message);
      }
    })
  );
}

export function render(root, ctx, sub) {
  const all = Object.values(ctx.st.proposals || {});
  const tab = sub === 'incarichi' ? 'inc' : 'prop';
  const pendN = all.filter((p) => p.status === 'pending').length;
  const incN = INC.incCount();
  const switcher = `<nav class="gswitch" aria-label="Sezioni di Guido"><a href="#proposte" class="${tab === 'prop' ? 'on' : ''}" ${tab === 'prop' ? 'aria-current="page"' : ''}>${ui.icon('inbox')}Proposte${pendN ? ` <span class="sn">${pendN}</span>` : ''}</a><a href="#proposte/incarichi" class="${tab === 'inc' ? 'on' : ''}" ${tab === 'inc' ? 'aria-current="page"' : ''}>${ui.icon('right')}Incarichi${incN ? ` <span class="sn" title="${incN} in corso" aria-label="${incN} in corso">${incN}</span>` : ''}</a></nav>`;
  if (tab === 'inc') {
    root.innerHTML = `<div class="pview">${band(ctx.st, pendN)}${switcher}${INC.workHtml()}</div>`;
    bindBand(root);
    INC.bind(root, ctx);
    return;
  }
  const count = (s) => (s === 'all' ? all.length : s === 'rejected' ? all.filter((p) => p.status === 'rejected' || p.status === 'invalid').length : all.filter((p) => p.status === s).length);
  const inTab = all.filter((p) => V.show === 'all' || p.status === V.show || (V.show === 'rejected' && p.status === 'invalid'));
  const types = TYPE_FILTERS.filter(([k]) => !k || inTab.some((p) => p.type === k));
  if (V.type && !types.some(([k]) => k === V.type)) V.type = '';
  const list = inTab.filter((p) => !V.type || p.type === V.type).sort((a, b) => (b.receivedAt || '').localeCompare(a.receivedAt || '') || a.key.localeCompare(b.key));
  const clean = all.filter((p) => p.status === 'pending' && !A.prepare(p).errors.length && !A.prepare(p).warnings.length && !A.duplicatesOf(p).length);
  const dl = (id, items) => `<datalist id="${id}">${items.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>`;
  const live = (c) => Object.values(ctx.st[c] || {});
  root.innerHTML = `<div class="pview">
    ${band(ctx.st, count('pending'))}
    ${switcher}
    <div class="ptools">
      <div class="seg" role="tablist" aria-label="Stato delle proposte">${SHOW.map(([k, l]) => `<button role="tab" data-show="${k}" class="${V.show === k ? 'on' : ''}" aria-selected="${V.show === k}">${l}${count(k) ? ` <span class="sn">${count(k)}</span>` : ''}</button>`).join('')}</div>
      ${types.length > 2 ? `<div class="chips" role="group" aria-label="Tipo di proposta">${types.map(([k, l]) => `<button class="chip ${(V.type || '') === k ? 'on' : ''}" data-ptype="${k}" aria-pressed="${(V.type || '') === k}">${k ? ui.icon(TYPE_ICON[k]) : ''}${l}<span class="n">${k ? inTab.filter((p) => p.type === k).length : inTab.length}</span></button>`).join('')}</div>` : ''}
    </div>
    ${V.show === 'pending' && clean.length > 1 ? `<div class="pready"><span>${ui.icon('ok')}<span><b>${clean.length} proposte pronte</b>: niente avvisi né doppioni.</span></span><button class="btn sm primary" data-act="accall">Accettale tutte</button></div>` : ''}
    ${
      list.length
        ? `<div class="pq">${list.map(card).join('')}</div>`
        : `<div class="dcard pad pempty"><b>${V.show === 'pending' ? 'Nessuna proposta da valutare' : 'Niente in questa vista'}</b>${V.show === 'pending' ? 'Guido scrive le proposte nel registro condiviso e Regia le legge da sola, all’apertura e ogni 5 minuti. Quando ne arriva una la trovi qui.' : 'Le altre proposte sono nelle schede qui sopra.'}</div>`
    }
    <details class="dcard pad bridge">
      <summary><span>Ponte via file</span><span class="pill">solo emergenza</span><span class="grow"></span>${ui.icon('down')}</summary>
      <p class="small muted">Se il registro condiviso non funziona: esporta il contesto, dallo a Guido in ChatGPT e importa qui il file JSON che ti restituisce. Il file non contiene mai movimenti, dati di Netto Pro, parametri fiscali né compensi.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="export">${ui.icon('download')}Contesto per ATLAS</button><button class="btn" data-act="copy">${ui.icon('copy')}Copia le istruzioni</button><label class="btn">${ui.icon('upload')}Importa proposte<input type="file" accept=".json,application/json" data-import hidden></label></div>
    </details>
    ${dl('dl-projects', live('projects').map((x) => x.name))}${dl('dl-contacts', live('contacts').map((x) => x.name))}${dl('dl-entities', live('entities').map((x) => x.name))}${dl('dl-opps', live('opps').map((x) => x.name))}
  </div>`;

  root.querySelectorAll('[data-show]').forEach((b) => b.addEventListener('click', () => ((V.show = b.dataset.show), ctx.rerender())));
  root.querySelectorAll('[data-ptype]').forEach((b) => b.addEventListener('click', () => ((V.type = b.dataset.ptype), ctx.rerender())));
  root.querySelectorAll('[data-act=export]').forEach((b) => b.addEventListener('click', exportDialog));
  root.querySelector('[data-act=copy]')?.addEventListener('click', copyInstructions);
  bindBand(root);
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
  root.querySelectorAll('.pc').forEach((el) => {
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
      ui.toast('Proposta scartata');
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
