// Tutti i calcoli economici e di tempo. Funzioni pure: ricevono lo stato e restituiscono numeri.
//
// Definizioni (le stesse mostrate nell'app):
//  - Compenso concordato: quanto spetta a te per un progetto (non il budget complessivo).
//  - Fatturato: fatture emesse, alla data di emissione.
//  - Incassi: soldi arrivati, alla data dell'incasso.
//  - Crediti: fatture emesse non ancora incassate.
//  - Entrate previste: entrate attese con una data (crediti alla scadenza + entrate previste inserite).
//  - Spese: costi professionali e di progetto. Tasse e contributi stanno a parte (reddito netto, Fase 2).
//  - Margine operativo: incassi − spese nel periodo.
//  - Compenso orario effettivo: margine ÷ ore registrate.
import { addDays, addMonths, startOfMonth, endOfMonth, today, monthKey, round2, FISCAL_CATS, parse, iso } from './util.js';
import { assignment } from './netto.js';

// ---------- Periodi ----------
export const PERIODS = [
  { id: 'mese', name: 'Questo mese' },
  { id: 'mese_prec', name: 'Mese scorso' },
  { id: 'trimestre', name: 'Trimestre' },
  { id: 'anno', name: "Quest'anno" },
  { id: '12m', name: 'Ultimi 12 mesi' },
  { id: 'anno_prec', name: 'Anno scorso' },
];
export function periodRange(id, ref = today()) {
  const y = Number(ref.slice(0, 4));
  const m = Number(ref.slice(5, 7));
  switch (id) {
    case 'mese_prec': {
      const s = addMonths(startOfMonth(ref), -1);
      return { from: s, to: endOfMonth(s) };
    }
    case 'trimestre': {
      const qm = Math.floor((m - 1) / 3) * 3 + 1;
      const s = `${y}-${String(qm).padStart(2, '0')}-01`;
      return { from: s, to: endOfMonth(addMonths(s, 2)) };
    }
    case 'anno':
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    case 'anno_prec':
      return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
    case '12m':
      return { from: addMonths(startOfMonth(ref), -11), to: endOfMonth(ref) };
    default:
      return { from: startOfMonth(ref), to: endOfMonth(ref) };
  }
}
export const inRange = (d, r) => !!d && d >= r.from && d <= r.to;
export function monthsBetween(from, to) {
  const out = [];
  let k = startOfMonth(from);
  while (k <= to) {
    out.push(monthKey(k));
    k = addMonths(k, 1);
  }
  return out;
}

// ---------- Registro unico dei movimenti ----------
// Unisce movimenti inseriti a mano e movimenti letti da Netto Pro, con area e progetto risolti.
export function buildLedger(st, netto, horizon) {
  const out = [];
  const projArea = (pid) => st.projects[pid]?.area || '';
  const end = horizon || addMonths(today(), 18);
  for (const m of Object.values(st.moves)) {
    const area = m.area || projArea(m.project);
    const base = { src: 'man', ref: m.id, project: m.project || '', area, client: m.client || '', label: m.label || m.client || '', number: m.number || '', demo: !!m.demo };
    const amount = round2(Math.abs(Number(m.amount) || 0));
    if (m.type === 'fattura') {
      out.push({ ...base, id: m.id, kind: 'fattura', date: m.date, amount, due: m.due || '', paid: m.paid || '' });
      if (m.paid) out.push({ ...base, id: m.id + ':inc', kind: 'incasso', date: m.paid, amount, derived: true });
    } else if (m.type === 'incasso') {
      out.push({ ...base, id: m.id, kind: 'incasso', date: m.date, amount });
    } else if (m.type === 'prevista') {
      out.push({ ...base, id: m.id, kind: 'prevista', date: m.date, amount });
    } else if (m.type === 'spesa') {
      const kind = FISCAL_CATS.includes(m.cat) ? 'fiscale' : 'spesa';
      const dates = expandRecurring(m.date, m.rec, m.until, end);
      for (const d of dates) out.push({ ...base, id: dates.length > 1 ? m.id + ':' + d : m.id, kind, date: d, amount, cat: m.cat || '', rec: m.rec || '', future: d > today() });
    }
  }
  for (const it of netto?.items || []) {
    const a = assignment(it, st);
    if (a.ignore) continue;
    out.push({
      ...it,
      src: 'netto',
      id: it.nid,
      ref: it.nid,
      project: a.project,
      area: a.area || projArea(a.project),
      how: a.how,
    });
  }
  return out;
}

export function expandRecurring(start, rec, until, end) {
  if (!start) return [];
  if (!rec) return [start];
  const stop = until && until < end ? until : end;
  const out = [];
  let d = start;
  const day = Number(start.slice(8, 10));
  for (let i = 0; d <= stop && i < 600; i++) {
    out.push(d);
    d = rec === 'y' ? addMonths(start, 12 * (i + 1), day) : addMonths(start, i + 1, day);
  }
  return out;
}

const areaOk = (e, area) => !area || area === 'all' || e.area === area;
const past = (e) => !e.future;

