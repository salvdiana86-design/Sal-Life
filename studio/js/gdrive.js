// Google Drive: i file dei progetti, in "Regia Pro / AREA / Progetto" sul tuo Drive.
// Permessi richiesti:
//  - drive.file: crea cartelle e carica file (può modificare solo ciò che crea il gestionale)
//  - drive.metadata.readonly: elenca i file presenti nella cartella del progetto, anche quelli messi da Drive
// Nessun server: stesso "ID client OAuth" di Google Calendar (Impostazioni → Google).
import * as store from './store.js';
import * as U from './util.js';
import { loadGis, cfg } from './gcal.js';
import * as GA from './gauth.js';

const SCOPES = ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/drive.metadata.readonly'].join(' ');
const API = 'https://www.googleapis.com/drive/v3';
const UP = 'https://www.googleapis.com/upload/drive/v3';
const TOKEN_KEY = 'studio-dtoken';
const FOLDER = 'application/vnd.google-apps.folder';
const FILE_FIELDS = 'id,name,mimeType,size,modifiedTime,webViewLink,iconLink,lastModifyingUser(displayName)';

let token = null;
let lastError = '';
const subs = new Set();
export const onChange = (f) => (subs.add(f), () => subs.delete(f));
const emit = () => subs.forEach((f) => f());
export const error = () => lastError;
export const configured = () => !!cfg().clientId;

export function connected() {
  if (!token) {
    try {
      const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || 'null');
      if (t && t.exp > Date.now() + 60000) token = t;
    } catch {}
  }
  if (token && token.exp > Date.now() + 30000) return true;
  const sh = GA.shared(SCOPES);
  if (sh) token = sh;
  return !!sh;
}
GA.onChange(() => emit());

// Da chiamare con un tocco (il browser apre la finestra di Google)
export async function connect() {
  const c = cfg();
  if (!c.clientId) throw new Error("Prima inserisci l'ID client di Google in Impostazioni → Google");
  if (GA.enabled()) {
    const sh = await GA.refresh(true);
    if (sh && GA.covers(sh, SCOPES)) {
      token = sh;
      lastError = '';
      emit();
      return true;
    }
  }
  await loadGis();
  return new Promise((res, rej) => {
    const tc = window.google.accounts.oauth2.initTokenClient({
      client_id: c.clientId,
      scope: SCOPES,
      callback: (r) => {
        if (r.error) return rej(new Error('Accesso a Google Drive non riuscito: ' + r.error));
        if (window.google.accounts.oauth2.hasGrantedAllScopes && !window.google.accounts.oauth2.hasGrantedAllScopes(r, ...SCOPES.split(' '))) return rej(new Error('Per usare i file serve concedere entrambi i permessi di Drive'));
        token = { access: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 };
        try {
          localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
        } catch {}
        lastError = '';
        if (!c.driveConsented) store.setSettings({ gcal: { ...cfg(), driveConsented: true } });
        emit();
        res(true);
      },
      error_callback: (e) => rej(new Error(e?.type === 'popup_closed' ? 'Finestra di Google chiusa' : e?.type === 'popup_failed_to_open' ? 'Il browser ha bloccato la finestra di Google: consenti i popup e riprova' : 'Accesso a Google Drive non riuscito')),
    });
    tc.requestAccessToken({ prompt: c.driveConsented ? '' : 'consent' });
  });
}
export function disconnect() {
  try {
    if (token && !GA.enabled() && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(token.access, () => {});
  } catch {}
  token = null;
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  emit();
}
function expired() {
  token = null;
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  emit();
  return new Error('Accesso a Google Drive scaduto: tocca “Collega Google Drive”');
}

async function api(path, opt = {}) {
  if (!connected()) throw new Error('Google Drive non collegato');
  const r = await fetch(API + path, { ...opt, headers: { Authorization: 'Bearer ' + token.access, 'Content-Type': 'application/json', ...(opt.headers || {}) } });
  if (r.status === 401) throw expired();
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(j.error?.message || 'Errore Google Drive ' + r.status);
    e.status = r.status;
    throw e;
  }
  return j;
}
const q = (o) => new URLSearchParams(o).toString();

