// Archivio locale dei dati (IndexedDB) con eventi di modifica.
// Ogni record ha id, c (creato) e u (ultima modifica, ms): servono alla sincronizzazione.
import { uid, DEFAULT_CATS } from './util.js';

export const COLLS = ['projects', 'tasks', 'moves', 'time', 'links', 'contacts', 'opps', 'goals', 'entities', 'proposals', 'incarichi'];
const DB_NAME = 'studio-gestionale';
const KEY = 'state';

export function emptyState() {
  return {
    v: 1,
    projects: {},
    tasks: {},
    moves: {},
    time: {},
    links: {}, // abbinamenti dei movimenti di Netto Pro: id Netto → { project, area, ignore }
    contacts: {}, // CRM: clienti, enti, imprese, professionisti, partner
    opps: {}, // opportunità, bandi e gare
    goals: {}, // obiettivi mensili, trimestrali e annuali
    entities: {}, // chi firma, incassa e paga: Salvatore, DIANICA S.r.l., DOMOTEK S.r.l., NEEDLE APS…
    proposals: {}, // proposte di ATLAS in attesa di approvazione
    incarichi: {}, // lavori affidati ad ATLAS: copia locale delle righe della scheda Incarichi
    settings: {
      u: 0,
      weeklyHours: 40,
      targetNet: 3000,
      split: { needle: 50, domotek: 15, dianica: 35 },
      areas: [],
      cats: DEFAULT_CATS.slice(),
      clientRules: {}, // cliente normalizzato → { area, project }
      timer: null,
      tax: null, // parametri fiscali: null = non impostati (nessuna aliquota inventata)
      strategy: 'Ridurre progressivamente il coinvolgimento operativo in DOMOTEK, restando consulente tecnico esterno, e far crescere NEEDLE e DIANICA (architettura).',
    },
    deleted: {},
  };
}

