// Esportazione e importazione: Excel, CSV (anche nel formato del database Notion), backup completo.
import * as store from './store.js';
import * as U from './util.js';
import { getNetto } from './sync.js';
import { assignment } from './netto.js';
import * as calc from './calc.js';

const A2N = new Proxy({}, { get: (_, a) => U.AREAS[a]?.name || '' });
const yes = (b) => (b ? 'sì' : 'no');
const pname = (id) => store.get('projects', id)?.name || '';

export const TABLES = {
  progetti: {
    name: 'Progetti',
    coll: 'projects',
    cols: [
      ['ID', 'id'],
      ['Nome', 'name'],
      ['Area', (p) => A2N[p.area] || ''],
      ['Cliente', 'client'],
      ['Entità', (p) => store.state().entities[calc.entityOf(store.state(), p)]?.name || ''],
      ['Stato', (p) => U.statusName(U.PROJECT_STATUS, p.status)],
      ['Luogo', 'place'],
      ['Inizio', 'start'],
      ['Consegna', 'due'],
      ['Avanzamento %', 'progress'],
      ['Prossima azione', 'nextAction'],
      ['Compenso', 'fee'],
      ['Budget progetto', 'budget'],
      ['Costi previsti', 'costPlan'],
      ['Ore previste', 'hoursPlan'],
      ['Collaboratori', 'collab'],
      ['Descrizione', 'desc'],
      ['Note', 'notes'],
      ['Dati catastali', 'catasto'],
      ['Pratica', 'pratica'],
      ['Protocollo', 'protocollo'],
      ['Data presentazione', 'dataPres'],
    ],
  },
  attivita: {
    name: 'Attività',
    coll: 'tasks',
    cols: [
      ['ID', 'id'],
      ['Attività', 'title'],
      ['Progetto', (t) => pname(t.project)],
      ['Fase', 'fase'],
      ['Cliente', (t) => t.client || store.get('projects', t.project)?.client || ''],
      ['Area', (t) => A2N[t.area || store.get('projects', t.project)?.area] || ''],
      ['Scadenza', 'due'],
      ['Ora', 'time'],
      ['Priorità', (t) => U.statusName(U.PRIORITIES, t.prio || 'media')],
      ['Stato', (t) => U.statusName(U.TASK_STATUS, t.status)],
      ['Stima ore', (t) => (t.est ? U.round2(t.est / 60) : '')],
      ['Ripetizione', (t) => (t.rec ? U.statusName(U.RECURRENCE, t.rec) : '')],
      ['Note', 'notes'],
      ['Completata il', 'done'],
    ],
  },
  movimenti: {
    name: 'Movimenti',
    coll: 'moves',
    cols: [
      ['ID', 'id'],
      ['Tipo', (m) => (m.type === 'spesa' ? (U.FISCAL_CATS.includes(m.cat) ? 'Spese generali' : 'Spese varie') : U.MOVE_TYPES[m.type])],
      ['Data', 'date'],
      ['Importo', 'amount'],
      ['Cliente', 'client'],
      ['Descrizione', 'label'],
      ['Numero', 'number'],
      ['Progetto', (m) => pname(m.project)],
      ['Area', (m) => A2N[m.area || store.get('projects', m.project)?.area] || ''],
      ['Scadenza pagamento', 'due'],
      ['Incassata il', 'paid'],
      ['Ricorrente', (m) => ({ m: 'mensile', y: 'annuale' }[m.rec] || '')],
      ['Fino al', 'until'],
      ['Note', 'notes'],
    ],
  },
  contatti: {
    name: 'Contatti',
    coll: 'contacts',
    cols: [
      ['ID', 'id'],
      ['Nome', 'name'],
      ['Tipologia', (c) => U.statusName(U.CONTACT_TYPES, c.type)],
      ['Persona o organizzazione', (c) => U.statusName(U.CONTACT_KINDS, c.kind || '')],
      ['Organizzazione', (c) => store.get('contacts', c.org)?.name || ''],
      ['Referente', 'ref'],
      ['Telefono', 'phone'],
      ['Email', 'email'],
      ['Sito web', 'web'],
      ['LinkedIn', 'linkedin'],
      ['P.IVA o codice fiscale', 'vat'],
      ['Etichette', (c) => (c.tags || []).join(', ')],
      ['Area geografica', 'geo'],
      ['Aree', (c) => (c.areas || []).map((a) => A2N[a]).join(', ')],
      ['Ultimo contatto', 'lastContact'],
      ['Prossimo follow-up', 'nextFollow'],
      ['Note', 'notes'],
    ],
  },
  opportunita: {
    name: 'Opportunità',
    coll: 'opps',
    cols: [
      ['ID', 'id'],
      ['Nome', 'name'],
      ['Tipo', (o) => U.statusName(U.OPP_KINDS, o.kind)],
      ['Area', (o) => A2N[o.area] || ''],
      ['Ente o cliente', 'ente'],
      ['Entità', (o) => store.state().entities[calc.entityOf(store.state(), o)]?.name || ''],
      ['Fase', (o) => U.statusName(U.OPP_STAGES, o.stage)],
      ['Importo potenziale', 'amount'],
      ['Importo complessivo', 'budget'],
      ['Probabilità %', 'prob'],
      ['Scadenza', 'due'],
      ['Avvio previsto', 'expected'],
      ['Prossima azione', 'nextAction'],
      ['Chiusa il', 'closed'],
      ['Progetto', (o) => pname(o.project)],
      ['Note', 'notes'],
    ],
  },
  ore: {
    name: 'Ore',
    coll: 'time',
    cols: [
      ['ID', 'id'],
      ['Giorno', 'date'],
      ['Ore', (e) => U.round2((Number(e.min) || 0) / 60)],
      ['Progetto', (e) => pname(e.project || store.get('tasks', e.task)?.project)],
      ['Attività', (e) => store.get('tasks', e.task)?.title || ''],
      ['Opportunità', (e) => store.get('opps', e.opp)?.name || ''],
      ['Area', (e) => A2N[e.area || store.get('projects', e.project)?.area] || ''],
      ['Fatturabile', (e) => yes(e.bill)],
      ['Sviluppo opportunità', (e) => yes(e.dev)],
      ['Nota', 'note'],
    ],
  },
};

