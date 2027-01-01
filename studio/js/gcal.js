// Google Calendar: lettura dei tuoi calendari e scrittura in un calendario dedicato "Regia Pro".
// Il calendario principale non viene mai modificato: il gestionale scrive solo nel calendario che crea lui.
// Accesso con Google Identity Services (nessun server): serve un "ID client OAuth" creato una volta su Google Cloud.
import * as store from './store.js';
import * as U from './util.js';
import { esc } from './util.js';
import * as GA from './gauth.js';

const SCOPES = [
  'https://www.googleapis.com/auth/calendar.app.created', // crea il calendario "Regia Pro" e gestisce solo i suoi eventi
  'https://www.googleapis.com/auth/calendar.events.readonly', // legge gli eventi dei tuoi calendari
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly', // elenco dei calendari da mostrare
].join(' ');
const API = 'https://www.googleapis.com/calendar/v3';
const TZ = 'Europe/Rome';
const TOKEN_KEY = 'studio-gtoken';

let token = null;
let tokenClient = null;
let cache = new Map(); // data → eventi
let fetched = []; // intervalli già letti {from,to,at}
let lastError = '';
let busy = false;
const subs = new Set();
export const onChange = (f) => (subs.add(f), () => subs.delete(f));
const emit = () => subs.forEach((f) => f());

export const cfg = () => store.settings().gcal || {};
export const configured = () => !!cfg().clientId;
export function connected() {
  if (!token) {
    try {
      const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || 'null');
      if (t && t.exp > Date.now() + 60000) token = t;
    } catch {}
  }
  if (token && token.exp > Date.now() + 30000) return true;
  // accesso permanente: permesso di un'ora dato dalla funzione Supabase
  const sh = GA.shared(SCOPES);
  if (sh) token = sh;
  return !!sh;
}
export const error = () => lastError;

export function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => res();
    s.onerror = () => rej(new Error('Impossibile caricare il servizio di accesso Google (sei offline?)'));
    document.head.append(s);
  });
}

// Da chiamare con un tocco dell'utente (il browser apre la finestra di Google)
async function afterToken() {
  lastError = '';
  fetched = [];
  emit();
  try {
    await ensureStudioCalendar();
    schedulePush(100);
  } catch (e) {
    lastError = e.message;
  }
}
export async function connect() {
  const c = cfg();
  if (!c.clientId) throw new Error("Inserisci prima l'ID client OAuth in Impostazioni → Google Calendar");
  if (GA.enabled()) {
    const sh = await GA.refresh(true);
    if (sh && GA.covers(sh, SCOPES)) {
      token = sh;
      await afterToken();
      return true;
    }
  }
  await loadGis();
  return new Promise((res, rej) => {
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: c.clientId,
      scope: SCOPES,
      callback: async (r) => {
        if (r.error) return rej(new Error('Accesso Google non riuscito: ' + r.error));
        token = { access: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 };
        try {
          localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
        } catch {}
        if (!c.consented) store.setSettings({ gcal: { ...cfg(), consented: true } });
        await afterToken();
        res(true);
      },
      error_callback: (e) => rej(new Error(e?.type === 'popup_closed' ? 'Finestra di Google chiusa' : 'Accesso Google non riuscito')),
    });
    tokenClient.requestAccessToken({ prompt: c.consented ? '' : 'consent' });
  });
}
export function resetCache() {
  cache = new Map();
  fetched = [];
  emit();
}
export function disconnect() {
  try {
    // con l'accesso permanente non si revoca qui: revocherebbe anche il permesso di lunga durata
    if (token && !GA.enabled() && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(token.access, () => {});
  } catch {}
  token = null;
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  cache = new Map();
  fetched = [];
  emit();
}

async function api(path, opt = {}, retried = false) {
  if (!connected()) throw new Error('Google Calendar non collegato');
  const r = await fetch(API + path, {
    ...opt,
    headers: { Authorization: 'Bearer ' + token.access, 'Content-Type': 'application/json', ...(opt.headers || {}) },
  });
  if (r.status === 401 && !retried && GA.enabled()) {
    const sh = await GA.refresh(true);
    if (sh && GA.covers(sh, SCOPES)) {
      token = sh;
      return api(path, opt, true);
    }
  }
  if (r.status === 401) {
    token = null;
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    emit();
    throw new Error('Accesso a Google scaduto: tocca “Collega Google”');
  }
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(j.error?.message || 'Errore Google ' + r.status);
    e.status = r.status;
    throw e;
  }
  return j;
}

