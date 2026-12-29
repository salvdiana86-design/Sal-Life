// Tutti i calcoli economici e di tempo. Funzioni pure: ricevono lo stato e restituiscono numeri.
//
// Definizioni (le stesse mostrate nell'app):
//  - Compenso concordato: quanto spetta a te per un progetto (non il budget complessivo).
//  - Incassi: le entrate, alla data dell'incasso, assegnabili a una commessa.
//  - Entrate previste: entrate attese con una data.
//  - Spese varie: tutte le spese tranne tasse e Inarcassa (in automatico).
//  - Spese generali: tasse e Inarcassa.
//  - Margine operativo: incassi − spese varie. Netto di cassa: margine − spese generali.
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
  t.nettoCassa = round2(t.margine - t.fiscale);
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
  return e.area || st.projects[e.project]?.area || st.projects[st.tasks[e.task]?.project]?.area || st.tasks[e.task]?.area || st.opps?.[e.opp]?.area || '';
}
export function timeStats(st, range, area) {
  const res = { min: 0, bill: 0, dev: 0, byArea: Object.fromEntries([...AREA_IDS.map((a) => [a, 0]), ['', 0]]), byDay: {}, entries: [] };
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
    // lavoro maturato (compenso × avanzamento) non ancora incassato
    s.salDaFatturare = round2(Math.max(0, s.maturato - Math.max(s.fatturato, s.incassato)));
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

// ---------- Fase 2: netto stimato, obiettivi, pipeline, CRM ----------
import { norm, OPP_OPEN, AREA_IDS } from './util.js';

// Stessa formula di Netto Pro per ogni incasso P.IVA (regime forfettario):
// bollo 2 € (se a carico del cliente) sopra 77,47 € di compenso, contributo integrativo scorporato, reddito = onorario × coefficiente,
// contributo soggettivo sul reddito, imposta sostitutiva su (reddito − soggettivo).
export const NETTO_DEFAULTS = { coefficiente: 78, aliquota: 15, soggettivo: 14.5, integrativo: 4, bolloAlCliente: true };
export function taxParams(st, netto) {
  const t = st.settings.tax;
  if (t && t.source === 'manuale') return { ...t, label: 'parametri inseriti da te' };
  if ((t && t.source === 'netto') || (!t && netto?.items)) {
    if (!netto?.items) return t?.last ? { ...t.last, label: 'ultimi parametri letti da Netto Pro' } : null;
    return { ...NETTO_DEFAULTS, ...(netto.piva || {}), source: 'netto', label: netto.piva ? 'parametri di Netto Pro' : 'valori predefiniti di Netto Pro' };
  }
  return null;
}
export function breakdown(totale, p) {
  const n = Math.max(0, round2(totale));
  const bollo = p.bolloAlCliente && n > 79.47 ? 2 : 0;
  const onorario = round2((n - bollo) / (1 + (Number(p.integrativo) || 0) / 100));
  const integrativo = round2(n - bollo - onorario);
  const reddito = (onorario * (Number(p.coefficiente) || 0)) / 100;
  const soggettivo = round2((reddito * (Number(p.soggettivo) || 0)) / 100);
  const imposta = round2((Math.max(0, reddito - soggettivo) * (Number(p.aliquota) || 0)) / 100);
  const tasse = round2(imposta + soggettivo + integrativo + bollo);
  return { totale: n, onorario, integrativo, bollo, soggettivo, imposta, tasse, netto: round2(n - tasse) };
}
// Quota di un incasso che resta dopo tasse e contributi (per calcolare gli incassi necessari)
export const netShare = (p) => (p ? breakdown(1000, p).netto / 1000 : null);

export function netIncome(ledger, range, area, p) {
  if (!p) return null;
  const r = { incassi: 0, tasse: 0, imposta: 0, soggettivo: 0, integrativo: 0, bollo: 0, spese: 0 };
  let spAll = 0;
  let incAll = 0;
  let spNone = 0;
  for (const e of ledger) {
    if (!inRange(e.date, range)) continue;
    if (e.kind === 'incasso') {
      incAll += e.amount;
      if (area && area !== 'all' && e.area !== area) continue;
      const b = breakdown(e.amount, p);
      r.incassi += b.totale;
      for (const k of ['tasse', 'imposta', 'soggettivo', 'integrativo', 'bollo']) r[k] += b[k];
    } else if (e.kind === 'spesa' && !e.future) {
      spAll += e.amount;
      if (!e.area) spNone += e.amount;
      if (area && area !== 'all' && e.area === area) r.spese += e.amount;
    }
  }
  // le spese generali (senza area) si dividono tra le aree in proporzione agli incassi
  if (area && area !== 'all') r.spese += incAll ? (spNone * r.incassi) / incAll : 0;
  else r.spese = spAll;
  for (const k in r) r[k] = round2(r[k]);
  r.netto = round2(r.incassi - r.tasse - r.spese);
  return r;
}
export function monthsIn(range) {
  return monthsBetween(range.from, range.to).length;
}

// ---------- Opportunità ----------
export function oppStats(st, area, ref = today()) {
  const ok = (o) => !area || area === 'all' || o.area === area;
  const all = Object.values(st.opps).filter(ok);
  const active = all.filter((o) => OPP_OPEN.includes(o.stage));
  const yearFrom = ref.slice(0, 4) + '-01-01';
  const won = all.filter((o) => o.stage === 'acquisita' && (o.closed || '') >= yearFrom);
  const from12 = addMonths(ref, -12);
  const closed12 = all.filter((o) => ['acquisita', 'persa'].includes(o.stage) && (o.closed || '') >= from12);
  const won12 = closed12.filter((o) => o.stage === 'acquisita');
  return {
    active,
    potenziale: round2(active.reduce((a, o) => a + (Number(o.amount) || 0), 0)),
    ponderato: round2(active.reduce((a, o) => a + ((Number(o.amount) || 0) * (Number(o.prob) || 0)) / 100, 0)),
    wonYear: won,
    wonYearValue: round2(won.reduce((a, o) => a + (Number(o.amount) || 0), 0)),
    winRate: closed12.length ? Math.round((won12.length / closed12.length) * 100) : null,
    dueSoon: active.filter((o) => o.due && o.due >= ref && o.due <= addDays(ref, 30)).sort((a, b) => a.due.localeCompare(b.due)),
    overdue: active.filter((o) => o.due && o.due < ref),
    noAction: active.filter((o) => !o.nextAction),
  };
}
// Previsione mese per mese: crediti, entrate previste e opportunità aperte pesate per la probabilità
export function forecastAll(ledger, st, area, months = 6) {
  const f = forecast(ledger, area, months);
  const idx = new Map(f.rows.map((r, i) => [r.key, i]));
  let undated = 0;
  for (const r of f.rows) r.pipeline = 0;
  for (const o of Object.values(st.opps)) {
    if (!OPP_OPEN.includes(o.stage)) continue;
    if (area && area !== 'all' && o.area !== area) continue;
    const v = ((Number(o.amount) || 0) * (Number(o.prob) || 0)) / 100;
    if (!v) continue;
    const when = o.expected || '';
    const k = when ? (when < today() ? f.rows[0].key : monthKey(when)) : '';
    if (k && idx.has(k)) f.rows[idx.get(k)].pipeline += v;
    else if (!k) undated += v;
  }
  for (const r of f.rows) {
    r.pipeline = round2(r.pipeline);
    r.all = round2(r.total + r.pipeline);
  }
  f.pipelineTotal = round2(f.rows.reduce((a, r) => a + r.pipeline, 0));
  f.undated = round2(undated);
  return f;
}

// ---------- Contatti ----------
export function contactLinks(st, ledger, c) {
  const n = norm(c.name);
  const projects = Object.values(st.projects).filter((p) => p.contact === c.id || (n && norm(p.client) === n));
  const pids = new Set(projects.map((p) => p.id));
  const opps = Object.values(st.opps).filter((o) => o.contact === c.id || (n && norm(o.ente) === n));
  let incassato = 0;
  let fatturato = 0;
  let crediti = 0;
  for (const e of ledger) {
    if (e.derived) continue;
    const mine = pids.has(e.project) || (n && norm(e.client) === n);
    if (!mine) continue;
    if (e.kind === 'incasso') incassato += e.amount;
    if (e.kind === 'fattura') {
      fatturato += e.amount;
      if (!e.paid) crediti += e.amount;
    }
  }
  return { projects, opps, incassato: round2(incassato), fatturato: round2(fatturato), crediti: round2(crediti) };
}

// ---------- Obiettivi ----------
export const GOAL_METRICS = [
  { id: 'netto', name: 'Reddito netto stimato', unit: '€' },
  { id: 'incassi', name: 'Incassi', unit: '€' },
  { id: 'margine', name: 'Margine operativo', unit: '€' },
  { id: 'netto_cassa', name: 'Netto di cassa (dopo spese generali)', unit: '€' },
  { id: 'ore', name: 'Ore lavorate', unit: 'h' },
  { id: 'ore_fatt', name: 'Ore fatturabili', unit: 'h' },
  { id: 'ore_dev', name: 'Ore per nuove opportunità', unit: 'h' },
  { id: 'valore_acq', name: 'Valore incarichi acquisiti', unit: '€' },
  { id: 'opp_acq', name: 'Opportunità acquisite', unit: 'n' },
  { id: 'nuovi_progetti', name: 'Nuovi progetti avviati', unit: 'n' },
  { id: 'manuale', name: 'Altro (valore inserito a mano)', unit: '' },
];
export const GOAL_PERIODS = [
  { id: 'mese', name: 'Mensile' },
  { id: 'trimestre', name: 'Trimestrale' },
  { id: 'anno', name: 'Annuale' },
];
export function goalValue(g, st, ledger, range, p) {
  const area = g.area || 'all';
  switch (g.metric) {
    case 'netto': {
      const n = netIncome(ledger, range, area, p);
      return n ? n.netto : null;
    }
    case 'incassi':
      return totals(ledger, range, area).incassi;
    case 'fatturato':
      return totals(ledger, range, area).fatturato;
    case 'margine':
      return totals(ledger, range, area).margine;
    case 'netto_cassa':
      return totals(ledger, range, area).nettoCassa;
    case 'ore':
      return round2(timeStats(st, range, area).min / 60);
    case 'ore_fatt':
      return round2(timeStats(st, range, area).bill / 60);
    case 'ore_dev':
      return round2(timeStats(st, range, area).dev / 60);
    case 'valore_acq':
    case 'opp_acq': {
      const w = Object.values(st.opps).filter((o) => o.stage === 'acquisita' && inRange(o.closed, range) && (area === 'all' || o.area === area));
      return g.metric === 'opp_acq' ? w.length : round2(w.reduce((a, o) => a + (Number(o.amount) || 0), 0));
    }
    case 'nuovi_progetti':
      return Object.values(st.projects).filter((x) => inRange(x.start || iso(new Date(x.c || 0)), range) && (area === 'all' || x.area === area)).length;
    default:
      return Number(g.current) || 0;
  }
}
// Andamento di un obiettivo: periodo in corso e i precedenti
export function goalHistory(g, st, ledger, p, n = 6) {
  const out = [];
  let ref = today();
  for (let i = 0; i < n; i++) {
    const r = periodRange(g.period, ref);
    out.unshift({ range: r, value: goalValue(g, st, ledger, r, p) });
    ref = addDays(r.from, -1);
  }
  return out;
}
// Ore per area, per la distribuzione effettiva del tempo
export function areaShares(values) {
  const tot = AREA_IDS.reduce((a, k) => a + (values[k] || 0), 0);
  const out = {};
  for (const k of AREA_IDS) out[k] = tot ? ((values[k] || 0) / tot) * 100 : 0;
  return out;
}

// Cliente di un'attività: il suo, altrimenti quello del progetto
export const taskClient = (t, st) => t.client || st.projects[t.project]?.client || '';

// ---------- Carico di lavoro ----------
// Area di un'attività: quella del progetto, altrimenti la sua
export const taskArea = (st, t) => st.projects[t.project]?.area || t.area || '';
// Giorno per giorno: attività aperte in scadenza e ore stimate ancora da fare,
// confrontate con le ore disponibili (ore settimanali / 5 nei giorni feriali).
export function workload(st, from, n = 7, area = 'all') {
  const tt = taskTime(st);
  const cap = ((Number(st.settings.weeklyHours) || 40) / 5) * 60;
  const days = [];
  for (let i = 0; i < n; i++) {
    const d = addDays(from, i);
    const wd = parse(d).getDay();
    days.push({ date: d, tasks: [], min: 0, noEst: 0, cap: wd === 0 || wd === 6 ? 0 : cap });
  }
  const idx = new Map(days.map((x, i) => [x.date, i]));
  for (const t of Object.values(st.tasks)) {
    if (isDone(t) || !t.due || !idx.has(t.due)) continue;
    if (area && area !== 'all' && taskArea(st, t) !== area) continue;
    const day = days[idx.get(t.due)];
    day.tasks.push(t);
    const est = Number(t.est) || 0;
    if (est) day.min += Math.max(0, est - (tt[t.id] || 0));
    else day.noEst++;
  }
  for (const day of days) {
    day.tasks.sort((a, b) => (a.prio === 'alta' ? 0 : 1) - (b.prio === 'alta' ? 0 : 1) || (a.time || '99').localeCompare(b.time || '99'));
    day.over = day.min > day.cap;
  }
  return days;
}

// ---------- Entità ----------
// Entità predefinita per un'area: quella che la indica tra le sue aree, altrimenti Salvatore
export function defaultEntity(st, area) {
  const list = Object.values(st.entities || {}).filter((e) => e.status !== 'cessata');
  return (area && list.find((e) => (e.defaultAreas || []).includes(area))?.id) || (st.entities?.salvatore ? 'salvatore' : list[0]?.id || '');
}
// Entità contraente di un progetto o di un'opportunità (quella scelta, altrimenti la predefinita dell'area)
export const entityOf = (st, rec) => (rec?.entity && st.entities?.[rec.entity] ? rec.entity : defaultEntity(st, rec?.area));