// ---------- IndexedDB minimale (con ripiego su localStorage) ----------
let idb = null;
function openDb() {
  return new Promise((res, rej) => {
    if (!('indexedDB' in self)) return rej(new Error('no idb'));
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function kvGet(key) {
  try {
    idb = idb || (await openDb());
    return await new Promise((res, rej) => {
      const q = idb.transaction('kv').objectStore('kv').get(key);
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
  } catch {
    try {
      const v = localStorage.getItem(DB_NAME + ':' + key);
      return v ? JSON.parse(v) : undefined;
    } catch {
      return undefined;
    }
  }
}
export async function kvSet(key, val) {
  try {
    idb = idb || (await openDb());
    await new Promise((res, rej) => {
      const t = idb.transaction('kv', 'readwrite');
      t.objectStore('kv').put(val, key);
      t.oncomplete = res;
      t.onerror = () => rej(t.error);
    });
  } catch {
    try {
      localStorage.setItem(DB_NAME + ':' + key, JSON.stringify(val));
    } catch {}
  }
}
export async function kvDel(key) {
  try {
    idb = idb || (await openDb());
    await new Promise((res) => {
      const t = idb.transaction('kv', 'readwrite');
      t.objectStore('kv').delete(key);
      t.oncomplete = res;
      t.onerror = res;
    });
  } catch {}
  try {
    localStorage.removeItem(DB_NAME + ':' + key);
  } catch {}
}

// ---------- Stato in memoria ----------
let S = emptyState();
const subs = new Set();
let saveTimer = null;
let saving = Promise.resolve();

function normalize(s) {
  const e = emptyState();
  const out = { ...e, ...(s || {}) };
  for (const c of COLLS) out[c] = { ...(s?.[c] || {}) };
  out.settings = { ...e.settings, ...(s?.settings || {}) };
  out.settings.split = { ...e.settings.split, ...(s?.settings?.split || {}) };
  if (!Array.isArray(out.settings.cats) || !out.settings.cats.length) out.settings.cats = DEFAULT_CATS.slice();
  out.deleted = { ...(s?.deleted || {}) };
  return out;
}

export async function init() {
  S = normalize(await kvGet(KEY));
  return S;
}
export const state = () => S;
export const list = (coll) => Object.values(S[coll]);
export const get = (coll, id) => (id ? S[coll][id] : undefined);
export const settings = () => S.settings;

export function onChange(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}
function emit(ev) {
  for (const f of subs) {
    try {
      f(ev);
    } catch (e) {
      console.error(e);
    }
  }
}
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saving = saving.then(() => kvSet(KEY, S));
  }, 250);
}
export function flush() {
  clearTimeout(saveTimer);
  saving = saving.then(() => kvSet(KEY, S));
  return saving;
}

// Il tempo di modifica cresce sempre, anche con due salvataggi nello stesso millisecondo
let lastU = 0;
function stamp() {
  const n = Date.now();
  lastU = n > lastU ? n : lastU + 1;
  return lastU;
}

export function put(coll, rec) {
  const id = rec.id || uid();
  const prev = S[coll][id];
  const now = stamp();
  const next = { ...(prev || {}), ...rec, id, c: prev?.c || rec.c || now, u: now };
  S[coll][id] = next;
  delete S.deleted[coll + ':' + id];
  persist();
  emit({ coll, id, source: 'local', created: !prev });
  return next;
}
export function patch(coll, id, fields) {
  if (!S[coll][id]) return null;
  return put(coll, { ...fields, id });
}
export function remove(coll, id) {
  if (!S[coll][id]) return;
  delete S[coll][id];
  S.deleted[coll + ':' + id] = stamp();
  persist();
  emit({ coll, id, source: 'local', removed: true });
}
export function removeMany(pairs) {
  for (const [coll, id] of pairs) {
    if (!S[coll][id]) continue;
    delete S[coll][id];
    S.deleted[coll + ':' + id] = stamp();
  }
  persist();
  emit({ coll: '*', source: 'local', removed: true });
}
export function setSettings(p) {
  S.settings = { ...S.settings, ...p, u: stamp() };
  persist();
  emit({ coll: 'settings', source: 'local' });
}
// Sostituisce tutto lo stato (sincronizzazione o ripristino)
export function replace(next, source = 'sync') {
  S = normalize(next);
  persist();
  emit({ coll: '*', source });
}
export function snapshot() {
  return JSON.parse(JSON.stringify(S));
}

// ---------- Unione di due versioni (per la sincronizzazione) ----------
// Vince la modifica più recente di ogni singolo record; le cancellazioni viaggiano come "lapidi".
const TOMB_DAYS = 365;
// Incarichi: se due dispositivi hanno integrato le istruzioni dello stesso incarico, vince la versione
// più recente ma le integrazioni dell'altra non si perdono (stesso formato di registro.js › amendBlock).
const fmtAt = (at) => (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(at || '') ? `${at.slice(8, 10)}/${at.slice(5, 7)}/${at.slice(0, 4)} ${at.slice(11, 16)}` : at || '');
function mergeInc(x, y, win) {
  const uniq = (arr, k) => [...new Map(arr.map((e) => [k(e), e])).values()];
  const amends = uniq([...(x.amends || []), ...(y.amends || [])], (e) => `${e.at}|${e.text}`).sort((p, q) => (p.at < q.at ? -1 : p.at > q.at ? 1 : 0));
  const log = uniq([...(x.log || []), ...(y.log || [])], (e) => `${e.at}|${e.type}|${e.ref || ''}`)
    .sort((p, q) => (p.at < q.at ? -1 : p.at > q.at ? 1 : 0))
    .slice(-100);
  if (amends.length === (win.amends || []).length && log.length === (win.log || []).length) return win;
  let instructions = win.instructions || '';
  for (const e of amends) if (!instructions.includes(e.text)) instructions = (instructions ? instructions + '\n\n' : '') + `— Integrazione del ${fmtAt(e.at)}: ${e.text}`;
  const out = { ...(win.out || {}) };
  if (instructions !== (win.instructions || '') && out.row) out.instr = false;
  return { ...win, instructions: instructions.slice(0, 4000), ...(amends.length ? { amends: amends.slice(-50) } : {}), ...(log.length ? { log } : {}), out };
}
export function merge(a, b) {
  a = normalize(a);
  b = normalize(b);
  const out = emptyState();
  const deleted = { ...a.deleted };
  for (const [k, t] of Object.entries(b.deleted)) deleted[k] = Math.max(deleted[k] || 0, t);
  const cutoff = Date.now() - TOMB_DAYS * 86400000;
  for (const k of Object.keys(deleted)) if (deleted[k] < cutoff) delete deleted[k];
  for (const c of COLLS) {
    const ids = new Set([...Object.keys(a[c]), ...Object.keys(b[c])]);
    for (const id of ids) {
      const x = a[c][id];
      const y = b[c][id];
      let win = !x ? y : !y ? x : (y.u || 0) > (x.u || 0) ? y : x;
      if (c === 'incarichi' && x && y) win = mergeInc(x, y, win);
      const del = deleted[c + ':' + id];
      if (del && del >= (win.u || 0)) continue;
      out[c][id] = win;
    }
  }
  out.settings = (b.settings.u || 0) > (a.settings.u || 0) ? b.settings : a.settings;
  out.deleted = deleted;
  return out;
}

// Confronto rapido del contenuto (per capire se serve caricare nel cloud)
export function sameContent(a, b) {
  return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
}