// Cartella esistente e non nel cestino? (null se è stata cancellata)
async function folderInfo(id) {
  if (!id) return null;
  try {
    const f = await api(`/files/${encodeURIComponent(id)}?${q({ fields: 'id,name,parents,trashed,webViewLink' })}`);
    return f && !f.trashed ? f : null;
  } catch (e) {
    if (e.status === 404 || e.status === 403) return null;
    throw e;
  }
}
async function createFolder(name, parent) {
  return api(`/files?${q({ fields: 'id,name,webViewLink' })}`, { method: 'POST', body: JSON.stringify({ name, mimeType: FOLDER, ...(parent ? { parents: [parent] } : {}) }) });
}
const cleanName = (s) => String(s || '').replace(/[\\/]/g, '-').trim() || 'Senza nome';

// Cartella del progetto: Regia Pro / AREA / Progetto. Se manca la crea; se hai rinominato il
// progetto o cambiato area, rinomina o sposta la cartella.
export async function projectFolder(projectId) {
  const p = store.get('projects', projectId);
  if (!p) throw new Error('Progetto non trovato');
  const s = store.settings();
  const gd = { root: '', rootLink: '', areas: {}, ...(s.gdrive || {}) };
  let changed = false;
  let root = await folderInfo(gd.root);
  if (!root) {
    root = await createFolder(U.APP_NAME);
    gd.root = root.id;
    gd.rootLink = root.webViewLink;
    gd.areas = {};
    changed = true;
  }
  const areaKey = p.area || '_';
  const areaName = cleanName(U.AREAS[p.area]?.name || 'Senza area');
  let area = await folderInfo(gd.areas[areaKey]);
  if (!area) {
    area = await createFolder(areaName, gd.root);
    gd.areas = { ...gd.areas, [areaKey]: area.id };
    changed = true;
  }
  if (changed) store.setSettings({ gdrive: gd });
  const name = cleanName(p.name);
  let f = await folderInfo(p.drive?.folder);
  if (!f) {
    f = await createFolder(name, area.id);
  } else {
    const patch = {};
    let path = `/files/${encodeURIComponent(f.id)}?${q({ fields: 'id,name,webViewLink' })}`;
    if (f.name !== name) patch.name = name;
    if (!(f.parents || []).includes(area.id)) path += '&' + q({ addParents: area.id, removeParents: (f.parents || []).join(',') });
    if (patch.name || path.includes('addParents')) f = await api(path, { method: 'PATCH', body: JSON.stringify(patch) });
  }
  if (p.drive?.folder !== f.id || p.drive?.link !== f.webViewLink) store.patch('projects', p.id, { drive: { folder: f.id, link: f.webViewLink } });
  return { folder: f.id, link: f.webViewLink };
}

// Elenco dei file nella cartella del progetto (anche quelli aggiunti direttamente su Drive)
const CK = (pid) => 'studio-dfiles-' + pid;
export function cached(pid) {
  try {
    return JSON.parse(localStorage.getItem(CK(pid)) || 'null');
  } catch {
    return null;
  }
}
export async function listFiles(pid) {
  const p = store.get('projects', pid);
  if (!p?.drive?.folder) return { at: Date.now(), files: [] };
  const files = [];
  let pageToken = '';
  do {
    const r = await api(`/files?${q({ q: `'${p.drive.folder}' in parents and trashed=false`, fields: `nextPageToken,files(${FILE_FIELDS})`, orderBy: 'folder,modifiedTime desc', pageSize: '200', ...(pageToken ? { pageToken } : {}) })}`);
    files.push(...(r.files || []));
    pageToken = r.nextPageToken || '';
  } while (pageToken && files.length < 1000);
  const out = { at: Date.now(), files };
  try {
    localStorage.setItem(CK(pid), JSON.stringify(out));
  } catch {}
  return out;
}

