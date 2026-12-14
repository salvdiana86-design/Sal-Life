// Schede e moduli di inserimento: progetti, attività, movimenti, ore, movimenti di Netto.
import * as store from './store.js';
import * as U from './util.js';
import * as ui from './ui.js';
import * as calc from './calc.js';
import { getNetto } from './sync.js';
import { assignment } from './netto.js';

const { esc, AREAS, fmtEur, fmtDate, fmtMin, today } = U;
let ctxFn = () => ({});
export function setContext(f) {
  ctxFn = f;
}
export const ctx = () => ctxFn();

// ---------- Inserimento rapido attività: "Chiamare Iovino domani 15:30 !alta #battipaglia" ----------
const WD = { dom: 0, domenica: 0, lun: 1, lunedi: 1, lunedì: 1, mar: 2, martedi: 2, martedì: 2, mer: 3, mercoledi: 3, mercoledì: 3, gio: 4, giovedi: 4, giovedì: 4, ven: 5, venerdi: 5, venerdì: 5, sab: 6, sabato: 6 };
export function parseQuick(text, ref = today()) {
  let t = ' ' + text + ' ';
  const out = { title: '', due: '', time: '', prio: '', project: '' };
  const take = (re, f) => {
    const m = t.match(re);
    if (m) {
      f(m);
      t = t.replace(m[0], ' ');
    }
  };
  take(/\s!(alta|media|bassa)?(?=\s)/i, (m) => (out.prio = (m[1] || 'alta').toLowerCase()));
  take(/\s#([\p{L}\d_\-.]+)/u, (m) => {
    const q = U.norm(m[1]).replace(/[-_]/g, ' ');
    const p = store.list('projects').filter((p) => p.status !== 'archiviato').find((p) => U.norm(p.name).includes(q) || U.norm(p.client).includes(q));
    if (p) out.project = p.id;
    else t += ' ' + m[0].trim();
  });
  take(/\s(?:alle\s|ore\s|h)?(\d{1,2})[:.](\d{2})(?=\s)/i, (m) => (out.time = `${m[1].padStart(2, '0')}:${m[2]}`));
  take(/\s(?:alle|ore)\s(\d{1,2})(?=\s)/i, (m) => (out.time = `${m[1].padStart(2, '0')}:00`));
  take(/\s(oggi|stasera)(?=\s)/i, () => (out.due = ref));
  take(/\sdopodomani(?=\s)/i, () => (out.due = U.addDays(ref, 2)));
  take(/\sdomani(?=\s)/i, () => (out.due = U.addDays(ref, 1)));
  take(/\stra\s(\d+)\s(giorni|gg|settimane)(?=\s)/i, (m) => (out.due = U.addDays(ref, Number(m[1]) * (/sett/i.test(m[2]) ? 7 : 1))));
  take(/\s(?:settimana prossima|prossima settimana)(?=\s)/i, () => (out.due = U.addDays(U.startOfWeek(ref), 7)));
  take(/\s(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=\s)/, (m) => {
    let y = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : Number(ref.slice(0, 4));
    let d = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    if (!m[3] && d < ref) d = `${y + 1}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    out.due = d;
  });
  take(/\s(?:(?:entro|per|di|il|lo)\s)?(lun(?:edi|edì)?|mar(?:tedi|tedì)?|mer(?:coledi|coledì)?|gio(?:vedi|vedì)?|ven(?:erdi|erdì)?|sab(?:ato)?|dom(?:enica)?)(?=\s)/i, (m) => {
    const k = m[1].toLowerCase();
    const wd = WD[k] ?? WD[k.slice(0, 3)];
    const cur = U.parse(ref).getDay();
    let diff = (wd - cur + 7) % 7;
    if (diff === 0) diff = 7;
    out.due = U.addDays(ref, diff);
  });
  if (out.time && !out.due) out.due = ref;
  out.title = t.replace(/\s+/g, ' ').trim();
  return out;
}

export function quickTask(text, extra = {}) {
  const q = parseQuick(text);
  if (!q.title) return null;
  const rec = store.put('tasks', {
    title: q.title,
    project: extra.project || q.project || '',
    fase: extra.fase || '',
    due: q.due || extra.due || '',
    time: q.time || '',
    prio: q.prio || 'media',
    status: 'da_fare',
    est: 0,
    rec: '',
    notes: '',
  });
  return rec;
}

// ---------- Attività ----------
const FASI_STD = ['Sopralluogo e rilievo', 'Progetto preliminare', 'Progetto definitivo', 'Progetto esecutivo', 'Pratiche e autorizzazioni', 'Computo e preventivo', 'Direzione lavori', 'Contabilità lavori', 'Chiusura e collaudo'];
function fasiOf(pid) {
  const s = new Set(FASI_STD);
  for (const t of store.list('tasks')) if (t.fase && (!pid || t.project === pid)) s.add(t.fase);
  return [...s];
}
// Nomi di clienti già usati (progetti, contatti, attività, movimenti), per i suggerimenti
export function clientNames() {
  const all = [...store.list('projects').map((p) => p.client), ...store.list('contacts').map((c) => c.name), ...store.list('tasks').map((t) => t.client), ...store.list('moves').map((m) => m.client)];
  const seen = new Map();
  for (const c of all) if (c && !seen.has(U.norm(c))) seen.set(U.norm(c), c.trim());
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'it'));
}

export function openTask(id, defaults = {}) {
  const t = id ? store.get('tasks', id) : { status: 'da_fare', prio: 'media', due: '', ...defaults };
  if (!t) return;
  const body = `<div class="fgrid">
    ${ui.fText('title', 'Attività', t.title, { full: true, req: true, af: !id, ph: 'Cosa devi fare' })}
    ${ui.fTextarea('notes', 'Note', t.notes, { rows: 2, ph: 'Prossima azione, dettagli…' })}
    ${ui.fProject('project', 'Progetto', t.project)}
    ${ui.fText('client', 'Cliente', t.client, { list: 'tcli-list', ph: store.get('projects', t.project)?.client || 'Facoltativo', hint: 'Se lo lasci vuoto vale quello del progetto' })}
    ${ui.fText('fase', 'Fase', t.fase, { list: 'fasi-list', ph: 'Es. Progetto definitivo' })}
    ${ui.fDate('due', 'Scadenza', t.due)}
    ${ui.fText('time', 'Ora (facoltativa)', t.time, { type: 'time' })}
    ${ui.fSelect('prio', 'Priorità', t.prio || 'media', U.PRIORITIES.map((p) => [p.id, p.name]))}
    ${ui.fSelect('status', 'Stato', t.status || 'da_fare', U.TASK_STATUS.map((p) => [p.id, p.name]))}
    ${ui.fDur('est', 'Tempo stimato', t.est, { hint: 'Ore:minuti, es. 2:00' })}
    ${ui.fSelect('rec', 'Ripetizione', t.rec || '', U.RECURRENCE.map((p) => [p.id, p.name]))}
    ${ui.fArea('area', 'Area (se senza progetto)', t.area)}
    ${id ? `<div class="field"><span>Tempo effettivo</span><div class="num" style="padding:7px 0">${fmtMin(calc.taskTime(store.state())[id] || 0)}</div></div>` : ''}
  </div><datalist id="fasi-list">${fasiOf(t.project).map((f) => `<option value="${esc(f)}">`).join('')}</datalist><datalist id="tcli-list">${clientNames().map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
  ${id ? `<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap"><button type="button" class="btn sm" data-act="timer">${ui.icon('play')}Avvia timer</button><button type="button" class="btn sm" data-act="time">${ui.icon('clock')}Registra ore</button><span style="flex:1"></span><button type="button" class="btn sm danger" data-act="del">${ui.icon('trash')}Elimina</button></div>` : ''}`;
  ui.modal({
    title: id ? 'Attività' : 'Nuova attività',
    body,
    ok: id ? 'Salva' : 'Aggiungi',
    onOk: (f) => {
      const v = ui.readForm(f);
      if (!v.title) throw new Error("Scrivi il titolo dell'attività");
      const wasDone = t.status === 'fatto';
      const rec = store.put('tasks', { ...t, ...v, id: t.id });
      if (!wasDone && v.status === 'fatto') completeTask(rec.id, true);
      ui.toast(id ? 'Attività salvata' : 'Attività aggiunta');
    },
    onOpen: (m, close) => {
      m.querySelector('[data-act=del]')?.addEventListener('click', async () => {
        if (await ui.confirmDialog({ title: 'Eliminare questa attività?', text: 'Le ore già registrate restano, ma senza attività collegata.', ok: 'Elimina' })) {
          store.remove('tasks', id);
          close();
          ui.toast('Attività eliminata');
        }
      });
      m.querySelector('[data-act=timer]')?.addEventListener('click', () => {
        close();
        startTimer({ task: id, project: t.project });
      });
      m.querySelector('[data-act=time]')?.addEventListener('click', () => {
        close();
        openTime(null, { task: id, project: t.project });
      });
    },
  });
}

// Completa un'attività; se si ripete, crea la prossima
export function completeTask(id, already) {
  const t = store.get('tasks', id);
  if (!t) return;
  if (!already) store.patch('tasks', id, { status: 'fatto', done: today() });
  else if (!t.done) store.patch('tasks', id, { done: today() });
  if (t.rec && t.due) {
    const next = calc.nextOccurrence(t.due, t.rec);
    store.put('tasks', { ...t, id: undefined, c: undefined, due: next, status: 'da_fare', done: '', gcalId: undefined });
    ui.toast(`Fatto. Prossima: ${U.fmtDateShort(next)}`);
  } else if (!already) {
    ui.toast('Attività completata', { action: 'Annulla', onAction: () => store.patch('tasks', id, { status: 'da_fare', done: '' }) });
  }
}
export function toggleTask(id) {
  const t = store.get('tasks', id);
  if (!t) return;
  if (t.status === 'fatto') store.patch('tasks', id, { status: 'da_fare', done: '' });
  else completeTask(id);
}

// ---------- Movimenti economici ----------
export function openMove(id, type, defaults = {}) {
  const m0 = id ? store.get('moves', id) : { type, date: today(), ...defaults };
  if (!m0) return;
  const tp = m0.type;
  const catOpts = [
    [U.SPESE_VARIE, 'Spese varie'],
    [U.SPESE_GENERALI, 'Spese generali (tasse e Inarcassa)'],
  ];
  const curCat = U.FISCAL_CATS.includes(m0.cat) ? U.SPESE_GENERALI : U.SPESE_VARIE;
  const clients = clientNames();
  let fields = '';
  if (tp === 'fattura')
    fields = `${ui.fDate('date', 'Data emissione', m0.date, { req: true })}${ui.fText('number', 'Numero', m0.number, { ph: 'Es. 12/2026' })}
      ${ui.fEur('amount', 'Importo del tuo compenso', m0.amount, { req: true, af: !id, hint: 'Quanto spetta a te, senza IVA' })}${ui.fText('client', 'Cliente', m0.client, { list: 'cli-list' })}
      ${ui.fDate('due', 'Scadenza pagamento', m0.due)}${ui.fDate('paid', 'Incassata il', m0.paid, { hint: 'Lascia vuoto se non è ancora pagata' })}`;
  else if (tp === 'incasso')
    fields = `${ui.fDate('date', 'Data incasso', m0.date, { req: true })}${ui.fEur('amount', 'Importo', m0.amount, { req: true, af: !id })}
      ${ui.fProject('project', 'Commessa', m0.project, { none: 'Nessuna commessa' })}${ui.fText('client', 'Da chi', m0.client, { list: 'cli-list' })}${ui.fText('label', 'Descrizione', m0.label, { ph: 'Es. acconto, saldo…' })}`;
  else if (tp === 'prevista')
    fields = `${ui.fDate('date', 'Data prevista', m0.date, { req: true })}${ui.fEur('amount', 'Importo previsto', m0.amount, { req: true, af: !id })}
      ${ui.fText('client', 'Da chi', m0.client, { list: 'cli-list' })}${ui.fText('label', 'Descrizione', m0.label, { ph: 'Es. saldo a consegna' })}`;
  else
    fields = `${ui.fDate('date', 'Data', m0.date, { req: true })}${ui.fEur('amount', 'Importo', m0.amount, { req: true, af: !id })}
      ${ui.fSelect('cat', 'Tipo di spesa', curCat, catOpts)}${ui.fText('label', 'Fornitore o descrizione', m0.label)}
      ${ui.fSelect('rec', 'Ricorrente', m0.rec || '', [['', 'No, una volta'], ['m', 'Ogni mese'], ['y', 'Ogni anno']])}${ui.fDate('until', 'Fino al (se ricorrente)', m0.until)}`;
  const extra = tp === 'spesa' ? '' : `${tp === 'incasso' ? '' : ui.fProject('project', 'Commessa', m0.project)}${ui.fArea('area', 'Area (se senza commessa)', m0.area)}`;
  const body = `<div class="fgrid">${fields}${extra}${ui.fTextarea('notes', 'Note', m0.notes, { rows: 2 })}</div>
    <datalist id="cli-list">${clients.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
    ${id ? `<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">${tp === 'prevista' ? `<button type="button" class="btn sm" data-act="conv">${ui.icon('ok')}Segna come incassata</button>` : ''}<span style="flex:1"></span><button type="button" class="btn sm danger" data-act="del">${ui.icon('trash')}Elimina</button></div>` : ''}`;
  ui.modal({
    title: id ? U.MOVE_TYPES[tp] : { fattura: 'Nuova fattura', incasso: 'Nuovo incasso', spesa: 'Nuova spesa', prevista: 'Nuova entrata prevista' }[tp],
    body,
    onOk: (f) => {
      const v = ui.readForm(f);
      if (!v.amount) throw new Error("Inserisci l'importo");
      if (!v.date) throw new Error('Inserisci la data');
      if (tp === 'spesa') {
        v.area = '';
        v.project = m0.project || '';
      }
      store.put('moves', { ...m0, ...v, type: tp, id: m0.id });
      ui.toast('Salvato');
    },
    onOpen: (m, close) => {
      m.querySelector('[data-act=del]')?.addEventListener('click', async () => {
        if (await ui.confirmDialog({ title: 'Eliminare questo movimento?', text: "L'operazione non si può annullare.", ok: 'Elimina' })) {
          store.remove('moves', id);
          close();
        }
      });
      m.querySelector('[data-act=conv]')?.addEventListener('click', () => {
        close();
        const v = store.get('moves', id);
        store.remove('moves', id);
        openMove(null, 'incasso', { amount: v.amount, client: v.client, project: v.project, area: v.area, label: v.label, date: today() });
      });
    },
  });
}

// ---------- Ore ----------
export function openTime(id, defaults = {}) {
  const e = id ? store.get('time', id) : { date: today(), bill: true, ...defaults };
  if (!e) return;
  if (!id && e.task && !e.project) e.project = store.get('tasks', e.task)?.project || '';
  const taskOpts = () => [['', 'Nessuna attività'], ...store.list('tasks').filter((t) => (!e.project || t.project === e.project) && (t.status !== 'fatto' || t.id === e.task)).map((t) => [t.id, t.title])];
  const body = `<div class="fgrid">${ui.fDate('date', 'Giorno', e.date, { req: true })}${ui.fDur('min', 'Durata', e.min, { req: true, af: !id })}
    ${ui.fProject('project', 'Progetto', e.project)}${ui.fSelect('task', 'Attività', e.task, taskOpts())}
    ${ui.fArea('area', 'Area (se senza progetto)', e.area)}${ui.fSelect('opp', 'Opportunità (sviluppo)', e.opp || '', [['', '—'], ...store.list('opps').filter((o) => U.OPP_OPEN.includes(o.stage) || o.id === e.opp).map((o) => [o.id, o.name])])}<div class="field"><span>Tipo di ore</span>${ui.fCheck('bill', 'Fatturabili', e.bill)}${ui.fCheck('dev', 'Sviluppo nuove opportunità', e.dev)}</div>
    ${ui.fText('note', 'Nota', e.note, { full: true })}</div>
    ${id ? `<div style="display:flex;justify-content:flex-end;margin-top:14px"><button type="button" class="btn sm danger" data-act="del">${ui.icon('trash')}Elimina</button></div>` : ''}`;
  ui.modal({
    title: id ? 'Ore lavorate' : 'Registra ore',
    body,
    onOk: (f) => {
      const v = ui.readForm(f);
      if (!v.min) throw new Error('Inserisci la durata (es. 1:30)');
      if (v.opp) {
        v.dev = true;
        if (!v.area) v.area = store.get('opps', v.opp)?.area || '';
      }
      store.put('time', { ...e, ...v, id: e.id, src: e.src || 'manuale' });
      ui.toast('Ore registrate');
    },
    onOpen: (m, close) => {
      const ps = m.querySelector('[name=project]');
      ps.addEventListener('change', () => {
        e.project = ps.value;
        m.querySelector('[name=task]').innerHTML = taskOpts()
          .map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`)
          .join('');
      });
      m.querySelector('[data-act=del]')?.addEventListener('click', async () => {
        if (await ui.confirmDialog({ title: 'Eliminare queste ore?', text: "L'operazione non si può annullare.", ok: 'Elimina' })) {
          store.remove('time', id);
          close();
        }
      });
    },
  });
}