export async function listCalendars() {
  const j = await api('/users/me/calendarList?minAccessRole=reader&maxResults=100');
  return (j.items || []).map((c) => ({ id: c.id, name: c.summaryOverride || c.summary, primary: !!c.primary, color: c.backgroundColor }));
}

async function ensureStudioCalendar() {
  const c = cfg();
  if (c.calendarId) {
    try {
      await api('/calendars/' + encodeURIComponent(c.calendarId));
      return c.calendarId;
    } catch (e) {
      if (e.status !== 404 && e.status !== 403) throw e;
    }
  }
  const cal = await api('/calendars', { method: 'POST', body: JSON.stringify({ summary: U.APP_NAME, description: `Scadenze, consegne e follow-up scritti dal gestionale ${U.APP_NAME}. Modificali dal gestionale.`, timeZone: TZ }) });
  store.setSettings({ gcal: { ...cfg(), calendarId: cal.id } });
  return cal.id;
}

// ---------- Lettura ----------
function norm(e, calName) {
  const allDay = !!e.start?.date;
  const date = allDay ? e.start.date : U.iso(new Date(e.start.dateTime));
  const d1 = allDay ? null : new Date(e.start.dateTime);
  const d2 = allDay ? null : new Date(e.end?.dateTime || e.start.dateTime);
  const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return { id: e.id, title: e.summary || '(senza titolo)', date, allDay, time: d1 ? hm(d1) : '', endTime: d2 ? hm(d2) : '', link: e.htmlLink, cal: calName };
}
export function eventsFor(from, to) {
  const out = [];
  let d = from;
  while (d <= to) {
    out.push(...(cache.get(d) || []));
    d = U.addDays(d, 1);
  }
  return out.sort((a, b) => (a.allDay ? '' : a.time).localeCompare(b.allDay ? '' : b.time));
}
export async function ensureRange(from, to) {
  if (!connected() || busy) return;
  const now = Date.now();
  if (fetched.some((f) => f.from <= from && f.to >= to && now - f.at < 5 * 60000)) return;
  busy = true;
  try {
    const c = cfg();
    const cals = c.readCals?.length ? c.readCals : ['primary'];
    const names = c.calNames || {};
    const timeMin = new Date(U.parse(from)).toISOString();
    const timeMax = new Date(U.parse(U.addDays(to, 1))).toISOString();
    const res = await Promise.all(
      cals.map((id) =>
        api(`/calendars/${encodeURIComponent(id)}/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}`)
          .then((j) => (j.items || []).filter((e) => e.status !== 'cancelled' && !e.extendedProperties?.private?.studioKey).map((e) => norm(e, names[id] || '')))
          .catch(() => [])
      )
    );
    let d = from;
    while (d <= to) {
      cache.set(d, []);
      d = U.addDays(d, 1);
    }
    for (const e of res.flat()) if (e.date >= from && e.date <= to) cache.get(e.date)?.push(e);
    fetched.push({ from, to, at: now });
    lastError = '';
    emit();
  } catch (e) {
    lastError = e.message;
  } finally {
    busy = false;
  }
}

