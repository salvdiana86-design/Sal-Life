// @ts-nocheck — JavaScript semplice, senza tipi: così si pubblica anche dall’editor di Supabase
// Regia Pro · funzione Supabase «google-auth» — accesso Google permanente.
//
// Cosa fa: conserva cifrato il permesso Google di lunga durata (refresh token) e dà a Regia,
// quando lo chiede, un permesso nuovo di un'ora. Così Regia non deve più chiederti «Collega Google».
//  - exchange: riceve il codice della finestra di Google, lo scambia e salva il refresh token cifrato
//  - token:    restituisce un permesso di un'ora (il refresh token non esce mai da qui)
//  - status:   dice se l'accesso permanente è attivo
//  - unlink:   revoca il permesso presso Google e cancella la riga
//
// Sicurezza
//  - Solo utenti Supabase autenticati (token della sessione di Regia), ognuno con la sua riga.
//  - Solo dal sito di Regia (ALLOWED_ORIGINS). Facoltativo: ALLOWED_EMAILS per limitare gli account.
//  - Refresh token cifrato con AES-GCM 256; chiave derivata (HKDF) da TOKEN_ENC_KEY se c'è,
//    altrimenti dalla chiave di servizio di Supabase, e legata all'id dell'utente.
//  - Tabella regia_google_tokens con RLS attiva e nessuna policy: la leggono solo le funzioni.
//  - Nessuna API a pagamento: solo gli endpoint OAuth di Google. Nessun dato di Netto.
//
// Segreti da impostare (Supabase › Edge Functions › Secrets): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET.
// Facoltativi: ALLOWED_ORIGINS (predefinito https://salvdiana86-design.github.io), ALLOWED_EMAILS, TOKEN_ENC_KEY.
// Forniti da Supabase: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY.

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const TABLE = 'regia_google_tokens';
const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function aesKey(env, userId) {
  const secret = env.TOKEN_ENC_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('regia-google-auth/1'), info: enc.encode('refresh:' + userId) },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}
export async function seal(env, userId, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await aesKey(env, userId);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(userId) }, k, enc.encode(text));
  return { refresh_enc: b64(ct), iv: b64(iv) };
}
export async function open(env, userId, row) {
  const k = await aesKey(env, userId);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(row.iv), additionalData: enc.encode(userId) }, k, unb64(row.refresh_enc));
  return dec.decode(pt);
}