export function totals(ledger, range, area) {
  const t = { fatturato: 0, incassi: 0, spese: 0, fiscale: 0 };
  for (const e of ledger) {
    if (!areaOk(e, area) || !inRange(e.date, range)) continue;
    if (e.kind === 'fattura') t.fatturato += e.amount;
    else if (e.kind === 'incasso') t.incassi += e.amount;
    else if (e.kind === 'spesa' && past(e)) t.spese += e.amount;
    else if (e.kind === 'fiscale' && past(e)) t.fiscale += e.amount;
  }
  for (const k in t) t[k] = round2(t[k]);
  t.margine = round2(t.incassi - t.spese);
  return t;
}

// Fatture emesse e non ancora incassate
export function credits(ledger, area) {
  const list = ledger.filter((e) => e.kind === 'fattura' && !e.paid && areaOk(e, area));
  return { list, total: round2(list.reduce((a, e) => a + e.amount, 0)) };
}

// Entrate attese mese per mese: crediti alla scadenza (se scaduti, nel mese corrente) + entrate previste
export function forecast(ledger, area, months = 6) {
  const t = today();
  const keys = [];
  for (let i = 0; i < months; i++) keys.push(monthKey(addMonths(startOfMonth(t), i)));
  const rows = keys.map((k) => ({ key: k, crediti: 0, previste: 0 }));
  const idx = new Map(keys.map((k, i) => [k, i]));
  let overduePrev = 0;
  for (const e of ledger) {
    if (!areaOk(e, area)) continue;
    if (e.kind === 'fattura' && !e.paid) {
      const d = e.due || e.date;
      const k = d < t ? keys[0] : monthKey(d);
      if (idx.has(k)) rows[idx.get(k)].crediti += e.amount;
    } else if (e.kind === 'prevista') {
      if (e.date < t) {
        overduePrev += e.amount;
        rows[0].previste += e.amount;
      } else if (idx.has(monthKey(e.date))) rows[idx.get(monthKey(e.date))].previste += e.amount;
    }
  }
  for (const r of rows) {
    r.crediti = round2(r.crediti);
    r.previste = round2(r.previste);
    r.total = round2(r.crediti + r.previste);
  }
  return { rows, total: round2(rows.reduce((a, r) => a + r.total, 0)), overduePrev: round2(overduePrev) };
}

export function monthly(ledger, area, keys) {
  const idx = new Map(keys.map((k, i) => [k, i]));
  const rows = keys.map((k) => ({ key: k, fatturato: 0, incassi: 0, spese: 0 }));
  for (const e of ledger) {
    if (!areaOk(e, area) || !e.date) continue;
    const i = idx.get(monthKey(e.date));
    if (i === undefined) continue;
    if (e.kind === 'fattura') rows[i].fatturato += e.amount;
    else if (e.kind === 'incasso') rows[i].incassi += e.amount;
    else if (e.kind === 'spesa' && past(e)) rows[i].spese += e.amount;
  }
  for (const r of rows) {
    r.fatturato = round2(r.fatturato);
    r.incassi = round2(r.incassi);
    r.spese = round2(r.spese);
    r.margine = round2(r.incassi - r.spese);
  }
  return rows;
}

// ---------- Tempo ----------
export function entryArea(st, e) {
  return e.area || st.projects[e.project]?.area || st.projects[st.tasks[e.task]?.project]?.area || st.tasks[e.task]?.area || '';
}
export function timeStats(st, range, area) {
  const res = { min: 0, bill: 0, dev: 0, byArea: { domotek: 0, needle: 0, dianica: 0, '': 0 }, byDay: {}, entries: [] };
  for (const e of Object.values(st.time)) {
    if (!inRange(e.date, range)) continue;
    const a = entryArea(st, e);
    if (area && area !== 'all' && a !== area) continue;
    const m = Number(e.min) || 0;
    res.min += m;
    if (e.bill) res.bill += m;
    if (e.dev) res.dev += m;
    res.byArea[a in res.byArea ? a : ''] += m;
    res.byDay[e.date] = (res.byDay[e.date] || 0) + m;
    res.entries.push(e);
  }
  return res;
}

// Valore di un'ora: media dei compensi orari dei progetti su cui hai lavorato nel periodo, pesata sulle ore.
// Per i progetti in corso uso la stima a fine lavoro (ore e avanzamento); le ore senza progetto valgono zero.
export function hourValue(st, stats, range, area) {
  let value = 0;
  let min = 0;
  let free = 0;
  for (const e of Object.values(st.time)) {
    if (!inRange(e.date, range)) continue;
    if (area && area !== 'all' && entryArea(st, e) !== area) continue;
    const m = Number(e.min) || 0;
    min += m;
    const pid = e.project || st.tasks[e.task]?.project;
    const s = stats[pid];
    if (!s) {
      free += m;
      continue;
    }
    const closed = ['completato', 'archiviato'].includes(st.projects[pid].status);
    const rate = closed ? s.rateEff : s.rateProj ?? s.ratePlan ?? s.rateEff;
    if (rate !== null && rate !== undefined) value += (rate * m) / 60;
  }
  return { rate: min ? round2(value / (min / 60)) : null, value: round2(value), min, free };
}

