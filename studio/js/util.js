// Utilità condivise: date in ora locale, formati italiani, id, escape HTML.

// Nome dell'app: si cambia qui (e nel titolo di index.html e manifest.webmanifest)
export const APP_NAME = 'Regia Pro';

// Ordine scelto da Salvatore: NEEDLE, DOMOTEK, DIANICA (che comprende i servizi di architettura)
export const AREAS = {
  needle: { id: 'needle', name: 'NEEDLE', full: 'NEEDLE – Progettazione culturale', short: 'Needle' },
  domotek: { id: 'domotek', name: 'DOMOTEK', full: 'DOMOTEK – Consulenza tecnica', short: 'Domotek' },
  dianica: { id: 'dianica', name: 'DIANICA', full: 'DIANICA – Architettura', short: 'Dianica' },
};
export const AREA_IDS = ['needle', 'domotek', 'dianica'];
const BASE_IDS = [...AREA_IDS];
// Colori per le aree aggiunte da te (verificati per il daltonismo insieme ai tre di base)
export const AREA_COLORS = [
  { id: 'blu', name: 'Blu', light: '#2563C9', dark: '#5B8EF0' },
  { id: 'magenta', name: 'Magenta', light: '#9C2F86', dark: '#C24F9E' },
  { id: 'acqua', name: 'Verde acqua', light: '#009A91', dark: '#3FCBC2' },
];
// Aggiorna AREAS e AREA_IDS con le aree create da te (salvate nelle impostazioni).
// Gli oggetti restano gli stessi, così tutto il resto del codice li vede subito.
let areasKey = '';
export function setAreas(custom = []) {
  const key = JSON.stringify(custom);
  if (key === areasKey) return false;
  areasKey = key;
  for (const k of Object.keys(AREAS)) if (!BASE_IDS.includes(k)) delete AREAS[k];
  AREA_IDS.length = 0;
  AREA_IDS.push(...BASE_IDS);
  for (const a of custom || []) {
    if (!a?.id || !a.name || AREAS[a.id]) continue;
    const short = a.name.charAt(0).toUpperCase() + a.name.slice(1).toLowerCase();
    AREAS[a.id] = { id: a.id, name: a.name.toUpperCase(), full: a.desc ? `${a.name.toUpperCase()} – ${a.desc}` : a.name.toUpperCase(), short, color: a.color, custom: true };
    AREA_IDS.push(a.id);
  }
  return true;
}
export const areaName = (id) => AREAS[id]?.name || '';

export const PROJECT_STATUS = [
  { id: 'da_avviare', name: 'Da avviare' },
  { id: 'in_corso', name: 'In corso' },
  { id: 'in_attesa', name: 'In attesa' },
  { id: 'sospeso', name: 'Sospeso' },
  { id: 'completato', name: 'Completato' },
  { id: 'archiviato', name: 'Archiviato' },
];
export const TASK_STATUS = [
  { id: 'da_fare', name: 'Da fare' },
  { id: 'in_corso', name: 'In corso' },
  { id: 'in_attesa', name: 'In attesa' },
  { id: 'fatto', name: 'Fatto' },
];
export const PRIORITIES = [
  { id: 'alta', name: 'Alta' },
  { id: 'media', name: 'Media' },
  { id: 'bassa', name: 'Bassa' },
];
export const RECURRENCE = [
  { id: '', name: 'Non si ripete' },
  { id: 'd', name: 'Ogni giorno' },
  { id: 'w', name: 'Ogni settimana' },
  { id: 'm', name: 'Ogni mese' },
  { id: 'y', name: 'Ogni anno' },
];
// Contabilità semplificata: entrate = incassi (assegnabili a una commessa);
// uscite = Spese generali (tasse e Inarcassa) + Spese varie (tutto il resto, in automatico).
export const MOVE_TYPES = {
  incasso: 'Incasso',
  spesa: 'Spesa',
  prevista: 'Entrata prevista',
  fattura: 'Fattura', // solo per compatibilità con dati vecchi
};
export const SPESE_VARIE = 'Spese varie';
export const SPESE_GENERALI = 'Spese generali';
export const KIND_NAMES = { incasso: 'Incasso', spesa: 'Spese varie', fiscale: 'Spese generali', prevista: 'Entrata prevista', fattura: 'Fattura' };
export const DEFAULT_CATS = ['Spese varie'];
// Spese generali: tasse e Inarcassa (stanno fuori dal margine operativo, dentro il netto di cassa)
export const FISCAL_CATS = ['Spese generali', 'Tasse e imposte', 'Contributi Inarcassa'];