// Caricamento di un file nella cartella, con avanzamento (0…1)
const SMALL = 5 * 1024 * 1024;
function xhr(method, url, body, headers, onProgress) {
  return new Promise((res, rej) => {
    const x = new XMLHttpRequest();
    x.open(method, url);
    x.setRequestHeader('Authorization', 'Bearer ' + token.access);
    for (const [k, v] of Object.entries(headers || {})) x.setRequestHeader(k, v);
    if (onProgress) x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => {
      if (x.status === 401) return rej(expired());
      let j = {};
      try {
        j = JSON.parse(x.responseText || '{}');
      } catch {}
      if (x.status >= 200 && x.status < 300) res(j);
      else rej(new Error(j.error?.message || 'Caricamento non riuscito (' + x.status + ')'));
    };
    x.onerror = () => rej(new Error('Connessione interrotta durante il caricamento'));
    x.send(body);
  });
}
export async function upload(file, folderId, onProgress) {
  if (!connected()) throw new Error('Google Drive non collegato');
  const type = file.type || 'application/octet-stream';
  const meta = { name: file.name || 'file', parents: [folderId] };
  const fields = q({ fields: FILE_FIELDS });
  if (file.size > SMALL) {
    // caricamento "riprendibile" per i file grandi
    const r = await fetch(`${UP}/files?uploadType=resumable&${fields}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token.access, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(file.size) },
      body: JSON.stringify(meta),
    });
    if (r.status === 401) throw expired();
    const loc = r.headers.get('Location');
    if (r.ok && loc) return xhr('PUT', loc, file, { 'Content-Type': type }, onProgress);
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      throw new Error(j.error?.message || 'Caricamento non riuscito (' + r.status + ')');
    }
  }
  const b = 'regia' + Math.random().toString(36).slice(2);
  const body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n`, file, `\r\n--${b}--`]);
  return xhr('POST', `${UP}/files?uploadType=multipart&${fields}`, body, { 'Content-Type': 'multipart/related; boundary=' + b }, onProgress);
}

// Etichetta del tipo di file
export function kindOf(f) {
  const m = f.mimeType || '';
  const ext = (f.name || '').split('.').pop().toLowerCase();
  if (m === FOLDER) return 'Cartella';
  if (m === 'application/pdf' || ext === 'pdf') return 'PDF';
  if (m.startsWith('image/')) return 'Immagine';
  if (['dwg', 'dxf', 'pln', 'pla', 'ifc', 'skp', 'rvt', '3dm'].includes(ext)) return ext.toUpperCase();
  if (/spreadsheet|excel/.test(m) || ['xls', 'xlsx', 'csv', 'ods'].includes(ext)) return 'Foglio';
  if (/presentation|powerpoint/.test(m) || ['ppt', 'pptx', 'key'].includes(ext)) return 'Presentazione';
  if (/document|msword|text\//.test(m) || ['doc', 'docx', 'odt', 'txt', 'rtf', 'pages'].includes(ext)) return 'Documento';
  if (m.startsWith('video/')) return 'Video';
  if (m.startsWith('audio/')) return 'Audio';
  if (/zip|compressed|rar|7z/.test(m) || ['zip', 'rar', '7z'].includes(ext)) return 'Archivio';
  return ext && ext.length <= 5 ? ext.toUpperCase() : 'File';
}
export const isFolder = (f) => f.mimeType === FOLDER;
export function fmtSize(n) {
  n = Number(n) || 0;
  if (!n) return '';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return U.fmtNum(Math.round(n / 1024)) + ' KB';
  if (n < 1024 * 1024 * 1024) return U.fmtNum(Math.round((n / 1024 / 1024) * 10) / 10) + ' MB';
  return U.fmtNum(Math.round((n / 1024 / 1024 / 1024) * 10) / 10) + ' GB';
}

// Sigla breve per l'elenco: estensione del file (PDF, DWG, JPG…) o tipo dei file Google
export function badge(f) {
  if (isFolder(f)) return '';
  const m = /\.([a-z0-9]{2,4})$/i.exec(f.name || '');
  if (m) return m[1].toUpperCase();
  const g = { 'application/vnd.google-apps.document': 'DOC', 'application/vnd.google-apps.spreadsheet': 'XLS', 'application/vnd.google-apps.presentation': 'PPT', 'application/vnd.google-apps.drawing': 'DIS' }[f.mimeType];
  return g || (kindOf(f) === 'Immagine' ? 'IMG' : 'FILE');
}
