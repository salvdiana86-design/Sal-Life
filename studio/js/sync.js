// Account e sincronizzazione cifrata, compatibili con Netto.
// Stesso account e stessa cifratura di Netto (AES-GCM 256, chiave da PBKDF2 310.000 iterazioni):
// la password non lascia mai il dispositivo e il server vede solo dati cifrati.
// Il gestionale usa un proprio "vault" (app = studio-gestionale) e legge quello di Netto Pro senza modificarlo.
import * as store from './store.js';
import { extract, NETTO_APP } from './netto.js';

const SB_URL = 'https://bfhxwtckgzkrkvxlruyn.supabase.co';
const SB_KEY = 'sb_publishable_aViCJoKX5TYob-WxdfVIiA_R3eaZLoT';
export const APP = 'studio-gestionale';
const META = 'studio-sync';

const enc = new TextEncoder();
const b64 = (buf) => {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(s);
};
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
const normEmail = (e) => String(e || '').trim().toLowerCase();

// ---------- Cifratura (identica a Netto) ----------
export async function authPassword(email, pw) {
  return 'sl1-' + hex(await crypto.subtle.digest('SHA-256', enc.encode(`sal-life-auth|${normEmail(email)}|${pw}`)));
}
export async function deriveKey(email, pw) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(`sal-life-vault|${normEmail(email)}`), iterations: 310000, hash: 'SHA-256' }, base, 256);
  return crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function encrypt(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
  return { ciphertext: b64(ct), iv: b64(iv) };
}
export async function decrypt(key, row) {
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(row.iv) }, key, unb64(row.ciphertext));
    return new TextDecoder().decode(pt);
  } catch {
    throw new Error('Impossibile decifrare: password diversa da quella di Netto, oppure dati danneggiati');
  }
}

// ---------- Stato della sincronizzazione ----------
let sb = null;
let key = null;
let status = { phase: 'off', email: '', lastSync: '', error: '' };
const listeners = new Set();
export const onStatus = (f) => (listeners.add(f), () => listeners.delete(f));
export const getStatus = () => status;
function setStatus(p) {
  status = { ...status, ...p };
  for (const f of listeners) f(status);
}
function meta() {
  try {
    return JSON.parse(localStorage.getItem(META)) || {};
  } catch {
    return {};
  }
}
function setMeta(p) {
  const m = { ...meta(), ...p };
  try {
    localStorage.setItem(META, JSON.stringify(m));
  } catch {}
  return m;
}
export const cloudOn = () => meta().cloud !== false;
export function setCloud(on) {
  setMeta({ cloud: !!on, dirty: true });
  syncNow();
}
export const available = () => typeof window !== 'undefined' && !!window.supabase?.createClient;

function client() {
  if (!sb) {
    if (!available()) throw new Error('Libreria di sincronizzazione non caricata');
    sb = window.supabase.createClient(SB_URL, SB_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'studio-gestionale-auth' },
    });
  }
  return sb;
}
// Sei entrato con il tuo account su questo dispositivo (serve per le funzioni su Supabase)
export const signedIn = () => !!meta().email && available();
// Chiama una funzione Supabase con la sessione dell'utente. Errori con .code (dal corpo della risposta) e .status.
export async function callFunction(name, body, headers = {}) {
  if (!available()) throw Object.assign(new Error('Libreria di sincronizzazione non caricata'), { code: 'no_lib' });
  const { data: sd } = await client().auth.getSession();
  if (!sd?.session) throw Object.assign(new Error('Entra con il tuo account in Impostazioni › Sincronizzazione'), { code: 'no_session' });
  let res;
  try {
    res = await client().functions.invoke(name, { body, headers });
  } catch {
    throw Object.assign(new Error('Supabase non raggiungibile: sei offline?'), { code: 'net' });
  }
  const { data, error } = res;
  if (error) {
    const st = error.context?.status || 0;
    let j = null;
    try {
      j = await error.context?.json?.();
    } catch {}
    const code = j?.error || (st === 404 ? 'missing' : st ? 'http' : 'net');
    const msg = code === 'missing' ? 'La funzione «' + name + '» non è ancora installata su Supabase' : j?.error && j?.message ? j.message : code === 'net' ? 'Supabase non raggiungibile: sei offline?' : 'Errore della funzione ' + name + (st ? ' (' + st + ')' : '');
    throw Object.assign(new Error(msg), { code, status: st });
  }
  return data;
}
async function getKey() {
  if (key) return key;
  const k = await store.kvGet('vaultKey');
  // la chiave è un CryptoKey non esportabile salvato in IndexedDB; qualsiasi altra cosa non è valida
  key = typeof CryptoKey !== 'undefined' && k instanceof CryptoKey ? k : null;
  return key;
}
async function userId() {
  const { data } = await client().auth.getSession();
  return data.session?.user?.id || null;
}