export const CONTACT_TYPES = [
  { id: 'privato', name: 'Cliente privato' },
  { id: 'ente', name: 'Ente pubblico' },
  { id: 'impresa', name: 'Impresa' },
  { id: 'professionista', name: 'Professionista' },
  { id: 'associazione', name: 'Associazione' },
  { id: 'culturale', name: 'Organizzazione culturale' },
  { id: 'partner', name: 'Partner' },
  { id: 'potenziale', name: 'Potenziale cliente' },
  { id: 'candidato', name: 'Candidato' },
];
export const CONTACT_KINDS = [
  { id: 'organizzazione', name: 'Organizzazione' },
  { id: 'persona', name: 'Persona' },
];
export const CHANNELS = [
  ['telefonata', 'Telefonata'],
  ['email', 'Email'],
  ['incontro', 'Incontro'],
  ['messaggio', 'Messaggio'],
  ['linkedin', 'LinkedIn'],
  ['altro', 'Altro'],
];

// ---------- Entità: chi firma, incassa e paga (diverse dalle aree, che sono linee di lavoro) ----------
export const ENTITY_KINDS = [
  { id: 'professionista', name: 'Libero professionista' },
  { id: 'srl', name: 'S.r.l.' },
  { id: 'aps', name: 'APS' },
  { id: 'associazione', name: 'Associazione' },
  { id: 'altro', name: 'Altro' },
];
export const ENTITY_STATUS = [
  { id: 'attiva', name: 'Attiva' },
  { id: 'in_costituzione', name: 'In costituzione' },
  { id: 'cessata', name: 'Cessata' },
];
// Entità iniziali (id fissi: due dispositivi creano gli stessi record, senza doppioni)
export const ENTITY_SEED = [
  { id: 'salvatore', name: 'Salvatore Diana', kind: 'professionista', status: 'attiva', regime: 'Forfettario', defaultAreas: ['dianica', 'needle'], note: 'Architetto libero professionista: fattura sempre i servizi di architettura, anche nell\'area DIANICA.' },
  { id: 'dianica-srl', name: 'DIANICA S.r.l.', kind: 'srl', status: 'attiva', defaultAreas: [], note: 'Progettazione e costruzione; Salvatore è socio. La progettazione architettonica la fattura Salvatore.' },
  { id: 'domotek-srl', name: 'DOMOTEK S.r.l.', kind: 'srl', status: 'attiva', defaultAreas: ['domotek'], owners: [{ entity: 'dianica-srl' }], note: 'Costruzioni e impianti, partecipata da DIANICA.' },
  { id: 'needle-aps', name: 'NEEDLE APS', kind: 'aps', status: 'in_costituzione', defaultAreas: [], note: 'Associazione di promozione sociale in preparazione. Fino alla costituzione i progetti NEEDLE vanno a Salvatore o a chi firma.' },
];
export const OPP_KINDS = [
  { id: 'bando', name: 'Bando pubblico' },
  { id: 'gara', name: 'Gara di progettazione' },
  { id: 'affidamento', name: 'Affidamento professionale' },
  { id: 'preventivo', name: 'Richiesta di preventivo' },
  { id: 'cliente', name: 'Potenziale cliente' },
  { id: 'finanziamento', name: 'Finanziamento' },
  { id: 'collaborazione', name: 'Collaborazione' },
  { id: 'partenariato', name: 'Partenariato' },
  { id: 'idea', name: 'Idea progettuale' },
  { id: 'candidatura', name: 'Candidatura (carriera)' },
  { id: 'ricerca', name: 'Incarico di ricerca (headhunting)' },
];
// Fasi della pipeline commerciale, con la probabilità proposta quando ci entri (modificabile)
export const OPP_STAGES = [
  { id: 'individuata', name: 'Opportunità individuata', short: 'Individuata', prob: 10 },
  { id: 'contatto', name: 'Primo contatto', short: 'Primo contatto', prob: 20 },
  { id: 'valutazione', name: 'In valutazione', short: 'In valutazione', prob: 30 },
  { id: 'preparazione', name: 'Proposta in preparazione', short: 'In preparazione', prob: 40 },
  { id: 'inviata', name: 'Proposta inviata', short: 'Inviata', prob: 50 },
  { id: 'negoziazione', name: 'Negoziazione', short: 'Negoziazione', prob: 70 },
  { id: 'acquisita', name: 'Acquisita', short: 'Acquisita', prob: 100 },
  { id: 'persa', name: 'Non acquisita', short: 'Non acquisita', prob: 0 },
];
export const OPP_OPEN = ['individuata', 'contatto', 'valutazione', 'preparazione', 'inviata', 'negoziazione'];
export const statusName = (list, id) => (list.find((s) => s.id === id) || {}).name || '';

