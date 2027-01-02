// Registro condiviso con ATLAS su Google Fogli (collaudo anticipato, spec 1.1).
// - Il Registro è di ATLAS: Regia lo legge tutto e scrive una sola colonna, «Decisione di Saso»,
//   con uno dei cinque valori del menu a tendina (l'ultimo incarico assegnato).
// - Le schede Incarichi e Diario le crea Regia se mancano. In Incarichi Regia scrive solo le sue
//   colonne (richiesta), ATLAS le sue (lavorazione). Nessuna riga viene mai cancellata.
// - Permesso Google: drive.file, cioè solo il file scelto con Google Picker. Nessun server,
//   nessuna API a pagamento, nessun dato di Netto Pro, nessun invio di email.
import * as store from './store.js';
import * as U from './util.js';
import * as A from './atlas.js';
import { loadGis, cfg } from './gcal.js';
import * as GA from './gauth.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const TOKEN_KEY = 'studio-stoken';
const LAST_KEY = 'regia-atlas-sync';
const AUTO_MIN = 5;

export const ACTIONS = [
  { id: 'approfondisci', label: 'Approfondisci', name: 'Approfondisci', hint: 'Verifica requisiti, scadenze, referenti e fonti' },
  { id: 'proposta', label: 'Prepara proposta', name: 'Prepara proposta personalizzata', hint: 'Scrive la proposta e prepara la bozza Gmail, mai inviata' },
  { id: 'candidatura', label: 'Prepara candidatura', name: 'Prepara candidatura', hint: 'Lettera, CV o portfolio adattati e moduli richiesti' },
  { id: 'monitora', label: 'Monitora', name: 'Monitora', hint: 'Controlla fonti e posta a ogni esecuzione, finché non lo annulli' },
  { id: 'archivia', label: 'Archivia', name: 'Archivia', hint: 'Guido smette di seguire l’opportunità' },
];
export const actionOf = (id) => ACTIONS.find((a) => a.id === id) || null;
export const STATES = { '': 'Richiesto', presa_in_carico: 'Presa in carico', in_lavorazione: 'In lavorazione', completato: 'Completato', errore: 'Errore', annullato: 'Annullato' };
export const FINAL = ['completato', 'errore', 'annullato'];

export const T_INC = 'Incarichi';
export const T_DIA = 'Diario';
export const H_REG = { id: 'ID', name: 'Destinatario / progetto', state: 'Stato', decision: 'Decisione di Saso', stream: 'Filone', key: 'Chiave Regia', json: 'Proposta regia-atlas/1' };
export const H_INC = ['ID incarico', 'Richiesto il', 'Chiave opportunità', 'Opportunità', 'Azione', 'Istruzioni di Saso', 'Annullato il', 'Stato', 'Aggiornato il', 'Completato il', 'Risultato', 'Documenti', 'Bozza Gmail', 'Errori', 'Storico', 'Proposte JSON'];
export const H_DIA = ['Chiave', 'Tipo', 'Creato il', 'JSON'];
const INC_REGIA = H_INC.slice(0, 7);
const MAX_INSTR = 2000; // testo scritto in una volta
const MAX_TOTAL = 4000; // istruzioni con le integrazioni

// ---------- Stato del collegamento ----------
let token = null;
let busy = false;
let lastResult = null;
const subs = new Set();
export const onChange = (f) => (subs.add(f), () => subs.delete(f));
const emit = () => subs.forEach((f) => f());

export const sheet = () => store.settings().atlasSheet || null;
export const linked = () => !!sheet()?.id;
export const ready = () => {
  const c = cfg();
  return { clientId: !!c.clientId, apiKey: !!c.apiKey, projectNumber: !!c.projectNumber };
};
export const isBusy = () => busy;
export function last() {
  if (lastResult) return lastResult;
  try {
    lastResult = JSON.parse(localStorage.getItem(LAST_KEY) || 'null');
  } catch {}
  return lastResult;
}
function setLast(r) {
  lastResult = r;
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify(r));
  } catch {}
}

export function connected() {
  if (!token) {
    try {
      const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || 'null');
      if (t && t.exp > Date.now() + 60000) token = t;
    } catch {}
  }
  if (token && token.exp > Date.now() + 30000) return true;
  // accesso permanente: permesso di un'ora dato dalla funzione Supabase, senza finestre
  const sh = GA.shared(SCOPE);
  if (sh) token = sh;
  return !!sh;
}