// ---------- Progetti ----------
export function projectStats(st, ledger) {
  const out = {};
  for (const p of Object.values(st.projects)) {
    out[p.id] = { fatturato: 0, incassato: 0, costi: 0, min: 0, minBill: 0, crediti: 0, previste: 0, lastWork: '' };
  }
  for (const e of ledger) {
    const s = out[e.project];
    if (!s) continue;
    if (e.kind === 'fattura') {
      s.fatturato += e.amount;
      if (!e.paid) s.crediti += e.amount;
    } else if (e.kind === 'incasso') s.incassato += e.amount;
    else if (e.kind === 'spesa' && past(e)) s.costi += e.amount;
    else if (e.kind === 'prevista') s.previste += e.amount;
  }
  for (const t of Object.values(st.time)) {
    const pid = t.project || st.tasks[t.task]?.project;
    const s = out[pid];
    if (!s) continue;
    s.min += Number(t.min) || 0;
    if (t.bill) s.minBill += Number(t.min) || 0;
    if (t.date > s.lastWork) s.lastWork = t.date;
  }
  for (const p of Object.values(st.projects)) {
    const s = out[p.id];
    const fee = Number(p.fee) || 0;
    const costPlan = Number(p.costPlan) || 0;
    const hoursPlan = Number(p.hoursPlan) || 0;
    s.fee = fee;
    for (const k of ['fatturato', 'incassato', 'costi', 'crediti', 'previste']) s[k] = round2(s[k]);
    s.daIncassare = round2(Math.max(0, fee - s.incassato));
    s.daFatturare = round2(Math.max(0, fee - s.fatturato));
    s.margine = round2(fee - s.costi); // margine atteso sul compenso concordato
    s.margineReale = round2(s.incassato - s.costi); // margine già incassato
    s.marginePct = fee ? (s.margine / fee) * 100 : 0;
    s.hours = s.min / 60;
    s.hoursPlan = hoursPlan;
    s.rateEff = s.hours > 0 ? round2(s.margine / s.hours) : null;
    s.ratePlan = hoursPlan > 0 ? round2((fee - costPlan) / hoursPlan) : null;
    const prog = Number(p.progress) || 0;
    // Stima a fine progetto: ore finali previste in base all'avanzamento dichiarato
    s.hoursProj = prog > 0 && s.hours > 0 ? s.hours / (prog / 100) : null;
    s.rateProj = s.hoursProj ? round2(s.margine / s.hoursProj) : null;
    // SAL: lavoro maturato in base all'avanzamento, confrontato con fatture e ore consumate
    s.progress = prog;
    s.maturato = round2((fee * prog) / 100);
    s.salDaFatturare = round2(Math.max(0, s.maturato - s.fatturato));
    s.hoursUsedPct = hoursPlan ? (s.hours / hoursPlan) * 100 : null;
    s.hoursAlert = hoursPlan > 0 && prog < 100 && s.hoursUsedPct > prog + 15; // ore che corrono più dell'avanzamento
    s.hoursDelta = hoursPlan ? s.hours - hoursPlan : null;
    s.costDelta = costPlan ? round2(s.costi - costPlan) : null;
    s.overdue = !!p.due && p.due < today() && !['completato', 'archiviato'].includes(p.status);
  }
  return out;
}

// Portafoglio: compensi concordati non ancora incassati sui progetti aperti
export function portfolio(st, stats, area) {
  let total = 0;
  let n = 0;
  for (const p of Object.values(st.projects)) {
    if (p.status === 'archiviato') continue;
    if (area && area !== 'all' && p.area !== area) continue;
    total += stats[p.id]?.daIncassare || 0;
    if (stats[p.id]?.daIncassare > 0) n++;
  }
  return { total: round2(total), n };
}

// ---------- Attività ----------
export const isDone = (t) => t.status === 'fatto';
export function taskBuckets(st, ref = today()) {
  const open = Object.values(st.tasks).filter((t) => !isDone(t));
  return {
    overdue: open.filter((t) => t.due && t.due < ref),
    today: open.filter((t) => t.due === ref),
    soon: open.filter((t) => t.due && t.due > ref && t.due <= addDays(ref, 7)),
    nodate: open.filter((t) => !t.due),
  };
}
export function nextOccurrence(due, rec) {
  if (!due || !rec) return '';
  if (rec === 'd') return addDays(due, 1);
  if (rec === 'w') return addDays(due, 7);
  if (rec === 'm') return addMonths(due, 1);
  if (rec === 'y') return addMonths(due, 12);
  return '';
}
export function taskTime(st) {
  const m = {};
  for (const e of Object.values(st.time)) if (e.task) m[e.task] = (m[e.task] || 0) + (Number(e.min) || 0);
  return m;
}

// Settimana corrente lun-dom come lista di date
export function weekDays(ref = today()) {
  const d = parse(ref);
  const wd = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - wd);
  const out = [];
  for (let i = 0; i < 7; i++) {
    out.push(iso(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}