export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

// ---------- Date (sempre stringhe YYYY-MM-DD in ora locale) ----------
const pad = (n) => String(n).padStart(2, '0');
export function iso(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function today() {
  return iso(new Date());
}
export function parse(s) {
  if (!s) return null;
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d || 1);
}
export function addDays(s, n) {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}
// Aggiunge mesi mantenendo il giorno scelto (31 → 28/29/30 nei mesi corti)
export function addMonths(s, n, keepDay) {
  const d = parse(s);
  const day = keepDay || d.getDate();
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  t.setDate(Math.min(day, last));
  return iso(t);
}
export function startOfWeek(s) {
  const d = parse(s);
  const wd = (d.getDay() + 6) % 7; // lunedì = 0
  d.setDate(d.getDate() - wd);
  return iso(d);
}
export function startOfMonth(s) {
  return s.slice(0, 8) + '01';
}
export function endOfMonth(s) {
  const d = parse(s);
  return iso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}
export function daysBetween(a, b) {
  return Math.round((parse(b) - parse(a)) / 86400000);
}
export const monthKey = (s) => s.slice(0, 7);

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const MONTHS_S = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const DAYS = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const DAYS_S = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
export { MONTHS, MONTHS_S, DAYS, DAYS_S };

export function fmtDate(s) {
  if (!s) return '';
  const [y, m, d] = s.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}
export function fmtDateShort(s) {
  if (!s) return '';
  const d = parse(s);
  const y = d.getFullYear() !== new Date().getFullYear() ? ' ' + String(d.getFullYear()).slice(2) : '';
  return `${d.getDate()} ${MONTHS_S[d.getMonth()]}${y}`;
}
export function fmtDay(s) {
  const d = parse(s);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
export function monthLabel(key, long) {
  const [y, m] = key.split('-').map(Number);
  return long ? `${MONTHS[m - 1]} ${y}` : `${MONTHS_S[m - 1]} ${String(y).slice(2)}`;
}
// Etichetta relativa per scadenze: "oggi", "domani", "ieri", "tra 3 gg", "5 gg fa"
export function relDay(s) {
  if (!s) return '';
  const n = daysBetween(today(), s);
  if (n === 0) return 'oggi';
  if (n === 1) return 'domani';
  if (n === -1) return 'ieri';
  if (n > 1 && n < 7) return DAYS[parse(s).getDay()];
  return fmtDateShort(s);
}

// ---------- Numeri ----------
const eur = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });
const eur0 = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' });
const num = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1, useGrouping: 'always' });
export const fmtEur = (n) => eur.format(Number(n) || 0);
export const fmtEur0 = (n) => eur0.format(Math.round(Number(n) || 0));
export const fmtNum = (n) => num.format(Number(n) || 0);
export const fmtPct = (n) => `${Math.round(Number(n) || 0)}%`;
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
// Euro compatti per assi e tile: 1.250 € → "1,3k €"
export function fmtEurK(n) {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1000) return `${num.format(v / 1000)}k €`;
  return `${Math.round(v)} €`;
}
// Minuti → "3 h 20" / "45 min"
export function fmtMin(min) {
  const m = Math.round(Number(min) || 0);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${pad(r)}` : `${h} h`;
}
export const fmtHours = (min) => `${num.format((Number(min) || 0) / 60)} h`;
// Legge importi scritti all'italiana: "1.234,56" → 1234.56 ; "12.5" → 12.5
export function parseAmount(v) {
  if (typeof v === 'number') return round2(v);
  let s = String(v ?? '').replace(/[€\s]/g, '').trim();
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? round2(n) : 0;
}
// Legge durate: "1:30", "1,5", "90m", "2h" → minuti
export function parseDuration(v) {
  const s = String(v ?? '').trim().toLowerCase().replace(',', '.');
  if (!s) return 0;
  let m;
  if ((m = s.match(/^(\d+):(\d{1,2})$/))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = s.match(/^(\d+(?:\.\d+)?)\s*m(in)?$/))) return Math.round(Number(m[1]));
  if ((m = s.match(/^(\d+)\s*h\s*(\d+)\s*(m|min)?$/))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = s.match(/^(\d+(?:\.\d+)?)\s*h?$/))) return Math.round(Number(m[1]) * 60);
  return 0;
}

// ---------- Varie ----------
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');
export function debounce(fn, ms) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}
export const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);
export function norm(s) {
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}
export function groupBy(arr, f) {
  const m = new Map();
  for (const x of arr) {
    const k = f(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}