// ---------- Scrittura nel calendario "Regia Pro" ----------
const toHex = (s) => [...new TextEncoder().encode(s)].map((b) => b.toString(16).padStart(2, '0')).join('');
const evId = (key) => 'st' + toHex(key); // id stabili: due dispositivi non creano doppioni
export function desired() {
  const st = store.state();
  const c = cfg();
  const out = [];
  for (const t of Object.values(st.tasks)) {
    if (t.status === 'fatto' || !t.due || t.gcal === false) continue;
    const p = st.projects[t.project];
    const ev = {
      summary: t.title + (p ? ' · ' + p.name : ''),
      description: [p ? 'Progetto: ' + p.name : '', t.fase ? 'Fase: ' + t.fase : '', t.notes || '', 'Da ' + U.APP_NAME].filter(Boolean).join('\n'),
    };
    if (t.time) {
      const s = new Date(`${t.due}T${t.time}:00`);
      const e = new Date(s.getTime() + (Number(t.est) || 60) * 60000);
      const loc = (d) => `${U.iso(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:00`;
      ev.start = { dateTime: loc(s), timeZone: TZ };
      ev.end = { dateTime: loc(e), timeZone: TZ };
      ev.reminders = { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] };
    } else {
      ev.start = { date: t.due };
      ev.end = { date: U.addDays(t.due, 1) };
    }
    out.push({ key: 't:' + t.id, ev });
  }
  if (c.writeProjects !== false) {
    for (const p of Object.values(st.projects)) {
      if (!p.due || ['completato', 'archiviato'].includes(p.status)) continue;
      out.push({ key: 'p:' + p.id, ev: { summary: 'Consegna: ' + p.name, description: [p.client ? 'Cliente: ' + p.client : '', 'Da ' + U.APP_NAME].filter(Boolean).join('\n'), start: { date: p.due }, end: { date: U.addDays(p.due, 1) } } });
    }
  }
  for (const o of Object.values(st.opps || {})) {
    if (!o.due || !['individuata', 'contatto', 'valutazione', 'preparazione', 'inviata', 'negoziazione'].includes(o.stage)) continue;
    out.push({ key: 'o:' + o.id, ev: { summary: 'Scadenza: ' + o.name, description: [o.ente ? 'Ente: ' + o.ente : '', o.nextAction ? 'Prossima azione: ' + o.nextAction : '', 'Da ' + U.APP_NAME].filter(Boolean).join('\n'), start: { date: o.due }, end: { date: U.addDays(o.due, 1) } } });
  }
  for (const c of Object.values(st.contacts || {})) {
    if (!c.nextFollow) continue;
    out.push({ key: 'c:' + c.id, ev: { summary: 'Follow-up: ' + c.name, description: [c.ref ? 'Referente: ' + c.ref : '', c.phone ? 'Tel. ' + c.phone : '', 'Da ' + U.APP_NAME].filter(Boolean).join('\n'), start: { date: c.nextFollow }, end: { date: U.addDays(c.nextFollow, 1) } } });
  }
  for (const d of out) {
    d.id = evId(d.key);
    d.h = hash(JSON.stringify(d.ev));
    d.ev.extendedProperties = { private: { studioKey: d.key, h: d.h } };
  }
  return out;
}
function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
let pushT = null;
let pushing = false;
export function schedulePush(ms = 3000) {
  clearTimeout(pushT);
  pushT = setTimeout(push, ms);
}
export async function push() {
  const c = cfg();
  if (!connected() || c.write === false || pushing) return;
  pushing = true;
  try {
    const cal = encodeURIComponent(await ensureStudioCalendar());
    const existing = new Map();
    let pageToken = '';
    do {
      const j = await api(`/calendars/${cal}/events?maxResults=2500&showDeleted=false${pageToken ? '&pageToken=' + pageToken : ''}`);
      for (const e of j.items || []) existing.set(e.id, e);
      pageToken = j.nextPageToken || '';
    } while (pageToken);
    const want = desired();
    const wantIds = new Set(want.map((w) => w.id));
    for (const w of want) {
      const ex = existing.get(w.id);
      if (ex && ex.extendedProperties?.private?.h === w.h) continue;
      const body = JSON.stringify({ ...w.ev, id: w.id, status: 'confirmed' });
      if (ex) await api(`/calendars/${cal}/events/${w.id}`, { method: 'PUT', body });
      else {
        try {
          await api(`/calendars/${cal}/events`, { method: 'POST', body });
        } catch (e) {
          if (e.status === 409) await api(`/calendars/${cal}/events/${w.id}`, { method: 'PUT', body });
          else throw e;
        }
      }
    }
    for (const [id, e] of existing) {
      if (e.extendedProperties?.private?.studioKey && !wantIds.has(id)) await api(`/calendars/${cal}/events/${id}`, { method: 'DELETE' }).catch(() => {});
    }
    lastError = '';
    store.setSettings({ gcal: { ...cfg(), lastPush: new Date().toISOString() } });
  } catch (e) {
    lastError = e.message;
  } finally {
    pushing = false;
    emit();
  }
}

export function init() {
  // accesso permanente: quando arriva un permesso nuovo lo si usa; se prima non eri collegato si riparte come dopo un collegamento
  GA.onChange(() => {
    const sh = GA.shared(SCOPES);
    const was = !!token && token.exp > Date.now() + 30000;
    if (sh && token?.access !== sh.access) {
      token = sh;
      if (!was) return afterToken();
    }
    emit();
  });
  store.onChange((ev) => {
    if (['tasks', 'projects', 'opps', 'contacts', '*'].includes(ev.coll)) if (connected()) schedulePush();
  });
}

// Piccolo indicatore per le viste calendario
export function statusChip() {
  if (!configured()) return '';
  if (connected()) return `<span class="pill ok" data-tip="Google Calendar collegato${lastError ? '\n' + esc(lastError) : ''}">Google ✓</span>`;
  return `<button class="btn sm" data-gconnect>Collega Google</button>`;
}
