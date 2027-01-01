// Accesso Google permanente (facoltativo).
// Senza server Google dà a un'app web un permesso di un'ora che non si rinnova da solo: da qui il
// «Collega Google» a ogni apertura. Con la funzione Supabase «google-auth» ti colleghi una volta sola:
// la funzione conserva cifrato il permesso di lunga durata (refresh token) e dà a Regia, quando serve,
// un permesso nuovo di un'ora per Calendar, Drive e il registro di ATLAS. Nessuna finestra, nessun tocco.
// Il permesso di lunga durata non arriva mai sul dispositivo; qui resta solo quello di un'ora.
// Se la funzione non c'è o l'accesso viene revocato, Regia torna all'accesso classico.
import * as store from './store.js';
import * as S from './sync.js';

export const SCOPES = [
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.events.readonly',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
].join(' ');
const FN = 'google-auth';
export const KEY = 'studio-gperm';
const EARLY = 10 * 60000; // rinnovo 10 minuti prima della scadenza

let tok = null;
let inflight = null;
let lastError = '';
let timer = null;
const subs = new Set();
export const onChange = (f) => (subs.add(f), () => subs.delete(f));
const emit = () => subs.forEach((f) => f());
export const error = () => lastError;

const gcfg = () => store.settings().gcal || {};
export const enabled = () => !!gcfg().serverAuth && S.signedIn();
export const info = () => gcfg().serverAuthInfo || null;

function read() {
  if (!tok) {
    try {
      tok = JSON.parse(localStorage.getItem(KEY) || 'null');
    } catch {
      tok = null;
    }
  }
  return tok;
}
export function covers(t, scope) {
  const have = new Set(String(t?.scope || '').split(/\s+/));
  return String(scope || '')
    .split(/\s+/)
    .filter(Boolean)
    .every((s) => have.has(s));
}
// Permesso di un'ora già pronto (sincrono): null se manca, scade entro un minuto o non copre i permessi chiesti
export function shared(scope) {
  if (!enabled()) return null;
  const t = read();
  if (!t || !t.access || !(t.exp > Date.now() + 60000)) return null;
  return covers(t, scope) ? t : null;
}
function save(r) {
  tok = { access: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000, scope: String(r.scope || '') };
  try {
    localStorage.setItem(KEY, JSON.stringify(tok));
  } catch {}
}
export function clear() {
  tok = null;
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
function setInfo(patch) {
  store.setSettings({ gcal: { ...gcfg(), ...patch } });
}

// Chiede alla funzione un permesso nuovo. Non apre mai finestre.
export function refresh(force = false) {
  if (!enabled()) return Promise.resolve(null);
  const t = read();
  if (!force && t && t.exp > Date.now() + EARLY) return Promise.resolve(t);
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const r = await S.callFunction(FN, { action: 'token' });
      if (!r?.access_token) throw new Error('Risposta senza permesso');
      save(r);
      lastError = '';
      return tok;
    } catch (e) {
      lastError = e.message;
      if (e.code === 'not_linked' || e.code === 'revoked' || e.code === 'reset') {
        // il permesso di lunga durata non c'è più: si torna all'accesso classico
        clear();
        setInfo({ serverAuth: false, serverAuthInfo: { ...(info() || {}), endedAt: new Date().toISOString(), why: e.code } });
      }
      return null;
    } finally {
      inflight = null;
      emit();
    }
  })();
  return inflight;
}

function loadGis() {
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

// Da chiamare con un tocco: una sola finestra di Google, poi mai più.
export async function link() {
  const c = gcfg();
  if (!c.clientId) throw new Error('Prima inserisci l’ID client di Google in Impostazioni › Google');
  if (!S.signedIn()) throw new Error('Per l’accesso permanente entra prima con il tuo account in Impostazioni › Sincronizzazione');
  await loadGis();
  const code = await new Promise((res, rej) => {
    const cc = window.google.accounts.oauth2.initCodeClient({
      client_id: c.clientId,
      scope: SCOPES,
      ux_mode: 'popup',
      callback: (r) => (r.error ? rej(new Error('Accesso Google non riuscito: ' + r.error)) : res(r.code)),
      error_callback: (e) => rej(new Error(e?.type === 'popup_closed' ? 'Finestra di Google chiusa' : e?.type === 'popup_failed_to_open' ? 'Il browser ha bloccato la finestra di Google: consenti i popup e riprova' : 'Accesso Google non riuscito')),
    });
    cc.requestCode();
  });
  // X-Requested-With: protezione chiesta da Google per lo scambio del codice in modalità popup
  const r = await S.callFunction(FN, { action: 'exchange', code }, { 'X-Requested-With': 'XmlHttpRequest' });
  if (!r?.access_token) throw new Error('Google non ha restituito il permesso');
  if (!r.permanent) {
    const e = new Error('Google non ha dato il permesso di lunga durata: rimuovi «Regia Pro» da myaccount.google.com › Sicurezza › App di terze parti e riprova');
    e.code = 'no_refresh';
    throw e;
  }
  save(r);
  lastError = '';
  setInfo({ serverAuth: true, serverAuthInfo: { since: new Date().toISOString(), scope: r.scope || '' } });
  emit();
  return tok;
}

// Revoca il permesso presso Google e lo cancella da Supabase
export async function unlink() {
  let err = null;
  try {
    await S.callFunction(FN, { action: 'unlink' });
  } catch (e) {
    err = e;
  }
  clear();
  setInfo({ serverAuth: false, serverAuthInfo: null });
  emit();
  if (err && err.code !== 'not_linked') throw err;
}

export async function status() {
  return S.callFunction(FN, { action: 'status' });
}

// Rinnovo automatico: all'avvio, al ritorno in primo piano e prima della scadenza
export function start() {
  if (timer) return;
  const tick = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (enabled()) refresh();
  };
  tick();
  timer = setInterval(tick, 5 * 60000);
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('online', tick);
  window.addEventListener('focus', tick);
}