// ---------- Timer ----------
export function startTimer(p = {}) {
  const cur = store.settings().timer;
  if (cur) stopTimer(true);
  const t = p.task ? store.get('tasks', p.task) : null;
  store.setSettings({ timer: { start: Date.now(), project: p.project || t?.project || '', task: p.task || '', opp: p.opp || '', area: p.area || '', bill: p.bill ?? !p.opp, dev: !!p.dev || !!p.opp, note: p.note || '' } });
  ui.toast('Timer avviato');
}
export function stopTimer(silent) {
  const tm = store.settings().timer;
  if (!tm) return;
  const min = Math.max(1, Math.round((Date.now() - tm.start) / 60000));
  const date = U.iso(new Date(tm.start));
  store.put('time', { date, min, project: tm.project, task: tm.task, opp: tm.opp || '', area: tm.area || '', bill: tm.bill, dev: tm.dev, note: tm.note, src: 'timer' });
  store.setSettings({ timer: null });
  if (!silent) ui.toast(`Registrate ${fmtMin(min)}`);
}
export function cancelTimer() {
  store.setSettings({ timer: null });
}
export function timerLabel(tm) {
  const s = Math.max(0, Math.floor((Date.now() - tm.start) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

// ---------- Movimento letto da Netto: abbinamento ----------
export function openNettoItem(nid) {
  const n = getNetto();
  const it = n?.items.find((i) => i.nid === nid);
  if (!it) return;
  const st = store.state();
  const a = assignment(it, st);
  const kindName = U.KIND_NAMES[it.kind] || it.kind;
  if (it.kind !== 'incasso') {
    ui.modal({
      title: 'Spesa da Netto Pro',
      ok: 'Chiudi',
      body: `<p class="note" style="margin-top:0">Le spese non vanno abbinate: ${it.kind === 'fiscale' ? 'tasse e Inarcassa finiscono da sole in <b>Spese generali</b>' : 'finiscono da sole in <b>Spese varie</b>'}.</p>
        <div class="mstats"><div class="mstat"><span>${esc(kindName)}</span><b>${fmtEur(it.amount)}</b></div><div class="mstat"><span>Data</span><b>${fmtDate(it.date)}</b></div><div class="mstat"><span>Voce in Netto</span><b style="font-size:13px">${esc(it.sub || '—')}</b></div></div>
        <p style="margin:0 0 12px"><b>${esc(it.label)}</b>${it.desc && it.desc !== it.label ? `<br><span class="muted small">${esc(it.desc)}</span>` : ''}</p>
        <div class="fgrid">${ui.fCheck('ignore', 'Escludi dal gestionale (es. spesa personale finita sul conto P.IVA)', a.ignore, { full: true })}</div>`,
      onOk: (f) => {
        const v = ui.readForm(f);
        if (v.ignore !== a.ignore) store.put('links', { id: nid, project: '', area: '', ignore: v.ignore });
      },
    });
    return;
  }
  const body = `<p class="note" style="margin-top:0">Letto da Netto Pro: per modificare importo o data usa Netto. Qui scegli solo a quale progetto e area appartiene.</p>
    <div class="mstats"><div class="mstat"><span>${esc(kindName)}</span><b>${fmtEur(it.amount)}</b></div><div class="mstat"><span>Data</span><b>${fmtDate(it.date)}</b></div><div class="mstat"><span>${it.kind === 'fattura' ? 'Stato' : 'Conto'}</span><b>${esc(it.kind === 'fattura' ? (it.paid ? 'Incassata' : 'Da incassare') : it.account || '—')}</b></div></div>
    <p style="margin:0 0 12px"><b>${esc(it.label)}</b>${it.desc && it.desc !== it.label ? `<br><span class="muted small">${esc(it.desc)}</span>` : ''}${it.cat ? `<br><span class="faint small">${esc(it.cat)}</span>` : ''}</p>
    <div class="fgrid">${ui.fProject('project', 'Commessa', a.project, { none: 'Nessuna commessa' })}${ui.fArea('area', 'Area (se senza commessa)', a.area)}
    ${it.client ? ui.fCheck('rule', `Usa questa scelta per tutti i movimenti di “${it.client}”`, a.how === 'regola', { full: true }) : ''}
    ${ui.fCheck('ignore', 'Escludi dal gestionale (es. movimento personale finito sul conto P.IVA)', a.ignore, { full: true })}</div>`;
  ui.modal({
    title: 'Incasso da Netto Pro',
    body,
    onOk: (f) => {
      const v = ui.readForm(f);
      if (v.rule && it.client) {
        const rules = { ...(store.settings().clientRules || {}) };
        rules[U.norm(it.client)] = { area: v.area || store.get('projects', v.project)?.area || '', project: v.project };
        store.setSettings({ clientRules: rules });
        if (st.links[nid] && !v.ignore) store.remove('links', nid);
        else if (v.ignore) store.put('links', { id: nid, project: v.project, area: v.area, ignore: true });
      } else store.put('links', { id: nid, project: v.project, area: v.area, ignore: v.ignore });
      ui.toast('Abbinamento salvato');
    },
  });
}

// ---------- Obiettivi: reddito mensile e quote per area ----------
export function openTargets() {
  const s = store.settings();
  const row = (a) => `<div style="display:grid;grid-template-columns:minmax(0,1fr) 96px 120px;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)">
      <span class="atag" style="font-size:14px;color:var(--ink)"><i class="dot ${a}"></i>${esc(AREAS[a].name)}</span>
      <label style="display:flex;align-items:center;gap:4px"><input class="ctl num" name="split_${a}" data-t="num" inputmode="decimal" value="${esc(s.split?.[a] ?? 0)}" aria-label="Quota ${esc(AREAS[a].name)} in percentuale" style="text-align:right"><span class="muted">%</span></label>
      <span class="num muted" data-eur="${a}" style="text-align:right"></span></div>`;
  ui.modal({
    title: 'Obiettivi per area',
    ok: 'Salva obiettivi',
    body: `<div class="fgrid" style="margin-bottom:12px">${ui.fEur('targetNet', 'Obiettivo netto mensile', s.targetNet, { hint: 'Il reddito personale che vuoi raggiungere' })}${ui.fNum('weeklyHours', 'Ore di lavoro a settimana', s.weeklyHours)}</div>
      <div class="small muted" style="margin-bottom:4px">Quota di ogni area sull'obiettivo</div>
      ${U.AREA_IDS.map(row).join('')}
      <p data-sum class="small" style="margin:10px 0 0"></p>
      <p class="small faint" style="margin:6px 0 0">Sono obiettivi strategici, non entrate attuali: compaiono come tacca nei grafici per area.</p>`,
    onOpen: (m) => {
      const upd = () => {
        const v = ui.readForm(m);
        const tot = U.AREA_IDS.reduce((a, k) => a + (Number(v['split_' + k]) || 0), 0);
        for (const a of U.AREA_IDS) m.querySelector(`[data-eur="${a}"]`).textContent = `${U.fmtEur0(((Number(v.targetNet) || 0) * (Number(v['split_' + a]) || 0)) / 100)}/mese`;
        const p = m.querySelector('[data-sum]');
        p.textContent = tot === 100 ? 'Totale 100% ✓' : `Totale ${U.fmtNum(tot)}%: deve fare 100% (${tot > 100 ? 'togli' : 'aggiungi'} ${U.fmtNum(Math.abs(100 - tot))}%)`;
        p.className = 'small ' + (tot === 100 ? 'muted' : 'late-t');
      };
      m.addEventListener('input', upd);
      upd();
    },
    onOk: (f) => {
      const v = ui.readForm(f);
      const split = {};
      for (const a of U.AREA_IDS) split[a] = Number(v['split_' + a]) || 0;
      const tot = U.AREA_IDS.reduce((x, a) => x + split[a], 0);
      if (Math.abs(tot - 100) > 0.01) throw new Error(`Le quote fanno ${U.fmtNum(tot)}%: devono fare 100%`);
      store.setSettings({ split, targetNet: Number(v.targetNet) || 0, weeklyHours: Number(v.weeklyHours) || 40 });
      ui.toast('Obiettivi aggiornati');
    },
  });
}

// ---------- Menu "+ Nuovo" ----------
export function newMenu(anchor, openProjectNew) {
  ui.popMenu(anchor, [
    { label: 'Attività', icon: 'check', kbd: 'A', onClick: () => openTask(null) },
    { label: 'Progetto', icon: 'folder', kbd: 'P', onClick: () => openProjectNew() },
    { label: 'Contatto', icon: 'users', onClick: () => ctxFn().newContact() },
    { label: 'Opportunità o bando', icon: 'target', onClick: () => ctxFn().newOpp() },
    { sep: true },
    { label: 'Incasso', icon: 'wallet', kbd: 'I', onClick: () => openMove(null, 'incasso') },
    { label: 'Spesa', icon: 'wallet', onClick: () => openMove(null, 'spesa') },
    { label: 'Entrata prevista', icon: 'calendar', onClick: () => openMove(null, 'prevista') },
    { sep: true },
    { label: 'Ore lavorate', icon: 'clock', kbd: 'O', onClick: () => openTime(null) },
    { label: 'Avvia timer', icon: 'play', onClick: () => startTimer({}) },
  ]);
}
export { FASI_STD };