function rowsOf(key) {
  const t = TABLES[key];
  const list = store.list(t.coll).sort((a, b) => (a.date || a.due || a.name || a.title || '').localeCompare(b.date || b.due || b.name || b.title || ''));
  return list.map((r) => t.cols.map(([, f]) => (typeof f === 'function' ? f(r) : r[f] ?? '')));
}
function nettoRows() {
  const n = getNetto();
  if (!n?.items) return [];
  const st = store.state();
  return n.items.map((it) => {
    const a = assignment(it, st);
    return [it.date, U.KIND_NAMES[it.kind] || it.kind, it.amount, it.client, it.label, pname(a.project), A2N[a.area || store.get('projects', a.project)?.area] || '', [it.sub, a.ignore ? 'escluso' : ''].filter(Boolean).join(' · ')];
  });
}
const NETTO_H = ['Data', 'Tipo', 'Importo', 'Cliente', 'Descrizione', 'Progetto', 'Area', 'Note'];

// ---------- CSV ----------
const cell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export function toCSV(header, rows) {
  return '﻿' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}
export function tableCSV(key) {
  return toCSV(
    TABLES[key].cols.map(([h]) => h),
    rowsOf(key)
  );
}
export function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/)[0] || '';
  const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) {
      row.push(cur);
      cur = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else cur += c;
  }
  if (cur || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim()));
}