// ---------- Accesso ----------
let pending = null; // credenziali in attesa del codice a due fattori
// Si entra solo con un account Netto già esistente: il gestionale non crea account.
export async function login(email, pw) {
  email = normEmail(email);
  if (!email || !pw) throw new Error('Inserisci email e password');
  const c = client();
  const apw = await authPassword(email, pw);
  const { error } = await c.auth.signInWithPassword({ email, password: apw });
  if (error) throw new Error(/invalid/i.test(error.message) ? 'Email o password non corrette. Sono le stesse di Netto; se non hai un account, tocca "Crea account".' : /confirm/i.test(error.message) ? "Conferma prima l'email: apri il link che ti è arrivato, poi accedi" : error.message);
  const { data: aal } = await c.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
    pending = { email, pw };
    return { needsCode: true };
  }
  await finishLogin(email, pw);
  return { ok: true };
}
// Nuovo account: identico a quello creato da Netto (stesso server, stessa password derivata),
// quindi funziona anche per entrare in Netto. Non legge né scrive dati di Netto.
export async function signup(email, pw, pw2) {
  email = normEmail(email);
  if (!email || !pw) throw new Error('Inserisci email e password');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Email non valida');
  if (pw.length < 8) throw new Error('La password deve avere almeno 8 caratteri');
  if (pw2 !== undefined && pw !== pw2) throw new Error('Le due password non coincidono');
  const c = client();
  const apw = await authPassword(email, pw);
  const { data, error } = await c.auth.signUp({ email, password: apw, options: { emailRedirectTo: location.href.split('#')[0] } });
  if (error) throw new Error(/registered|exists/i.test(error.message) ? 'Esiste già un account con questa email: usa "Accedi"' : /rate limit/i.test(error.message) ? 'Troppe registrazioni in poco tempo: riprova tra un po\'' : /password/i.test(error.message) ? 'Password troppo debole: usane una più lunga' : error.message);
  // con la conferma email attiva, un indirizzo già registrato torna senza identità
  if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) throw new Error('Esiste già un account con questa email: usa "Accedi"');
  if (!data?.session) return { checkEmail: true, email };
  await finishLogin(email, pw);
  return { ok: true };
}

export async function verifyCode(code) {
  const c = client();
  const { data } = await c.auth.mfa.listFactors();
  const f = data?.totp?.find((x) => x.status === 'verified');
  if (!f || !pending) throw new Error('Riprova ad accedere');
  const { data: ch, error: e1 } = await c.auth.mfa.challenge({ factorId: f.id });
  if (e1) throw e1;
  const { error: e2 } = await c.auth.mfa.verify({ factorId: f.id, challengeId: ch.id, code: String(code).trim() });
  if (e2) throw new Error(/invalid/i.test(e2.message) ? 'Codice non valido' : e2.message);
  const p = pending;
  pending = null;
  await finishLogin(p.email, p.pw);
  return { ok: true };
}
async function finishLogin(email, pw) {
  setStatus({ phase: 'syncing', email, error: '' });
  key = await deriveKey(email, pw);
  await store.kvSet('vaultKey', key);
  setMeta({ email, lastSeen: '', dirty: true });
  await syncNow();
  await refreshNetto().catch(() => {});
}
export async function logout() {
  try {
    // solo questo dispositivo e solo il gestionale: le sessioni di Netto restano attive
    await client().auth.signOut({ scope: 'local' });
  } catch {}
  key = null;
  await store.kvDel('vaultKey');
  localStorage.removeItem(META);
  // all'uscita si cancellano anche i permessi Google temporanei salvati sul dispositivo
  for (const k of ['studio-stoken', 'studio-gtoken', 'studio-dtoken', 'studio-gperm']) {
    try {
      localStorage.removeItem(k);
      sessionStorage.removeItem(k);
    } catch {}
  }
  setStatus({ phase: 'off', email: '', lastSync: '', error: '' });
}

// ---------- Sincronizzazione del gestionale ----------
let running = null;
let again = false;
export function syncNow() {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        await syncOnce();
      } while (again);
    } finally {
      running = null;
    }
  })();
  return running;
}