export async function handler(req, env, f = fetch) {
  const origins = String(env.ALLOWED_ORIGINS || 'https://salvdiana86-design.github.io')
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);
  const origin = req.headers.get('origin') || '';
  const cors = {
    'Access-Control-Allow-Origin': origins.includes(origin) ? origin : origins[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-requested-with',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  const out = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return out(405, { error: 'method', message: 'Solo POST' });
  if (!origins.includes(origin)) return out(403, { error: 'origin', message: 'Richiesta non ammessa da questo sito' });
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return out(500, { error: 'config', message: 'Nella funzione mancano i segreti GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET' });
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return out(500, { error: 'config', message: 'Variabili di Supabase non disponibili nella funzione' });

  // ---- utente della sessione di Regia ----
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return out(401, { error: 'auth', message: 'Accesso a Supabase mancante' });
  let user = null;
  try {
    const ur = await f(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + jwt } });
    if (ur.ok) user = await ur.json();
  } catch {}
  if (!user?.id) return out(401, { error: 'auth', message: 'Sessione non valida: entra di nuovo con il tuo account' });
  const allowed = String(env.ALLOWED_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (allowed.length && !allowed.includes(String(user.email || '').toLowerCase())) return out(403, { error: 'user', message: 'Account non abilitato' });

  // ---- tabella (solo con la chiave di servizio) ----
  const rest = `${env.SUPABASE_URL}/rest/v1/${TABLE}`;
  const sh = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' };
  const uid = encodeURIComponent(user.id);
  const getRow = async () => {
    const r = await f(`${rest}?user_id=eq.${uid}&select=*`, { headers: sh });
    if (!r.ok) throw new Error('db ' + r.status);
    const a = await r.json();
    return a[0] || null;
  };
  const putRow = async (row) => {
    const r = await f(`${rest}?on_conflict=user_id`, { method: 'POST', headers: { ...sh, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
    if (!r.ok) throw new Error('db ' + r.status);
  };
  const patchRow = async (patch) => {
    await f(`${rest}?user_id=eq.${uid}`, { method: 'PATCH', headers: { ...sh, Prefer: 'return=minimal' }, body: JSON.stringify(patch) }).catch(() => {});
  };
  const delRow = async () => {
    await f(`${rest}?user_id=eq.${uid}`, { method: 'DELETE', headers: { ...sh, Prefer: 'return=minimal' } }).catch(() => {});
  };
  const google = async (params) => {
    const r = await f(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...params }).toString() });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, j };
  };

  let body = {};
  try {
    body = await req.json();
  } catch {}
  const action = String(body?.action || '');
  const now = new Date().toISOString();

  try {
    if (action === 'exchange') {
      // protezione CSRF chiesta da Google per i codici ottenuti in modalità popup
      if ((req.headers.get('x-requested-with') || '').toLowerCase() !== 'xmlhttprequest') return out(400, { error: 'csrf', message: 'Richiesta non valida' });
      const code = String(body.code || '');
      if (!code || code.length > 2048) return out(400, { error: 'code', message: 'Codice di Google mancante' });
      let g = await google({ code, grant_type: 'authorization_code', redirect_uri: 'postmessage' });
      if (!g.ok && g.j.error === 'redirect_uri_mismatch') g = await google({ code, grant_type: 'authorization_code', redirect_uri: origin });
      if (!g.ok || !g.j.access_token) return out(400, { error: 'google', message: 'Google non ha accettato il codice: riprova' + (g.j.error ? ` (${g.j.error})` : '') });
      const scope = String(g.j.scope || '');
      let permanent = false;
      if (g.j.refresh_token) {
        await putRow({ user_id: user.id, ...(await seal(env, user.id, g.j.refresh_token)), scope, created_at: now, updated_at: now, last_used_at: now });
        permanent = true;
      } else {
        // Google dà il refresh token solo al primo consenso: se c'è già una riga valida la si tiene
        const row = await getRow();
        if (row) {
          await patchRow({ scope, updated_at: now });
          permanent = true;
        }
      }
      return out(200, { access_token: g.j.access_token, expires_in: g.j.expires_in || 3600, scope, permanent });
    }

    if (action === 'token') {
      const row = await getRow();
      if (!row) return out(404, { error: 'not_linked', message: 'Accesso permanente non attivo' });
      let refresh;
      try {
        refresh = await open(env, user.id, row);
      } catch {
        await delRow();
        return out(409, { error: 'reset', message: 'Permesso salvato non leggibile: riattiva l’accesso permanente' });
      }
      const g = await google({ refresh_token: refresh, grant_type: 'refresh_token' });
      if (!g.ok) {
        if (g.j.error === 'invalid_grant') {
          await delRow();
          return out(401, { error: 'revoked', message: 'Google ha revocato l’accesso permanente: riattivalo in Impostazioni › Google' });
        }
        return out(502, { error: 'google', message: 'Google non risponde: riprova tra poco' + (g.j.error ? ` (${g.j.error})` : '') });
      }
      const patch = { last_used_at: now };
      if (g.j.scope && g.j.scope !== row.scope) patch.scope = g.j.scope;
      if (g.j.refresh_token) Object.assign(patch, await seal(env, user.id, g.j.refresh_token), { updated_at: now });
      await patchRow(patch);
      return out(200, { access_token: g.j.access_token, expires_in: g.j.expires_in || 3600, scope: g.j.scope || row.scope || '' });
    }

    if (action === 'status') {
      const row = await getRow();
      return out(200, row ? { linked: true, scope: row.scope, since: row.created_at, lastUsed: row.last_used_at } : { linked: false });
    }

    if (action === 'unlink') {
      const row = await getRow();
      if (!row) return out(404, { error: 'not_linked', message: 'Accesso permanente già disattivato' });
      try {
        const refresh = await open(env, user.id, row);
        await f(REVOKE_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: refresh }).toString() });
      } catch {}
      await delRow();
      return out(200, { ok: true });
    }

    return out(400, { error: 'action', message: 'Azione sconosciuta' });
  } catch (e) {
    return out(500, { error: 'server', message: 'Errore della funzione: controlla che la tabella ' + TABLE + ' esista' });
  }
}

// In Supabase (Deno) la funzione parte da qui; nei test si importa solo handler.
if (typeof Deno !== 'undefined' && Deno.serve) Deno.serve((req) => handler(req, Deno.env.toObject()));