// ---------- Excel ----------
let xlsxP = null;
function loadXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  xlsxP =
    xlsxP ||
    new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'vendor/xlsx.full.min.js';
      s.onload = () => res(window.XLSX);
      s.onerror = () => rej(new Error('Impossibile caricare il modulo Excel'));
      document.head.append(s);
    });
  return xlsxP;
}
export async function exportExcel() {
  const X = await loadXLSX();
  const wb = X.utils.book_new();
  for (const key of Object.keys(TABLES)) {
    const ws = X.utils.aoa_to_sheet([TABLES[key].cols.map(([h]) => h), ...rowsOf(key)]);
    ws['!cols'] = TABLES[key].cols.map(([h]) => ({ wch: Math.max(10, Math.min(40, h.length + 6)) }));
    X.utils.book_append_sheet(wb, ws, TABLES[key].name);
  }
  const nr = nettoRows();
  if (nr.length) X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([NETTO_H, ...nr]), 'Netto Pro');
  const out = X.write(wb, { bookType: 'xlsx', type: 'array' });
  download(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${U.APP_NAME} gestionale ${U.today()}.xlsx`);
}

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 2000);
}
export const downloadText = (text, name, type = 'text/csv;charset=utf-8') => download(new Blob([text], { type }), name);

// ---------- Backup completo ----------
export function backupJSON() {
  return JSON.stringify({ app: 'studio-gestionale', version: 1, exportedAt: new Date().toISOString(), state: store.snapshot() }, null, 1);
}
export function readBackup(text) {
  const j = JSON.parse(text);
  if (j?.app !== 'studio-gestionale' || !j.state) throw new Error('Non è un backup del gestionale');
  return j.state;
}

// ---------- Notion ----------
const N_STATUS = { fatto: 'Completato', in_corso: 'In corso', in_attesa: 'In corso', da_fare: 'Da pianificare' };
export function notionTasksCSV() {
  const st = store.state();
  const rows = Object.values(st.tasks).map((t) => {
    const p = st.projects[t.project];
    return [t.title, A2N[p?.area || t.area] || '', t.client || p?.client || '', N_STATUS[t.status] || 'Da pianificare', t.due ? t.due + (t.time ? ' ' + t.time : '') : '', U.statusName(U.PRIORITIES, t.prio || 'media'), [p ? p.name : '', t.notes].filter(Boolean).join(' – '), t.est ? U.round2(t.est / 60) : ''];
  });
  return toCSV(['Attività', 'Azienda', 'Cliente', 'Stato', 'Scadenza', 'Priorità', 'Prossima azione', 'ORE di lavoro'], rows);
}
export function notionProjectsCSV() {
  const rows = store.list('projects').map((p) => [p.name, A2N[p.area] || '', p.client || '', U.statusName(U.PROJECT_STATUS, p.status), p.due || '', Number(p.progress) || 0, p.fee || '', p.nextAction || '']);
  return toCSV(['Nome', 'Area', 'Cliente', 'Stato', 'Consegna', 'Avanzamento', 'Compenso', 'Prossima azione'], rows);
}

// Date nei formati che arrivano da Notion, Excel o a mano
const MESI = { gennaio: 1, febbraio: 2, marzo: 3, aprile: 4, maggio: 5, giugno: 6, luglio: 7, agosto: 8, settembre: 9, ottobre: 10, novembre: 11, dicembre: 12, january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
export function parseDateAny(v) {
  let s = String(v || '').trim();
  if (!s) return { date: '', time: '' };
  s = s.split(/→|->/)[0].trim(); // intervalli Notion: prendo l'inizio
  let time = '';
  const tm = s.match(/(\d{1,2})[:.](\d{2})\s*(am|pm)?/i);
  if (tm) {
    let h = Number(tm[1]);
    if (tm[3]?.toLowerCase() === 'pm' && h < 12) h += 12;
    if (tm[3]?.toLowerCase() === 'am' && h === 12) h = 0;
    time = `${String(h).padStart(2, '0')}:${tm[2]}`;
  }
  let m;
  if ((m = s.match(/(\d{4})-(\d{2})-(\d{2})/))) return { date: `${m[1]}-${m[2]}-${m[3]}`, time };
  if ((m = s.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/))) return { date: `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`, time };
  const low = s.toLowerCase();
  if ((m = low.match(/([a-zà-ù]+)\s+(\d{1,2}),?\s+(\d{4})/)) && MESI[m[1]]) return { date: `${m[3]}-${String(MESI[m[1]]).padStart(2, '0')}-${m[2].padStart(2, '0')}`, time };
  if ((m = low.match(/(\d{1,2})\s+([a-zà-ù]+)\s+(\d{4})/)) && MESI[m[2]]) return { date: `${m[3]}-${String(MESI[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}`, time };
  return { date: '', time };
}
const AREA_IN = (v) => {
  const s = U.norm(v);
  if (s.includes('domotek')) return 'domotek';
  if (s.includes('needle')) return 'needle';
  if (s.includes('dianica') || s.includes('archit')) return 'dianica';
  return U.AREA_IDS.find((a) => U.AREAS[a].custom && s.includes(U.norm(U.AREAS[a].name))) || '';
};
const STATUS_T = (v) => {
  const s = U.norm(v);
  if (/complet|fatto|done|archiv/.test(s)) return 'fatto';
  if (/corso|progress/.test(s)) return 'in_corso';
  if (/attesa|wait/.test(s)) return 'in_attesa';
  return 'da_fare';
};
const STATUS_P = (v) => {
  const s = U.norm(v);
  const f = U.PROJECT_STATUS.find((x) => U.norm(x.name) === s);
  if (f) return f.id;
  if (/complet|done/.test(s)) return 'completato';
  if (/archiv/.test(s)) return 'archiviato';
  if (/attesa/.test(s)) return 'in_attesa';
  if (/sospes/.test(s)) return 'sospeso';
  if (/avviare|pianific|not started/.test(s)) return 'da_avviare';
  return 'in_corso';
};
const PRIO = (v) => {
  const s = U.norm(v);
  if (/alta|strateg|high|urgent/.test(s)) return 'alta';
  if (/bassa|low/.test(s)) return 'bassa';
  return 'media';
};

// Importa attività o progetti da un CSV (esportato da Notion, dal gestionale o fatto a mano)
export function importCSV(kind, text) {
  const rows = parseCSV(text);
  if (rows.length < 2) throw new Error('Il file non contiene righe');
  const head = rows[0].map((h) => U.norm(h).replace(/[^a-z0-9 %]/g, '').trim());
  const col = (...names) => {
    for (const n of names) {
      const i = head.indexOf(n);
      if (i >= 0) return i;
    }
    return -1;
  };
  const get = (r, i) => (i >= 0 ? (r[i] ?? '').trim() : '');
  const projects = store.list('projects');
  const byClient = (c) => (c ? projects.find((p) => U.norm(p.client) === U.norm(c) && p.status !== 'archiviato') : null);
  const byName = (n) => (n ? projects.find((p) => U.norm(p.name) === U.norm(n)) : null);
  let n = 0;
  let skipped = 0;
  if (kind === 'attivita') {
    const c = {
      title: col('attivita', 'titolo', 'name', 'nome', 'task'),
      area: col('azienda', 'area'),
      client: col('cliente', 'client'),
      status: col('stato', 'status'),
      due: col('scadenza', 'due', 'data', 'date'),
      block: col('blocco di lavoro'),
      prio: col('priorita', 'priority'),
      next: col('prossima azione', 'note', 'notes'),
      hours: col('ore di lavoro', 'stima ore', 'ore'),
      project: col('progetto', 'project'),
      fase: col('fase'),
      time: col('ora'),
    };
    if (c.title < 0) throw new Error('Manca la colonna con il titolo (Attività o Nome)');
    const existing = new Set(store.list('tasks').map((t) => U.norm(t.title) + '|' + (t.due || '')));
    for (const r of rows.slice(1)) {
      const title = get(r, c.title);
      if (!title) continue;
      let d = parseDateAny(get(r, c.due));
      if (!d.date && c.block >= 0) d = parseDateAny(get(r, c.block));
      const key = U.norm(title) + '|' + d.date;
      if (existing.has(key)) {
        skipped++;
        continue;
      }
      const p = byName(get(r, c.project)) || byClient(get(r, c.client));
      const st = STATUS_T(get(r, c.status));
      const h = U.parseAmount(get(r, c.hours));
      const client = get(r, c.client);
      store.put('tasks', {
        title,
        project: p?.id || '',
        area: p ? '' : AREA_IN(get(r, c.area)),
        fase: get(r, c.fase),
        due: d.date,
        time: get(r, c.time) || d.time,
        prio: PRIO(get(r, c.prio)),
        status: st,
        done: st === 'fatto' ? d.date || U.today() : '',
        est: h ? Math.round(h * 60) : 0,
        client,
        notes: get(r, c.next),
        rec: '',
      });
      existing.add(key);
      n++;
    }
  } else {
    const c = {
      name: col('nome', 'name', 'progetto', 'attivita', 'titolo'),
      area: col('area', 'azienda'),
      client: col('cliente'),
      status: col('stato', 'status'),
      due: col('consegna', 'scadenza', 'due'),
      start: col('inizio', 'start'),
      fee: col('compenso', 'fee'),
      progress: col('avanzamento %', 'avanzamento'),
      next: col('prossima azione'),
      place: col('luogo'),
      desc: col('descrizione'),
      notes: col('note'),
      hoursPlan: col('ore previste'),
      budget: col('budget progetto'),
      costPlan: col('costi previsti'),
    };
    if (c.name < 0) throw new Error('Manca la colonna Nome');
    for (const r of rows.slice(1)) {
      const name = get(r, c.name);
      if (!name) continue;
      if (byName(name)) {
        skipped++;
        continue;
      }
      store.put('projects', {
        name,
        area: AREA_IN(get(r, c.area)),
        client: get(r, c.client),
        status: STATUS_P(get(r, c.status)),
        due: parseDateAny(get(r, c.due)).date,
        start: parseDateAny(get(r, c.start)).date,
        fee: U.parseAmount(get(r, c.fee)) || '',
        progress: Number(String(get(r, c.progress)).replace('%', '')) || 0,
        nextAction: get(r, c.next),
        place: get(r, c.place),
        desc: get(r, c.desc),
        notes: get(r, c.notes),
        hoursPlan: U.parseAmount(get(r, c.hoursPlan)) || '',
        budget: U.parseAmount(get(r, c.budget)) || '',
        costPlan: U.parseAmount(get(r, c.costPlan)) || '',
        log: [],
      });
      n++;
    }
  }
  return { n, skipped };
}

// Le attività importate prima della 1.3.1 avevano il cliente scritto nelle note ("Cliente: …"):
// lo sposto nel campo Cliente. Non tocca nulla se non trova quella riga.
export function migrateTaskClients() {
  let n = 0;
  for (const t of store.list('tasks')) {
    if (t.client || !t.notes) continue;
    const m = /(?:^|\n)Cliente: ([^\n]+?)\s*$/.exec(t.notes);
    if (!m) continue;
    store.patch('tasks', t.id, { client: m[1].trim(), notes: t.notes.slice(0, m.index).trim() });
    n++;
  }
  return n;
}