// Da chiamare con un tocco (il browser apre la finestra di Google)
export async function connect() {
  const c = cfg();
  if (!c.clientId) throw new Error('Prima inserisci l’ID client di Google in Impostazioni › Google');
  if (GA.enabled()) {
    const sh = await GA.refresh(true);
    if (sh && GA.covers(sh, SCOPE)) {
      token = sh;
      emit();
      return true;
    }
  }
  await loadGis();
  return new Promise((res, rej) => {
    const tc = window.google.accounts.oauth2.initTokenClient({
      client_id: c.clientId,
      scope: SCOPE,
      callback: (r) => {
        if (r.error) return rej(new Error('Accesso a Google non riuscito: ' + r.error));
        if (window.google.accounts.oauth2.hasGrantedAllScopes && !window.google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return rej(new Error('Per il registro serve il permesso sui file scelti da te'));
        token = { access: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 };
        try {
          localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
        } catch {}
        emit();
        res(true);
      },
      error_callback: (e) => rej(new Error(e?.type === 'popup_closed' ? 'Finestra di Google chiusa' : e?.type === 'popup_failed_to_open' ? 'Il browser ha bloccato la finestra di Google: consenti i popup e riprova' : 'Accesso a Google non riuscito')),
    });
    tc.requestAccessToken({ prompt: '' });
  });
}
export function disconnect() {
  token = null;
  try {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {}
  emit();
}
function expired() {
  disconnect();
  return new Error('Accesso a Google scaduto: tocca «Collega Google»');
}

async function api(url, opt = {}, retried = false) {
  if (!connected()) throw new Error('Google non collegato: tocca «Collega Google»');
  let r;
  try {
    r = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + token.access, 'Content-Type': 'application/json', ...(opt.headers || {}) } });
  } catch {
    throw new Error('Google non raggiungibile: sei offline?');
  }
  if (r.status === 401 && !retried && GA.enabled()) {
    const sh = await GA.refresh(true);
    if (sh && GA.covers(sh, SCOPE)) {
      token = sh;
      return api(url, opt, true);
    }
  }
  if (r.status === 401) throw expired();
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j.error?.message || '';
    const e = new Error(r.status === 403 || r.status === 404 ? 'Regia non può aprire il registro: sceglilo di nuovo con «Cambia registro»' + (msg ? ` (${msg})` : '') : 'Errore di Google Fogli ' + r.status + (msg ? ': ' + msg : ''));
    e.status = r.status;
    throw e;
  }
  return j;
}
const qs = (o) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) for (const x of [].concat(v)) p.append(k, x);
  return p.toString();
};
export const rangeOf = (tab, a1 = '') => `'${String(tab).replace(/'/g, "''")}'${a1 ? '!' + a1 : ''}`;
export function colLetter(i) {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

// ---------- Scelta del registro con Google Picker ----------
function loadGapi() {
  if (window.gapi?.load) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://apis.google.com/js/api.js';
    s.async = true;
    s.onload = () => res();
    s.onerror = () => rej(new Error('Impossibile caricare Google Picker (sei offline?)'));
    document.head.append(s);
  });
}
async function loadPicker() {
  await loadGapi();
  if (window.google?.picker) return;
  await new Promise((res, rej) => window.gapi.load('picker', { callback: res, onerror: () => rej(new Error('Google Picker non disponibile')) }));
}
export async function choose() {
  const c = cfg();
  if (!c.clientId) throw new Error('Prima inserisci l’ID client di Google in Impostazioni › Google');
  if (!c.apiKey) throw new Error('Prima inserisci la chiave API di Google in Impostazioni › Google');
  if (!/^\d{6,20}$/.test(String(c.projectNumber || ''))) throw new Error('Prima inserisci il numero del progetto Google in Impostazioni › Google');
  if (!connected()) await connect();
  await loadPicker();
  const doc = await new Promise((res, rej) => {
    try {
      const P = window.google.picker;
      const view = new P.DocsView(P.ViewId.SPREADSHEETS).setMode(P.DocsViewMode.LIST).setQuery('ATLAS');
      const picker = new P.PickerBuilder()
        .addView(view)
        .setOAuthToken(token.access)
        .setDeveloperKey(c.apiKey)
        .setAppId(String(c.projectNumber))
        .setLocale('it')
        .setTitle('Scegli il registro di ATLAS')
        .setCallback((d) => {
          const act = d[P.Response.ACTION];
          if (act === P.Action.PICKED) {
            const f = d[P.Response.DOCUMENTS][0];
            res({ id: f[P.Document.ID], name: f[P.Document.NAME], url: f[P.Document.URL] });
          } else if (act === P.Action.CANCEL) res(null);
        })
        .build();
      picker.setVisible(true);
    } catch (e) {
      rej(new Error('Google Picker non si è aperto: ' + (e.message || e)));
    }
  });
  if (!doc) return null;
  return link(doc);
}
// Collega un foglio (dopo Picker): controlla che sia davvero il registro di ATLAS
export async function link(doc) {
  if (!/^[\w-]{20,100}$/.test(doc?.id || '')) throw new Error('Identificativo del foglio non valido');
  const meta = await api(`${SHEETS}/${encodeURIComponent(doc.id)}?${qs({ fields: 'properties.title,spreadsheetUrl,sheets.properties(sheetId,title)' })}`);
  const tabs = (meta.sheets || []).map((s) => s.properties.title);
  const reg = regTabName(tabs);
  if (!reg) throw new Error('Nel foglio scelto non c’è la scheda del Registro');
  const v = await api(`${SHEETS}/${encodeURIComponent(doc.id)}/values/${encodeURIComponent(rangeOf(reg, 'A1:Z5'))}`);
  if (!findHeader(v.values || [], [H_REG.key, H_REG.json])) throw new Error('Il foglio scelto non sembra il registro di ATLAS: mancano le colonne «Chiave Regia» e «Proposta regia-atlas/1»');
  const url = U.safeUrl(meta.spreadsheetUrl || doc.url || '') ? meta.spreadsheetUrl || doc.url : `https://docs.google.com/spreadsheets/d/${doc.id}/edit`;
  store.setSettings({ atlasSheet: { id: doc.id, name: String(meta.properties?.title || doc.name || 'Registro ATLAS').slice(0, 200), url, tab: reg, linkedAt: new Date().toISOString() } });
  emit();
  return sheet();
}
export function unlink() {
  store.setSettings({ atlasSheet: null });
  setLast(null);
  setGuido(null);
  emit();
}