let conflicts = 0;
async function syncOnce() {
  const m = meta();
  const k = await getKey();
  if (!m.email || !k || !available()) return setStatus({ phase: 'off' });
  if (navigator.onLine === false) return setStatus({ phase: 'error', error: 'Sei offline: sincronizzo appena torna la connessione' });
  setStatus({ phase: 'syncing', email: m.email, error: '' });
  try {
    const c = client();
    const uid = await userId();
    if (!uid) return setStatus({ phase: 'error', error: 'Accesso scaduto: accedi di nuovo' });
    const { data: row, error } = await c.from('vaults').select('ciphertext, iv, updated_at').eq('user_id', uid).eq('app', APP).maybeSingle();
    if (error) throw error;
    if (m.cloud === false) return setStatus({ phase: 'local', error: '' });
    if (APP === NETTO_APP || !APP.startsWith('studio-')) throw new Error('Blocco di sicurezza: scrittura non consentita');
    const local = store.snapshot();
    let merged = local;
    let remote = null;
    if (row) {
      remote = JSON.parse(await decrypt(k, row)).state;
      merged = store.merge(local, remote);
      if (!store.sameContent(merged, local)) store.replace(merged, 'sync');
    }
    const needUpload = !row || !store.sameContent(merged, remote);
    const now = new Date().toISOString();
    if (needUpload) {
      // Protezione: il gestionale scrive solo nel proprio vault, mai in quello di Netto
      if (APP === NETTO_APP || !APP.startsWith('studio-')) throw new Error('Scrittura bloccata');
      const body = { ...(await encrypt(k, JSON.stringify({ app: 'studio', version: 1, state: merged }))), salt: 'v2', device: navigator.userAgent.slice(0, 80), updated_at: now };
      let ok;
      if (row) {
        const { data, error: e } = await c.from('vaults').update(body).eq('user_id', uid).eq('app', APP).eq('updated_at', row.updated_at).select('updated_at');
        if (e) throw e;
        ok = (data?.length || 0) > 0;
      } else {
        const { error: e } = await c.from('vaults').insert({ user_id: uid, app: APP, ...body });
        if (e && e.code !== '23505') throw e;
        ok = !e;
      }
      if (!ok) {
        // un altro dispositivo ha salvato nel frattempo: rileggo, unisco e riprovo
        if (++conflicts <= 5) again = true;
        else setStatus({ phase: 'error', error: 'Un altro dispositivo sta sincronizzando: riprovo tra poco' });
        return;
      }
      setMeta({ lastSeen: now, lastSync: now, dirty: false });
    } else {
      setMeta({ lastSeen: row.updated_at, lastSync: now, dirty: false });
    }
    conflicts = 0;
    setStatus({ phase: 'idle', lastSync: now, error: '' });
  } catch (e) {
    const msg = e?.message || String(e);
    let error = msg;
    if (/fetch|network|Failed to/i.test(msg)) error = 'Connessione assente: riprovo più tardi';
    else if (e?.code === '23514' || e?.code === '42501' || /violates|policy|check constraint/i.test(msg)) error = 'Il server di Netto non accetta ancora i dati del gestionale: serve un piccolo aggiornamento lato server. I dati restano salvati su questo dispositivo.';
    setStatus({ phase: 'error', error });
  }
}

// ---------- Lettura di Netto Pro ----------
let netto = null; // { items, piva, fetchedAt, updatedAt, source }
const nettoSubs = new Set();
export const onNetto = (f) => (nettoSubs.add(f), () => nettoSubs.delete(f));
export const getNetto = () => netto;
function setNetto(n) {
  netto = n;
  store.kvSet('nettoCache', n);
  for (const f of nettoSubs) f(n);
}
export async function loadNettoCache() {
  netto = (await store.kvGet('nettoCache')) || null;
  return netto;
}
export async function refreshNetto() {
  const m = meta();
  const k = await getKey();
  if (!m.email || !k) throw new Error('Accedi con il tuo account Netto per leggere i dati di Netto Pro');
  const c = client();
  const uid = await userId();
  if (!uid) throw new Error('Accesso scaduto: accedi di nuovo');
  const { data: row, error } = await c.from('vaults').select('ciphertext, iv, updated_at').eq('user_id', uid).eq('app', NETTO_APP).maybeSingle();
  if (error) throw error;
  if (!row) throw new Error('Netto Pro non ha ancora sincronizzato dati con questo account (attiva la sincronizzazione in Netto Pro → Impostazioni)');
  if (netto?.source === 'cloud' && netto.updatedAt === row.updated_at) {
    setNetto({ ...netto, fetchedAt: new Date().toISOString() });
    return netto;
  }
  const x = extract(JSON.parse(await decrypt(k, row)));
  setNetto({ ...x, source: 'cloud', updatedAt: row.updated_at, fetchedAt: new Date().toISOString() });
  return netto;
}
// Alternativa senza account: file di backup esportato da Netto Pro
export function importNettoFile(text) {
  const x = extract(JSON.parse(text));
  setNetto({ ...x, source: 'file', updatedAt: x.exportedAt, fetchedAt: new Date().toISOString() });
  return netto;
}
export function clearNetto() {
  netto = null;
  store.kvDel('nettoCache');
  for (const f of nettoSubs) f(null);
}

// ---------- Avvio ----------
let started = false;
export async function start() {
  if (started) return;
  started = true;
  await loadNettoCache();
  const m = meta();
  if (!m.email || !available()) return setStatus({ phase: 'off' });
  setStatus({ phase: 'idle', email: m.email, lastSync: m.lastSync || '' });
  const tick = () => {
    if (document.visibilityState === 'visible' && meta().email) {
      syncNow();
      // Netto: al massimo una lettura ogni 2 minuti
      const last = netto?.fetchedAt ? Date.parse(netto.fetchedAt) : 0;
      if (Date.now() - last > 120000) refreshNetto().catch(() => {});
    }
  };
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('online', tick);
  window.addEventListener('focus', tick);
  setInterval(tick, 30000);
  // ogni modifica locale viene caricata dopo una breve pausa
  let t;
  store.onChange((ev) => {
    if (ev.source !== 'local' || !meta().email) return;
    setMeta({ dirty: true });
    clearTimeout(t);
    t = setTimeout(syncNow, 1500);
  });
  tick();
}
