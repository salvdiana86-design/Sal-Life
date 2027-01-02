// Panoramica di Guido e del modulo ATLAS per la home: priorità, in corso, scadenze, errori.
// Legge solo ciò che c'è già: proposte e incarichi (archivio di Regia) e il Diario del registro
// condiviso (copia di sola lettura). Nessun dato economico, nessun dato di Netto Pro.
import * as store from './store.js';
import * as U from './util.js';
import * as R from './registro.js';

const H = 3600000;
const clip = (s, n = 110) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};
const ageH = (stamp, now) => {
  const ms = R.stampMs(stamp);
  return Number.isFinite(ms) ? (now - ms) / H : NaN;
};
const isoAgeH = (iso, now) => (iso ? (now - Date.parse(iso)) / H : NaN);
const when = (stamp) => {
  if (!stamp) return '';
  const d = stamp.slice(0, 10);
  return `${U.relDay(d)}${stamp.length > 10 ? ' ' + stamp.slice(11) : ''}`;
};

export function overview(st = store.state(), now = Date.now()) {
  const t = U.today();
  const linked = R.linked();
  const conn = R.connected();
  const l = linked ? R.last() : null;
  const g = R.guido();
  const props = Object.values(st.proposals || {});
  const incs = Object.values(st.incarichi || {}).filter((i) => (!linked || i.sheetId === R.sheet()?.id) && !i.mergedInto);
  const pri = [];
  const run = [];
  const due = [];
  const err = [];

  // ---------- Priorità: cosa aspetta una tua decisione ----------
  const pending = props.filter((p) => p.status === 'pending').sort((a, b) => (a.fields?.due || '9999').localeCompare(b.fields?.due || '9999') || (b.confidence ?? 0) - (a.confidence ?? 0));
  const unread = incs.filter((i) => i.atlas?.state === 'completato' && !i.readAt).sort((a, b) => (b.atlas.completedAt || '').localeCompare(a.atlas.completedAt || ''));
  for (const i of unread) pri.push({ lvl: 'ok', title: `Risultato pronto: ${R.actionOf(i.action)?.label || i.action}`, sub: `${clip(i.name, 60)} · ${clip(i.atlas.result, 90) || 'apri per leggerlo'}`, inc: i.id, tag: 'Guido' });
  if (pending.length) {
    pri.push({ lvl: 'info', title: `${pending.length} ${pending.length === 1 ? 'proposta di ATLAS da valutare' : 'proposte di ATLAS da valutare'}`, sub: pending.slice(0, 3).map((p) => clip(p.fields?.name || p.fields?.title || p.key, 40)).join(' · '), go: '#proposte', tag: 'ATLAS' });
  }
  const upd = pending.filter((p) => p.type === 'update').length;
  if (upd) pri.push({ lvl: 'warn', title: `${upd} ${upd === 1 ? 'modifica arrivata' : 'modifiche arrivate'} dal registro`, sub: 'Righe già accettate che ATLAS ha riscritto: approvi tu', go: '#proposte', tag: 'ATLAS' });

  // ---------- In corso: incarichi aperti e monitoraggi attivi ----------
  for (const i of incs.filter(R.open).sort((a, b) => (R.order(a) < R.order(b) ? 1 : -1))) {
    const s = i.atlas?.state || '';
    run.push({ lvl: s === 'in_lavorazione' ? 'info' : '', title: `${R.actionOf(i.action)?.name || i.action} · ${clip(i.name, 50)}`, sub: `${R.STATES[s] || 'Richiesto'}${i.atlas?.updatedAt ? ' · ' + when(i.atlas.updatedAt) : ' · richiesto ' + when(i.requestedAt)}${!i.out?.row ? ' · da scrivere nel foglio' : ''}`, inc: i.id, tag: 'Guido' });
  }
  const mons = g.monitors.filter((m) => m.status === 'attivo' || m.status === 'errore');
  for (const m of mons.sort((a, b) => (a.nextCheck || '9999').localeCompare(b.nextCheck || '9999'))) {
    if (m.status === 'errore') continue; // va negli errori
    run.push({ lvl: '', title: m.name, sub: [R.MODULES[m.module], m.frequency, m.lastCheck && 'ultimo controllo ' + when(m.lastCheck), m.nextCheck && 'prossimo ' + when(m.nextCheck)].filter(Boolean).join(' · '), url: m.url, detail: m.lastFinding, tag: 'monitoraggio' });
  }

  // ---------- Scadenze: prossimi 14 giorni e già passate ----------
  const horizon = U.addDays(t, 14);
  const add = (date, item) => date && date <= horizon && due.push({ date, ...item });
  for (const p of pending) if (p.fields?.due && /^\d{4}-\d{2}-\d{2}$/.test(p.fields.due)) add(p.fields.due, { title: clip(p.fields.name || p.fields.title || p.key, 60), sub: 'proposta in coda', go: '#proposte', tag: 'ATLAS' });
  const fromAtlas = new Set(props.filter((p) => p.status === 'accepted' && p.result?.coll === 'opps').map((p) => p.result.id));
  for (const id of fromAtlas) {
    const o = st.opps[id];
    if (o?.due && U.OPP_OPEN.includes(o.stage)) add(o.due, { title: clip(o.name, 60), sub: 'opportunità da ATLAS', opp: id, tag: 'ATLAS' });
  }
  for (const r of g.reminders.filter((x) => x.status === 'aperto' && x.due)) add(r.due.slice(0, 10), { title: clip(r.title, 60), sub: `promemoria di Guido${r.due.length > 10 ? ' · ' + r.due.slice(11) : ''}`, detail: r.note, tag: 'Guido' });
  due.sort((a, b) => a.date.localeCompare(b.date));
  for (const d of due) d.lvl = d.date < t ? 'late' : d.date <= U.addDays(t, 2) ? 'warn' : '';

  // ---------- Errori e segnali da controllare ----------
  if (!linked) {
    if (incs.length || props.some((p) => p.sheet)) err.push({ lvl: 'warn', title: 'Registro di ATLAS scollegato', sub: 'Regia non legge più il foglio: ricollegalo in Impostazioni', go: '#impostazioni' });
  } else {
    if (l?.error) err.push({ lvl: 'late', title: 'Sincronizzazione del registro non riuscita', sub: clip(l.error, 140), act: 'sync' });
    if (!conn) err.push({ lvl: 'warn', title: 'Accesso a Google da rinnovare', sub: 'Finché non ricolleghi, Regia non legge il lavoro di Guido', act: 'connect' });
    const la = isoAgeH(l?.at, now);
    if (!l) err.push({ lvl: 'info', title: 'Registro mai sincronizzato su questo dispositivo', sub: 'Tocca per leggerlo adesso', act: conn ? 'sync' : 'connect' });
    else if (la > 24 && !l.error) err.push({ lvl: 'warn', title: 'Registro non sincronizzato da più di un giorno', sub: `Ultima lettura ${U.relDay(l.at.slice(0, 10))}`, act: conn ? 'sync' : 'connect' });
    if (l?.warnings?.length) err.push({ lvl: 'info', title: `${l.warnings.length} ${l.warnings.length === 1 ? 'avviso' : 'avvisi'} nell'ultima lettura del registro`, sub: clip(l.warnings[0], 120), go: '#impostazioni' });
  }
  for (const i of incs.filter((x) => x.atlas?.state === 'errore')) err.push({ lvl: 'late', title: `Incarico non riuscito: ${R.actionOf(i.action)?.label || i.action}`, sub: `${clip(i.name, 50)} · ${clip(i.atlas.errors, 90) || 'Guido non ha scritto il motivo'}`, inc: i.id, tag: 'Guido' });
  for (const i of incs.filter((x) => R.open(x) && !x.atlas?.state && x.out?.row)) {
    const h = ageH(i.requestedAt, now);
    if (h > 48) err.push({ lvl: 'warn', title: 'Incarico non ancora preso in carico', sub: `${clip(i.name, 50)} · richiesto ${when(i.requestedAt)}`, inc: i.id, tag: 'Guido' });
  }
  // un'esecuzione con errori o parziale non conta più se dopo ce n'è una riuscita dello stesso modulo
  const lastOk = {};
  for (const x of g.runs) if (x.status === 'ok' && (!lastOk[x.module] || x.startedAt > lastOk[x.module])) lastOk[x.module] = x.startedAt;
  const recent = g.runs.filter((x) => ageH(x.startedAt, now) <= 24 * 7 && !(lastOk[x.module] && x.startedAt < lastOk[x.module]));
  for (const x of recent.filter((x) => x.status === 'errore').slice(0, 3)) err.push({ lvl: 'late', title: `Esecuzione con errori: ${x.name}`, sub: `${R.MODULES[x.module]} · ${when(x.startedAt)} · ${clip(x.errors.join(' · ') || x.summary, 100)}`, run: x.key, tag: R.MODULES[x.module] });
  for (const x of recent.filter((x) => x.status === 'parziale').slice(0, 2)) err.push({ lvl: 'warn', title: `Esecuzione parziale: ${x.name}`, sub: `${R.MODULES[x.module]} · ${when(x.startedAt)} · ${clip(x.errors.join(' · ') || x.summary, 100)}`, run: x.key, tag: R.MODULES[x.module] });
  if (linked && g.runs.length) {
    const h = ageH(g.runs[0].startedAt, now);
    if (h > 36) err.push({ lvl: 'warn', title: 'Nessuna esecuzione recente di Guido', sub: `L'ultima è di ${when(g.runs[0].startedAt)}: controlla l'automazione in ChatGPT`, tag: 'Guido' });
  }
  for (const m of g.monitors.filter((m) => m.status === 'errore')) err.push({ lvl: 'late', title: `Monitoraggio in errore: ${m.name}`, sub: clip(m.error || m.lastFinding, 120) || 'Guido non ha scritto il motivo', url: m.url, tag: 'monitoraggio' });
  for (const m of g.monitors.filter((m) => m.status === 'attivo' && m.nextCheck && ageH(m.nextCheck, now) > 24)) err.push({ lvl: 'warn', title: `Monitoraggio in ritardo: ${m.name}`, sub: `Il controllo era previsto ${when(m.nextCheck)}`, url: m.url, tag: 'monitoraggio' });
  const rank = { late: 0, warn: 1, info: 2, ok: 3, '': 4 };
  err.sort((a, b) => rank[a.lvl] - rank[b.lvl]);

  return {
    linked,
    connected: conn,
    sheet: R.sheet(),
    lastSync: l?.at || '',
    lastRun: g.runs[0] || null,
    counts: { monitors: g.monitors.filter((m) => m.status === 'attivo').length, open: incs.filter(R.open).length },
    pri,
    run,
    due,
    err,
  };
}