// ---------- Lettura delle tabelle ----------
const hnorm = (s) => U.norm(String(s || '').replace(/\s+/g, ' '));
const regTabName = (tabs) => tabs.find((t) => hnorm(t) === 'registro') || tabs.find((t) => ![T_INC, T_DIA].includes(t)) || null;
// Riga d'intestazione: la prima (entro le prime 5) che contiene tutte le colonne richieste
export function findHeader(values, required) {
  for (let i = 0; i < Math.min(5, values.length); i++) {
    const row = (values[i] || []).map(hnorm);
    if (required.every((h) => row.includes(hnorm(h)))) return { at: i, cols: row };
  }
  return null;
}
export function table(values, required) {
  const h = findHeader(values || [], required);
  if (!h) return null;
  const idx = (name) => h.cols.indexOf(hnorm(name));
  const rows = [];
  for (let i = h.at + 1; i < values.length; i++) {
    const cells = values[i] || [];
    if (!cells.some((c) => String(c ?? '').trim())) continue;
    rows.push({ n: i + 1, get: (name) => String(cells[idx(name)] ?? '').trim() });
  }
  return { headerRow: h.at + 1, idx, rows };
}
// Impronta di una cella (per capire se ATLAS ha riscritto la riga)
export function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + ':' + s.length;
}
function parseJsonCell(text, where, warn) {
  if (!text) return null;
  if (text.length > 50000) {
    warn.push(`${where}: JSON oltre 50.000 caratteri, ignorato`);
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    warn.push(`${where}: JSON non valido`);
    return null;
  }
}
const asProposals = (j) => (Array.isArray(j) ? j : Array.isArray(j?.proposals) ? j.proposals : j && typeof j === 'object' ? [j] : []);
const lines = (s, max = 50) => String(s || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, max);
const pad = (n) => String(n).padStart(2, '0');
export function stampNow(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function newId(d = new Date()) {
  const rnd = (crypto.getRandomValues ? Array.from(crypto.getRandomValues(new Uint8Array(3)), (b) => b.toString(36).padStart(2, '0')).join('') : Math.random().toString(36).slice(2)).slice(0, 4);
  return `INC-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${rnd}`;
}

// ---------- Incarichi (copia locale della stessa riga del foglio) ----------
export const rows = () => store.list('proposals').filter((p) => p.sheet?.key || p.sheet?.ref);
// ordine di assegnazione: minuto scritto nel foglio, poi il momento esatto del salvataggio
export const order = (i) => `${i.requestedAt || ''}|${String(i.c || 0).padStart(15, '0')}`;
export const forKey = (key) => store.list('incarichi').filter((i) => i.key === key).sort((a, b) => (order(a) < order(b) ? 1 : -1));
export const open = (i) => !i.cancelledAt && !i.mergedInto && !FINAL.includes(i.atlas?.state || '');

// ---------- Doppioni ----------
// Stesso incarico = stesso registro, stessa chiave opportunità, stessa azione, ancora aperto
// (compresi quelli non ancora scritti nel foglio). Azioni diverse, o dopo un incarico chiuso, restano possibili.
const rank = (i) => [i.atlas?.state ? 0 : 1, i.out?.row ? 0 : 1, i.out?.rowN || 1e9, order(i), i.id];
const byRank = (a, b) => {
  const x = rank(a);
  const y = rank(b);
  for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  return 0;
};
export function openSame(key, action, sheetId = sheet()?.id) {
  return store
    .list('incarichi')
    .filter((i) => i.sheetId === sheetId && i.key === key && i.action === action && open(i))
    .sort(byRank);
}
export const findOpen = (key, action) => openSame(key, action)[0] || null;
const fmtStamp = (at) => (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(at || '') ? `${at.slice(8, 10)}/${at.slice(5, 7)}/${at.slice(0, 4)} ${at.slice(11, 16)}` : at || '');
export const amendBlock = (at, text) => `— Integrazione del ${fmtStamp(at)}: ${text}`;
const joinInstr = (base, blk) => (base ? `${base}\n\n${blk}` : blk);
const logOf = (i, e) => [...(Array.isArray(i.log) ? i.log : []), e].slice(-100);

export function assign({ key, action, instructions = '', force = false }) {
  const sh = sheet();
  if (!sh?.id) throw new Error('Collega prima il registro di ATLAS');
  const a = actionOf(action);
  if (!a) throw new Error('Scegli un’azione');
  const p = store.list('proposals').find((x) => x.key === key && x.sheet);
  if (!p) throw new Error('Questa opportunità non è nel registro di ATLAS');
  const text = String(instructions || '').trim();
  if (text.length > MAX_INSTR) throw new Error(`Istruzioni troppo lunghe (massimo ${MAX_INSTR} caratteri)`);
  const dup = findOpen(key, a.id);
  if (dup && !force) throw Object.assign(new Error('Incarico già assegnato'), { code: 'duplicate', existing: dup });
  const now = new Date();
  const inc = {
    id: newId(now),
    sheetId: sh.id,
    key,
    ref: p.sheet.ref || '',
    name: String(p.fields?.name || p.sheet.name || key).slice(0, 200),
    opp: p.status === 'accepted' && p.result?.coll === 'opps' ? p.result.id : '',
    action: a.id,
    instructions: text,
    requestedAt: stampNow(now),
    cancelledAt: '',
    out: { row: false, decision: false, cancel: false }, // cosa resta da scrivere nel foglio
    atlas: { state: '' },
    // creato di proposito accanto a uno uguale ancora aperto: non va unito in automatico
    ...(dup ? { forced: true, log: [{ at: stampNow(now), type: 'forced', ref: dup.id }] } : {}),
  };
  store.put('incarichi', inc);
  emit();
  return inc;
}

// Aggiunge istruzioni a un incarico aperto: il testo di prima resta, l'integrazione va in fondo con la data
export function amend(id, instructions) {
  const i = store.get('incarichi', id);
  if (!i || !open(i)) throw new Error('Questo incarico è già chiuso: assegnane uno nuovo');
  const text = String(instructions || '').trim();
  if (!text) throw new Error('Scrivi cosa aggiungere alle istruzioni');
  if (text.length > MAX_INSTR) throw new Error(`Istruzioni troppo lunghe (massimo ${MAX_INSTR} caratteri)`);
  if ((i.instructions || '').includes(text)) throw new Error('Queste istruzioni ci sono già');
  const at = stampNow();
  const next = joinInstr(i.instructions || '', amendBlock(at, text));
  if (next.length > MAX_TOTAL) throw new Error(`Con questa integrazione le istruzioni superano ${MAX_TOTAL} caratteri: accorciala o assegna un nuovo incarico`);
  const rec = store.patch('incarichi', id, {
    instructions: next,
    amends: [...(Array.isArray(i.amends) ? i.amends : []), { at, text }].slice(-50),
    log: logOf(i, { at, type: 'amend' }),
    out: { ...(i.out || {}), instr: i.out?.row ? false : i.out?.instr ?? true },
  });
  emit();
  return rec;
}

// Unisce gli incarichi uguali nati su dispositivi diversi (o prima di leggere il foglio).
// Resta quello che Guido ha già preso, poi quello già nel foglio, poi il più vecchio: la scelta è la
// stessa su ogni dispositivo. Gli altri passano le loro istruzioni al superstite e restano nello
// storico come «uniti»; se erano già nel foglio e Guido non li ha toccati, si annullano lì.
// Quelli creati di proposito come nuovi (forced) non si uniscono mai.
export function dedupe(res = null, sheetId = sheet()?.id) {
  if (!sheetId) return 0;
  const groups = new Map();
  for (const i of store.list('incarichi')) {
    if (i.sheetId !== sheetId || !open(i) || i.forced) continue;
    const k = i.key + '\u0000' + i.action;
    groups.set(k, [...(groups.get(k) || []), i]);
  }
  let merged = 0;
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    g.sort(byRank);
    const keep = g[0];
    for (const o of g.slice(1)) {
      if (o.out?.row && o.atlas?.state) {
        res?.warnings.push(`Due incarichi «${actionOf(o.action)?.label || o.action}» su «${o.name}» sono già in lavorazione (${keep.id}, ${o.id}): controllali`);
        continue;
      }
      const s = store.get('incarichi', keep.id);
      const text = String(o.instructions || '').trim();
      const at = o.requestedAt || stampNow();
      const addText = text && !(s.instructions || '').includes(text);
      const next = addText ? joinInstr(s.instructions || '', amendBlock(at, text)).slice(0, MAX_TOTAL) : s.instructions || '';
      store.patch('incarichi', s.id, {
        instructions: next,
        ...(addText ? { amends: [...(Array.isArray(s.amends) ? s.amends : []), { at, text, from: o.id }].slice(-50) } : {}),
        log: logOf(s, { at: stampNow(), type: 'merged', ref: o.id }),
        out: { ...(s.out || {}), ...(addText && s.out?.row ? { instr: false } : {}) },
      });
      const inSheet = !!o.out?.row;
      store.patch('incarichi', o.id, {
        mergedInto: s.id,
        ...(inSheet ? { cancelledAt: stampNow() } : {}),
        log: logOf(o, { at: stampNow(), type: 'mergedInto', ref: s.id }),
        out: { ...(o.out || {}), decision: true, decisionSkipped: true, ...(inSheet ? { cancel: false } : {}) },
      });
      merged++;
    }
  }
  if (merged) {
    if (res) res.merged = (res.merged || 0) + merged;
    emit();
  }
  return merged;
}
export function cancel(id) {
  const i = store.get('incarichi', id);
  if (!i || i.cancelledAt || FINAL.includes(i.atlas?.state || '')) throw new Error('Questo incarico non si può più annullare');
  store.patch('incarichi', id, { cancelledAt: stampNow(), out: { ...(i.out || {}), cancel: false } });
  emit();
}

// ---------- Sincronizzazione ----------
// Legge Registro, Incarichi e Diario; poi scrive le righe e le decisioni in sospeso.
export async function sync({ why = 'manuale' } = {}) {
  const sh = sheet();
  if (!sh?.id) throw new Error('Nessun registro collegato');
  if (busy) return last();
  busy = true;
  emit();
  const res = { at: new Date().toISOString(), why, rows: 0, added: 0, refreshed: 0, updates: 0, fromIncarichi: 0, fromDiario: 0, diario: 0, incarichi: 0, changed: 0, appended: 0, decisions: 0, cancels: 0, created: [], warnings: [], error: '' };
  try {
    const id = encodeURIComponent(sh.id);
    const meta = await api(`${SHEETS}/${id}?${qs({ fields: 'sheets.properties(sheetId,title)' })}`);
    const tabs = (meta.sheets || []).map((s) => s.properties.title);
    const reg = tabs.includes(sh.tab) ? sh.tab : regTabName(tabs);
    if (!reg) throw new Error('Nel foglio non c’è più la scheda del Registro');
    // 1. Schede di Regia, se mancano (nessun'altra modifica alla struttura del foglio)
    const missing = [T_INC, T_DIA].filter((t) => !tabs.includes(t));
    if (missing.length) {
      await api(`${SHEETS}/${id}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests: missing.map((title) => ({ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } })) }) });
      await api(`${SHEETS}/${id}/values:batchUpdate`, {
        method: 'POST',
        body: JSON.stringify({ valueInputOption: 'RAW', data: missing.map((t) => ({ range: rangeOf(t, 'A1'), values: [t === T_INC ? H_INC : H_DIA] })) }),
      });
      res.created = missing;
    }
    // 2. Lettura
    const got = await api(`${SHEETS}/${id}/values:batchGet?${qs({ ranges: [rangeOf(reg), rangeOf(T_INC), rangeOf(T_DIA)], valueRenderOption: 'FORMATTED_VALUE' })}`);
    const [vReg, vInc, vDia] = (got.valueRanges || []).map((r) => r.values || []);
    // scheda presente ma vuota: rimetto solo l'intestazione
    const heads = [
      [T_INC, vInc, H_INC],
      [T_DIA, vDia, H_DIA],
    ].filter(([t, v]) => !missing.includes(t) && !v.length);
    if (heads.length) {
      await api(`${SHEETS}/${id}/values:batchUpdate`, { method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data: heads.map(([t, , h]) => ({ range: rangeOf(t, 'A1'), values: [h] })) }) });
      for (const [, v, h] of heads) v.push(h.slice());
    }
    const R = table(vReg, [H_REG.key, H_REG.json, H_REG.decision]);
    if (!R) throw new Error('Nel Registro mancano le colonne «Chiave Regia», «Proposta regia-atlas/1» o «Decisione di Saso»');
    const I = table(vInc, [H_INC[0]]) || { headerRow: 1, idx: (n) => H_INC.indexOf(n), rows: [] };
    const D = table(vDia, [H_DIA[0], H_DIA[3]]);
    readRegistro(R, res);
    readIncarichi(I, res, sh);
    if (D) readDiario(D, res);
    // 3. Scrittura di ciò che è in sospeso
    await writePending({ id, reg, R, I, res, sh });
    if (sheet()?.tab !== reg) store.setSettings({ atlasSheet: { ...sheet(), tab: reg } });
  } catch (e) {
    res.error = e.message || String(e);
  } finally {
    busy = false;
    setLast(res);
    emit();
  }
  if (res.error) throw Object.assign(new Error(res.error), { result: res });
  return res;
}

function readRegistro(R, res) {
  const byKey = new Map(store.list('proposals').map((p) => [p.key, p]));
  const fresh = [];
  const seen = new Set();
  for (const r of R.rows) {
    const key = r.get(H_REG.key);
    const text = r.get(H_REG.json);
    if (!key && !text) continue;
    const where = `Registro, riga ${r.n}${r.get(H_REG.id) ? ' (' + r.get(H_REG.id) + ')' : ''}`;
    if (!key || !text) {
      res.warnings.push(`${where}: manca la chiave o la proposta`);
      continue;
    }
    if (seen.has(key)) {
      res.warnings.push(`${where}: chiave ripetuta, uso la prima riga`);
      continue;
    }
    seen.add(key);
    const raw = parseJsonCell(text, where, res.warnings);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    if (String(raw.key || '') !== key) {
      res.warnings.push(`${where}: la chiave del JSON è diversa da «Chiave Regia»`);
      continue;
    }
    if (!['opportunity', 'contact'].includes(raw.type)) res.warnings.push(`${where}: nel Registro vanno solo opportunità e contatti`);
    res.rows++;
    const meta = { key, ref: r.get(H_REG.id).slice(0, 40), name: r.get(H_REG.name).slice(0, 200), state: r.get(H_REG.state).slice(0, 80), stream: r.get(H_REG.stream).slice(0, 80), decision: r.get(H_REG.decision).slice(0, 80), row: r.n, hash: hash(text) };
    const p = byKey.get(key);
    if (!p) {
      fresh.push({ raw, meta });
      continue;
    }
    const prevHash = p.sheet?.hash;
    if (prevHash === meta.hash) {
      if (JSON.stringify({ ...p.sheet, hash: 0 }) !== JSON.stringify({ ...meta, hash: 0 })) store.patch('proposals', p.id, { sheet: meta });
      continue;
    }
    // ATLAS ha riscritto la riga
    if (['pending', 'future', 'invalid'].includes(p.status)) {
      if (A.refresh(p.id, raw)) res.refreshed++;
      store.patch('proposals', p.id, { sheet: meta, seen: A.normalizeRaw(raw)?.fields });
    } else if (p.status === 'accepted' && prevHash) {
      const made = updateFromRow(p, raw, meta);
      if (made) res.updates++;
      store.patch('proposals', p.id, { sheet: meta, seen: A.normalizeRaw(raw)?.fields });
    } else {
      store.patch('proposals', p.id, { sheet: meta });
    }
  }
  if (fresh.length) {
    const out = A.importPackage(JSON.stringify({ format: A.FORMAT, agent: { id: 'atlas' }, proposals: fresh.map((f) => f.raw) }), 'Registro ATLAS');
    res.added += out.added + out.future;
    const now = new Map(store.list('proposals').map((p) => [p.key, p]));
    for (const f of fresh) {
      const p = now.get(f.meta.key);
      if (p) store.patch('proposals', p.id, { sheet: f.meta, seen: p.fields });
    }
  }
}
// Una proposta già accettata è cambiata nel Registro: Regia prepara una modifica da approvare
// con i soli campi cambiati. Niente cambia nei dati finché Salvatore non la accetta.
function updateFromRow(p, raw, meta) {
  const coll = p.result?.coll;
  const rid = p.result?.id;
  if (!coll || !rid || !store.get(coll, rid)) return false;
  const allowed = A.fieldsFor({ type: 'update', target: { coll } });
  const before = p.seen || p.fields || {};
  const after = A.normalizeRaw(raw)?.fields || {};
  const changed = {};
  for (const k of allowed) if (k in after && JSON.stringify(after[k]) !== JSON.stringify(before[k])) changed[k] = after[k];
  if (!Object.keys(changed).length) return false;
  const key = `${p.key}~${meta.hash.split(':')[0]}`.slice(0, 120);
  if (store.list('proposals').some((x) => x.key === key)) return false;
  const out = A.importPackage(
    JSON.stringify({
      format: A.FORMAT,
      agent: { id: 'atlas' },
      proposals: [{ key, type: 'update', target: { coll, id: rid }, fields: changed, reason: `ATLAS ha aggiornato la riga ${meta.ref || meta.key} del Registro${raw.reason ? ': ' + String(raw.reason).slice(0, 1500) : ''}`, sources: raw.sources }],
    }),
    'Registro ATLAS'
  );
  return out.added > 0;
}

function readIncarichi(I, res, sh) {
  for (const r of I.rows) {
    const iid = r.get('ID incarico');
    if (!/^INC-\d{8}-[\w]{2,12}$/.test(iid)) continue;
    res.incarichi++;
    let inc = store.get('incarichi', iid);
    if (!inc) {
      // riga creata da un altro dispositivo e non ancora arrivata qui: è la stessa riga, la ricopio
      const act = ACTIONS.find((a) => a.id === r.get('Azione'));
      if (!act) continue;
      inc = store.put('incarichi', { id: iid, sheetId: sh.id, key: r.get('Chiave opportunità'), ref: '', name: r.get('Opportunità').slice(0, 200), opp: '', action: act.id, instructions: r.get('Istruzioni di Saso').slice(0, MAX_TOTAL), requestedAt: r.get('Richiesto il').slice(0, 20), cancelledAt: r.get('Annullato il').slice(0, 20), out: { row: true, decision: true, cancel: !!r.get('Annullato il') }, atlas: { state: '' } });
    }
    const state = Object.prototype.hasOwnProperty.call(STATES, r.get('Stato')) ? r.get('Stato') : '';
    if (r.get('Stato') && !state) res.warnings.push(`Incarichi, riga ${r.n}: stato «${r.get('Stato').slice(0, 30)}» non previsto`);
    const atlas = {
      state,
      updatedAt: r.get('Aggiornato il').slice(0, 20),
      completedAt: r.get('Completato il').slice(0, 20),
      result: r.get('Risultato').slice(0, 5000),
      docs: lines(r.get('Documenti'), 20).filter((u) => U.safeUrl(u)),
      gmail: U.safeUrl(r.get('Bozza Gmail')) ? r.get('Bozza Gmail').slice(0, 1000) : '',
      errors: r.get('Errori').slice(0, 2000),
      history: lines(r.get('Storico'), 200),
    };
    const out = { ...(inc.out || {}), row: true, rowN: r.n };
    if (r.get('Annullato il')) out.cancel = true;
    // istruzioni integrate da un altro dispositivo: il foglio è la copia condivisa
    const sheetInstr = r.get('Istruzioni di Saso').slice(0, MAX_TOTAL);
    if (sheetInstr && sheetInstr !== (inc.instructions || '') && inc.out?.instr !== false) {
      store.patch('incarichi', iid, { instructions: sheetInstr });
      inc = store.get('incarichi', iid);
    }
    if (JSON.stringify(atlas) !== JSON.stringify(inc.atlas || {}) || JSON.stringify(out) !== JSON.stringify(inc.out || {})) {
      if (JSON.stringify(atlas) !== JSON.stringify(inc.atlas || {})) res.changed++;
      store.patch('incarichi', iid, { atlas, out });
    }
    // proposte nate dall'incarico: vanno in coda come tutte le altre
    const j = parseJsonCell(r.get('Proposte JSON'), `Incarichi, riga ${r.n}`, res.warnings);
    const props = asProposals(j).filter((x) => x && typeof x === 'object');
    if (props.length) {
      try {
        res.fromIncarichi += A.importPackage(JSON.stringify({ format: A.FORMAT, agent: { id: 'atlas' }, proposals: props.slice(0, 50) }), `Incarico ${iid}`).added;
      } catch (e) {
        res.warnings.push(`Incarichi, riga ${r.n}: ${e.message}`);
      }
    }
  }
}

// ---------- Diario: lavoro di Guido (esecuzioni, monitoraggi, promemoria) ----------
// Copia di sola lettura del Diario, tenuta solo su questo dispositivo: si rilegge dal foglio
// a ogni sincronizzazione, quindi non è un secondo archivio e non entra nell'archivio cifrato.
const GUIDO_KEY = 'regia-guido';
export const MODULES = { atlas: 'ATLAS', guido: 'Guido' };
export const RUN_STATUS = { ok: 'Riuscita', parziale: 'Parziale', errore: 'Con errori' };
export const MON_STATUS = { attivo: 'Attivo', in_pausa: 'In pausa', errore: 'Errore', chiuso: 'Chiuso' };
export const REM_STATUS = { aperto: 'Aperto', fatto: 'Fatto', annullato: 'Annullato' };
let guidoCache = null;
export function guido() {
  if (!guidoCache) {
    try {
      guidoCache = JSON.parse(localStorage.getItem(GUIDO_KEY) || 'null');
    } catch {}
  }
  const sh = sheet();
  if (!guidoCache || !sh || guidoCache.sheetId !== sh.id) return { runs: [], monitors: [], reminders: [], at: '' };
  return guidoCache;
}
function setGuido(g) {
  guidoCache = g;
  try {
    localStorage.setItem(GUIDO_KEY, JSON.stringify(g));
  } catch {}
}
const txt = (v, n) => (v === null || v === undefined ? '' : String(v).trim().slice(0, n));
// «AAAA-MM-GG hh:mm» (o ISO): ripulita, altrimenti vuota
export function stampOf(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(txt(v, 40));
  if (!m) return '';
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return '';
  if (m[4] && (Number(m[4]) > 23 || Number(m[5]) > 59)) return '';
  return `${m[1]}-${m[2]}-${m[3]}${m[4] ? ` ${m[4]}:${m[5]}` : ''}`;
}
export const stampMs = (s) => (s ? new Date(s.length > 10 ? s.replace(' ', 'T') + ':00' : s + 'T00:00:00').getTime() : NaN);
const modOf = (v, dflt = 'guido') => (Object.prototype.hasOwnProperty.call(MODULES, U.norm(txt(v, 20))) ? U.norm(txt(v, 20)) : dflt);
// valori in inglese (specifiche 1.1) o in italiano: stesso significato
const ALIAS = { partial: 'parziale', error: 'errore', active: 'attivo', paused: 'in_pausa', closed: 'chiuso', open: 'aperto', done: 'fatto', cancelled: 'annullato', canceled: 'annullato' };
const pick = (v, map, dflt) => {
  const k = U.norm(txt(v, 20)).replace(/\s+/g, '_');
  const a = ALIAS[k] || k;
  return Object.prototype.hasOwnProperty.call(map, a) ? a : dflt;
};
const num = (v) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
const urlOf = (v) => (U.safeUrl(txt(v, 1000)) ? txt(v, 1000) : '');
const list = (v, max, n) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => txt(typeof x === 'object' ? x?.message || x?.text || JSON.stringify(x) : x, n)).filter(Boolean).slice(0, max);

function readDiario(D, res) {
  const props = [];
  const runs = [];
  const monitors = new Map();
  const reminders = new Map();
  for (const r of D.rows) {
    res.diario++;
    const type = U.norm(r.get('Tipo'));
    const key = r.get('Chiave').slice(0, 120);
    const where = `Diario, riga ${r.n}`;
    if (!['proposal', 'run', 'monitor', 'reminder'].includes(type)) continue; // brief, draft, insight: più avanti
    const j = parseJsonCell(r.get('JSON'), where, res.warnings);
    if (!j || typeof j !== 'object') continue;
    if (type === 'proposal') {
      for (const p of asProposals(j)) if (p && typeof p === 'object') props.push(p);
      continue;
    }
    if (!key) {
      res.warnings.push(`${where}: manca la chiave`);
      continue;
    }
    const at = stampOf(r.get('Creato il')) || stampOf(j.startedAt) || '';
    if (type === 'run') {
      runs.push({
        key,
        row: r.n,
        module: modOf(j.module, 'atlas'),
        name: txt(j.name, 120) || (modOf(j.module, 'atlas') === 'atlas' ? 'Automazione ATLAS' : 'Esecuzione di Guido'),
        status: pick(j.status, RUN_STATUS, 'ok'),
        startedAt: stampOf(j.startedAt) || at,
        endedAt: stampOf(j.finishedAt || j.endedAt),
        summary: txt(j.summary || j.notes, 1500),
        streams: (Array.isArray(j.streams) ? j.streams : []).slice(0, 20).map((x) => ({
          id: txt(x?.stream || x?.id, 40),
          name: txt(x?.name || x?.stream || x?.id, 80),
          status: pick(x?.status, RUN_STATUS, 'ok'),
          checked: num(x?.sourcesChecked),
          found: num(x?.found),
          discarded: num(x?.discarded),
          proposed: Array.isArray(x?.proposed) ? x.proposed.length : num(x?.proposed),
          note: txt(x?.notes || x?.note, 300),
        })),
        errors: list(j.errors, 10, 500),
        next: stampOf(j.next || j.nextRun),
      });
    } else if (type === 'monitor') {
      // stessa chiave = stesso monitoraggio: vale la riga più recente
      monitors.set(key, {
        key,
        row: r.n,
        module: modOf(j.module),
        name: txt(j.name, 120) || key,
        status: pick(j.status, MON_STATUS, 'attivo'),
        frequency: txt(j.frequency, 60),
        lastCheck: stampOf(j.lastCheck),
        nextCheck: stampOf(j.nextCheck),
        lastFinding: txt(j.lastFinding, 1000),
        url: urlOf(j.url),
        error: txt(j.error, 500),
        at,
      });
    } else {
      reminders.set(key, { key, row: r.n, module: modOf(j.module), title: txt(j.title, 200) || key, due: stampOf(j.due), status: pick(j.status, REM_STATUS, 'aperto'), note: txt(j.note, 500), at });
    }
  }
  runs.sort((a, b) => (b.startedAt || '').localeCompare(a.startedAt || '') || b.row - a.row);
  setGuido({ sheetId: sheet()?.id || '', at: new Date().toISOString(), runs: runs.slice(0, 30), monitors: [...monitors.values()], reminders: [...reminders.values()] });
  res.runs = runs.length;
  res.monitors = monitors.size;
  if (props.length) {
    try {
      res.fromDiario += A.importPackage(JSON.stringify({ format: A.FORMAT, agent: { id: 'guido' }, proposals: props.slice(0, 500) }), 'Diario di Guido').added;
    } catch (e) {
      res.warnings.push('Diario: ' + e.message);
    }
  }
}

// Risultato letto: sparisce dalle priorità della home (resta nello storico degli incarichi)
export function markRead(id) {
  const i = store.get('incarichi', id);
  if (i && !i.readAt) store.patch('incarichi', id, { readAt: new Date().toISOString() });
  emit();
}

async function writePending({ id, reg, R, I, res, sh }) {
  // prima di scrivere: niente doppioni, nemmeno se creati su due dispositivi
  dedupe(res, sh.id);
  const mine = store.list('incarichi').filter((i) => i.sheetId === sh.id);
  // a) righe nuove in Incarichi (solo le colonne di Regia)
  const inSheet = new Set(I.rows.map((r) => r.get('ID incarico')));
  const toAppend = mine.filter((i) => !i.out?.row && !i.mergedInto && !inSheet.has(i.id)).sort((a, b) => (order(a) < order(b) ? -1 : 1));
  if (toAppend.length) {
    if (INC_REGIA.some((h) => I.idx(h) < 0)) throw new Error('Nella scheda Incarichi mancano colonne di Regia: non scrivo nulla');
    const width = Math.max(...INC_REGIA.map((h) => I.idx(h))) + 1;
    const values = toAppend.map((i) => {
      const row = new Array(width).fill('');
      const put = (h, v) => {
        const k = I.idx(h);
        if (k >= 0) row[k] = v;
      };
      put('ID incarico', i.id);
      put('Richiesto il', i.requestedAt);
      put('Chiave opportunità', i.key);
      put('Opportunità', i.name);
      put('Azione', i.action);
      put('Istruzioni di Saso', i.instructions);
      put('Annullato il', i.cancelledAt || '');
      return row;
    });
    await api(`${SHEETS}/${id}/values/${encodeURIComponent(rangeOf(T_INC, 'A1'))}:append?${qs({ valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS' })}`, { method: 'POST', body: JSON.stringify({ values }) });
    for (const i of toAppend) store.patch('incarichi', i.id, { out: { ...(store.get('incarichi', i.id).out || {}), row: true, instr: true, cancel: !!i.cancelledAt || !!i.out?.cancel } });
    res.appended = toAppend.length;
  }
  for (const i of mine.filter((i) => !i.out?.row && inSheet.has(i.id))) store.patch('incarichi', i.id, { out: { ...(i.out || {}), row: true } });

  const data = [];
  // b) «Decisione di Saso»: l'ultimo incarico assegnato su ogni riga, con il valore del menu
  const latest = new Map();
  for (const i of store.list('incarichi').filter((i) => i.sheetId === sh.id && !i.out?.decision)) {
    if (i.cancelledAt) {
      store.patch('incarichi', i.id, { out: { ...(i.out || {}), decision: true, decisionSkipped: true } });
      continue;
    }
    const cur = latest.get(i.key);
    if (!cur || order(cur) < order(i)) latest.set(i.key, i);
  }
  const dCol = R.idx(H_REG.decision);
  const done = [];
  for (const [key, i] of latest) {
    const row = R.rows.find((r) => r.get(H_REG.key) === key);
    if (!row) {
      res.warnings.push(`Decisione per «${i.name}»: la riga non è più nel Registro, la riprovo alla prossima sincronizzazione`);
      continue;
    }
    const label = actionOf(i.action).label;
    if (row.get(H_REG.decision) !== label) data.push({ range: rangeOf(reg, colLetter(dCol) + row.n), values: [[label]] });
    done.push(i);
  }
  // b2) istruzioni integrate: solo la cella «Istruzioni di Saso». Se un altro dispositivo ha già
  // scritto le sue integrazioni, si aggiungono in fondo quelle che mancano: non se ne perde nessuna.
  const ic = I.idx('Istruzioni di Saso');
  const instrDone = [];
  for (const i of mine.filter((i) => i.out?.row && i.out?.instr === false && !i.mergedInto)) {
    const row = I.rows.find((r) => r.get('ID incarico') === i.id);
    if (!row || ic < 0) continue;
    let cell = row.get('Istruzioni di Saso');
    if (!cell || i.instructions.startsWith(cell)) cell = i.instructions;
    else for (const a of Array.isArray(i.amends) ? i.amends : []) if (!cell.includes(a.text)) cell = joinInstr(cell, amendBlock(a.at, a.text));
    cell = cell.slice(0, MAX_TOTAL);
    if (cell !== row.get('Istruzioni di Saso')) data.push({ range: rangeOf(T_INC, colLetter(ic) + row.n), values: [[cell]] });
    instrDone.push([i.id, cell]);
  }
  // c) annullamenti: solo la colonna «Annullato il» della riga dell'incarico
  const cancels = [];
  const ac = I.idx('Annullato il');
  for (const i of mine.filter((i) => i.cancelledAt && !i.out?.cancel)) {
    const row = I.rows.find((r) => r.get('ID incarico') === i.id);
    if (!row) continue; // appena aggiunta: «Annullato il» è già nella riga
    if (!row.get('Annullato il')) data.push({ range: rangeOf(T_INC, colLetter(ac) + row.n), values: [[i.cancelledAt]] });
    cancels.push(i);
  }
  if (data.length) await api(`${SHEETS}/${id}/values:batchUpdate`, { method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data }) });
  for (const [iid, cell] of instrDone) {
    const cur = store.get('incarichi', iid);
    store.patch('incarichi', iid, { instructions: cell, out: { ...(cur.out || {}), instr: true } });
  }
  res.amended = instrDone.length;
  for (const i of done) {
    const cur = store.get('incarichi', i.id);
    store.patch('incarichi', i.id, { out: { ...(cur.out || {}), decision: true } });
    // le decisioni più vecchie sulla stessa riga non vanno più scritte
    for (const o of store.list('incarichi').filter((x) => x.key === i.key && x.id !== i.id && !x.out?.decision)) store.patch('incarichi', o.id, { out: { ...(o.out || {}), decision: true, decisionSkipped: true } });
  }
  for (const i of cancels) {
    const cur = store.get('incarichi', i.id);
    store.patch('incarichi', i.id, { out: { ...(cur.out || {}), cancel: true } });
  }
  res.decisions = data.filter((d) => !d.range.startsWith(rangeOf(T_INC))).length;
  res.cancels = cancels.length;
}

// ---------- Sincronizzazione automatica ----------
// All'apertura, al ritorno in primo piano e ogni 5 minuti finché Regia è aperta, online e collegata.
// Se l'accesso a Google è scaduto non apre finestre da sola: serve un tocco su «Collega Google».
let timer = null;
const canAuto = () => linked() && connected() && !busy && (typeof navigator === 'undefined' || navigator.onLine !== false);
async function autoRun(why) {
  if (!canAuto()) return;
  try {
    await sync({ why });
  } catch {}
}
export function startAuto() {
  if (timer) return;
  // dopo l'unione con l'archivio di un altro dispositivo: incarichi uguali subito uniti, prima ancora di leggere il foglio
  store.onChange((ev) => {
    if (ev?.source === 'sync') dedupe();
  });
  // con l'accesso permanente il permesso arriva da solo: appena c'è, si legge il registro
  GA.onChange(() => {
    emit();
    const l = last();
    if (!l || Date.now() - Date.parse(l.at) > 60000) autoRun('accesso Google rinnovato');
  });
  autoRun('apertura');
  timer = setInterval(() => document.visibilityState !== 'hidden' && autoRun('ogni 5 minuti'), AUTO_MIN * 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const l = last();
    if (!l || Date.now() - Date.parse(l.at) > 60000) autoRun('ritorno in primo piano');
  });
  window.addEventListener('online', () => autoRun('di nuovo online'));
}
