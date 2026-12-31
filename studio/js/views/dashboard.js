// Dashboard operativa: cosa fare oggi, scadenze, carico della settimana, progetti e tempo.
// Niente economia qui: incassi e spese stanno solo in Controllo economico.
import * as U from '../util.js';
import * as store from '../store.js';
import * as ui from '../ui.js';
import * as calc from '../calc.js';
import * as F from '../forms.js';
import * as Ch from '../charts.js';
import * as G from '../gcal.js';
import { openProject, bindTasks } from './progetti.js';
import { showView } from './attivita.js';
import * as UF from '../ufficio.js';
import * as R from '../registro.js';
import { incHtml } from './incarichi.js';

const { esc, fmtMin, today } = U;
const hrs = (min) => U.fmtNum(Math.round(((Number(min) || 0) / 60) * 2) / 2) + ' h';
const dayName = (d) => {
  const n = U.daysBetween(today(), d);
  if (n === 0) return 'Oggi';
  if (n === 1) return 'Domani';
  const s = U.parse(d).toLocaleDateString('it-IT', { weekday: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const dayShort = (d) => U.parse(d).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });

// Le attività dell'area scelta nei filtri (tutte se "Tutte le aree")
function scoped(st, area) {
  if (!area || area === 'all') return st;
  const tasks = {};
  for (const t of Object.values(st.tasks)) if (calc.taskArea(st, t) === area) tasks[t.id] = t;
  return { ...st, tasks };
}

export function attention(ctx) {
  const { st, stats } = ctx;
  const area = ctx.area || 'all';
  const sa = scoped(st, area);
  const t = today();
  const out = [];
  const uf = ctx.uf || UF.overview(st);
  const sig = uf.err.filter((e) => e.lvl === 'late' || e.lvl === 'warn');
  if (sig.length) out.push({ lvl: sig.some((e) => e.lvl === 'late') ? 'late' : 'warn', txt: `${sig.length} ${sig.length === 1 ? 'segnale' : 'segnali'} da Guido e ATLAS`, sub: sig.slice(0, 3).map((e) => e.title).join(' · '), scroll: 'ufficio' });
  const b = calc.taskBuckets(sa);
  if (b.overdue.length) out.push({ lvl: 'late', txt: `${b.overdue.length} attività scadute da ripianificare`, sub: b.overdue.slice(0, 3).map((x) => x.title).join(' · '), view: 'oggi' });
  const inA = (p) => area === 'all' || p.area === area;
  const lateP = Object.values(st.projects).filter((p) => inA(p) && stats[p.id]?.overdue);
  if (lateP.length) out.push({ lvl: 'late', txt: `${lateP.length} ${lateP.length === 1 ? 'progetto ha' : 'progetti hanno'} superato la consegna`, sub: lateP.map((p) => p.name).join(' · '), open: lateP[0].id });
  const over = calc.workload(st, t, 7, area).filter((d) => d.over);
  if (over.length) out.push({ lvl: 'warn', txt: `${over.length === 1 ? 'Un giorno' : over.length + ' giorni'} con più lavoro che tempo`, sub: over.map((d) => `${dayName(d.date).toLowerCase()}: ${d.cap ? hrs(d.min) + ' su ' + hrs(d.cap) : hrs(d.min) + ' nel weekend'}`).join(' · '), view: 'settimana', ref: over[0].date });
  const active = Object.values(st.projects).filter((p) => p.status === 'in_corso' && inA(p));
  const openByP = new Set(Object.values(st.tasks).filter((x) => x.status !== 'fatto').map((x) => x.project));
  const noNext = active.filter((p) => !openByP.has(p.id) && !p.nextAction);
  if (noNext.length) out.push({ lvl: 'warn', txt: `${noNext.length} ${noNext.length === 1 ? 'progetto in corso' : 'progetti in corso'} senza prossima azione`, sub: noNext.map((p) => p.name).join(' · '), open: noNext[0].id, tab: 'attivita' });
  const hrsA = Object.values(st.projects).filter((p) => inA(p) && stats[p.id]?.hoursAlert && ['in_corso', 'in_attesa'].includes(p.status));
  if (hrsA.length) out.push({ lvl: 'warn', txt: `${hrsA.length} ${hrsA.length === 1 ? 'progetto consuma' : 'progetti consumano'} ore più dell'avanzamento`, sub: hrsA.map((p) => `${p.name}: ore ${Math.round(stats[p.id].hoursUsedPct)}%, avanz. ${stats[p.id].progress}%`).join(' · '), open: hrsA[0].id, tab: 'tempo' });
  const fu = Object.values(st.contacts).filter((c) => c.nextFollow && c.nextFollow <= t);
  if (fu.length) out.push({ lvl: 'warn', txt: `${fu.length} follow-up da fare`, sub: fu.slice(0, 3).map((c) => c.name).join(' · '), go: '#clienti' });
  const os = calc.oppStats(st, area);
  const urgent = os.dueSoon.filter((o) => o.due <= U.addDays(t, 7));
  if (urgent.length) out.push({ lvl: 'late', txt: `${urgent.length} ${urgent.length === 1 ? 'scadenza' : 'scadenze'} di bandi o proposte entro 7 giorni`, sub: urgent.map((o) => `${o.name} (${U.relDay(o.due)})`).join(' · '), opp: urgent[0].id });
  if (os.overdue.length) out.push({ lvl: 'warn', txt: `${os.overdue.length} opportunità aperte con scadenza passata`, sub: 'Aggiorna la fase o la data', go: '#opportunita' });
  if (os.noAction.length) out.push({ lvl: 'info', txt: `${os.noAction.length} opportunità senza prossima azione`, sub: os.noAction.slice(0, 3).map((o) => o.name).join(' · '), opp: os.noAction[0].id });
  if (b.nodate.length) out.push({ lvl: 'info', txt: `${b.nodate.length} attività aperte senza data`, sub: 'Dagli un giorno: così entrano nel carico della settimana', view: 'tutte' });
  // giorni lavorativi recenti senza ore registrate
  const days = [];
  for (let i = 1; i <= 7 && days.length < 5; i++) {
    const d = U.addDays(t, -i);
    const wd = U.parse(d).getDay();
    if (wd === 0 || wd === 6) continue;
    days.push(d);
  }
  const noTime = days.filter((d) => !Object.values(st.time).some((e) => e.date === d));
  if (Object.keys(st.time).length && noTime.length >= 2) out.push({ lvl: 'info', txt: `${noTime.length} giorni lavorativi recenti senza ore registrate`, sub: noTime.map((d) => U.fmtDateShort(d)).join(', '), go: '#tempo' });
  const tm = st.settings.timer;
  if (tm && Date.now() - tm.start > 10 * 3600000) out.push({ lvl: 'warn', txt: 'Il timer è acceso da più di 10 ore', sub: 'Forse hai dimenticato di fermarlo', go: '#tempo' });
  return out;
}

const { shape, fpill } = ui;
const NUMW = ['Zero', 'Una', 'Due', 'Tre', 'Quattro', 'Cinque', 'Sei', 'Sette', 'Otto', 'Nove', 'Dieci'];
const h1 = (min) => (min ? hrs(min) : '0');
const ICON_TXT = { late: '!', warn: '!', info: 'i', ok: '✓', '': '·' };

let expandDec = false;

export function render(root, ctx) {
  const { st, stats } = ctx;
  const area = ctx.area || 'all';
  const t = today();
  const has = Object.keys(st.projects).length + Object.keys(st.tasks).length + Object.keys(st.time).length + Object.keys(st.contacts).length + Object.keys(st.opps).length > 0;
  if (!has) {
    root.innerHTML = `<div class="dash"><div class="hello"><div><div class="dt">${esc(longDate(t))}</div><h2 class="disp">Benvenuto in Regia.<br><span>Tre fronti, una sola scrivania.</span></h2></div></div>
      <div class="dcard pad"><p class="muted" style="margin:0 0 16px">Tutto il tuo lavoro in un posto: NEEDLE, DOMOTEK e DIANICA. Parti da qui:</p>
      <div class="grid g3">
        <button class="kpi" style="text-align:left;cursor:pointer" data-start="task"><span>${ui.icon('check')} Primo passo</span><b style="font-size:17px">Scrivi cosa devi fare</b><small>Un'attività con una data</small></button>
        <button class="kpi" style="text-align:left;cursor:pointer" data-start="notion"><span>${ui.icon('upload')} Da Notion</span><b style="font-size:17px">Importa le tue attività</b><small>Dal CSV esportato da Notion</small></button>
        <button class="kpi" style="text-align:left;cursor:pointer" data-start="demo"><span>${ui.icon('dashboard')} Prova</span><b style="font-size:17px">Esplora con dati di esempio</b><small>Si tolgono con un tocco</small></button>
      </div></div></div>`;
    root.querySelector('[data-start=task]').onclick = () => F.openTask(null, { due: t });
    root.querySelector('[data-start=notion]').onclick = () => (location.hash = '#impostazioni');
    root.querySelector('[data-start=demo]').onclick = () => ctx.loadDemo();
    return;
  }
  const sa = scoped(st, area);
  const b = calc.taskBuckets(sa);
  const tt = calc.taskTime(st);
  const remEst = (x) => Math.max(0, (Number(x.est) || 0) - (tt[x.id] || 0));
  const uf = UF.overview(st);
  const att = attention({ ...ctx, uf }).filter((a) => a.scroll !== 'ufficio');
  const days = calc.workload(st, t, 7, area);
  const open = Object.values(sa.tasks).filter((x) => x.status !== 'fatto');
  const list = [...open.filter((x) => x.due && x.due < t).sort((a, c) => a.due.localeCompare(c.due)), ...open.filter((x) => x.due === t).sort((a, c) => (a.time || '99').localeCompare(c.time || '99'))];
  const planned = U.sum(list, remEst);
  const cap0 = days[0].cap;
  const n = list.length;
  const hour = new Date().getHours();
  const hi = hour < 13 ? 'Buongiorno' : hour < 18 ? 'Buon pomeriggio' : 'Buonasera';
  const nick = st.settings.nickname || 'Saso';
  const lastDay = t.slice(5) === '12-31';
  const line = n ? `${NUMW[n] || n} ${n === 1 ? 'cosa' : 'cose'} ${lastDay ? "e poi l'anno è chiuso." : 'da chiudere oggi.'}` : 'Niente in scadenza oggi.';
  const dec = [...uf.pri.map((x, i) => ({ ...x, k: 'pri:' + i, g: true })), ...att.map((a, i) => ({ title: a.txt, sub: a.sub, lvl: a.lvl, k: 'att:' + i }))];

  root.innerHTML = `<div class="dash">
  <div class="hello">
    <div><h2 class="disp">${esc(hi)}, ${esc(nick)}.<br><span>${esc(line)}</span></h2></div>
    <div class="hst">
      <button data-view="oggi"><b>${n}</b> da chiudere</button>
      <button data-view="oggi"><b class="${b.overdue.length ? 'late-t' : ''}">${b.overdue.length}</b> ${b.overdue.length === 1 ? 'scaduta' : 'scadute'}</button>
      <button data-view="settimana"><b>${h1(planned)}</b> pianificate</button>
      <button data-view="settimana">${cap0 ? `<b>${h1(Math.max(0, cap0 - planned))}</b> libere` : '<b>weekend</b>'}</button>
    </div>
  </div>
  ${band(uf)}
  <div class="dgrid">
    <section class="dcard" aria-label="Da fare oggi">
      <div class="dh"><h3>Da fare oggi</h3>${b.overdue.length ? `<span class="cnt late">${b.overdue.length} ${b.overdue.length === 1 ? 'scaduta' : 'scadute'}</span>` : `<small>${n ? hrs(planned) + ' stimate' : ''}</small>`}</div>
      ${todo(sa, list, remEst)}
      <form class="dqa" data-qadd><label>${ui.icon('plus')}<input name="t" aria-label="Nuova attività" placeholder="Scrivi e premi invio: domani 15:30 sopralluogo !alta #progetto" autocomplete="off"></label></form>
    </section>
    <section class="dcard" aria-label="Da decidere">
      <div class="dh"><h3>Da decidere</h3><span class="cnt">${dec.length}</span></div>
      ${decide(dec)}
    </section>
  </div>
  ${agendaToday(st, sa, t, area)}
  <div class="dgrid">
    <section class="dcard pad" aria-label="Carico della settimana">
      <div class="dh" style="padding:0 0 14px"><h3>Carico della settimana</h3><small>ore stimate da fare, per fronte</small></div>
      ${weekChart(st, days, remEst, b.overdue)}
    </section>
    <section class="dcard pad" aria-label="Dove va il tempo">
      <div class="dh" style="padding:0 0 14px"><h3>Dove va il tempo</h3><small>ore registrate · ${esc(ctx.periodName.toLowerCase())}</small></div>
      ${timeSplit(st, ctx)}
    </section>
  </div>
  <div class="fronts">${(area === 'all' ? U.AREA_IDS : [area]).map((a) => front(st, stats, a, days, b.overdue, remEst, area)).join('')}${arriving(st, uf, area)}</div>
  </div>`;

  const goView = (v, ref) => {
    showView(v, ref);
    location.hash = '#attivita';
  };
  root.querySelectorAll('[data-view]').forEach((el) =>
    el.addEventListener('click', (e) => {
      e.preventDefault();
      goView(el.dataset.view);
    })
  );
  root.querySelectorAll('[data-agday]').forEach((el) => el.addEventListener('click', () => goView(el.dataset.agday === t ? 'oggi' : 'settimana', el.dataset.agday)));
  root.querySelectorAll('[data-dec]').forEach((el) =>
    el.addEventListener('click', () => {
      const [k, i] = el.dataset.dec.split(':');
      if (k === 'pri') return ufItem(uf.pri[Number(i)], ctx);
      const a = att[Number(i)];
      if (!a) return;
      if (a.open) openProject(a.open, a.tab || 'panoramica');
      else if (a.opp) ctx.openOpp(a.opp);
      else if (a.view) goView(a.view, a.ref);
      else if (a.go) location.hash = a.go;
    })
  );
  root.querySelector('[data-decmore]')?.addEventListener('click', () => {
    expandDec = !expandDec;
    ctx.rerender();
  });
  root.querySelectorAll('[data-open]').forEach((el) => el.addEventListener('click', () => openProject(el.dataset.open, 'panoramica')));
  root.querySelectorAll('[data-oppo]').forEach((el) => el.addEventListener('click', () => ctx.openOpp(el.dataset.oppo)));
  root.querySelectorAll('[data-contact]').forEach((el) => el.addEventListener('click', () => ctx.openContact(el.dataset.contact)));
  root.querySelectorAll('[data-arr]').forEach((el) => el.addEventListener('click', () => ufItem(uf.due[Number(el.dataset.arr)], ctx)));
  root.querySelectorAll('[data-focus]').forEach((el) => el.addEventListener('click', () => ctx.setArea?.(area === el.dataset.focus ? 'all' : el.dataset.focus)));
  root.querySelectorAll('[data-gcal]').forEach((el) => el.addEventListener('click', () => el.dataset.gcal && window.open(el.dataset.gcal, '_blank', 'noopener')));
  const qa = root.querySelector('[data-qadd]');
  qa.addEventListener('submit', (e) => {
    e.preventDefault();
    const r = F.quickTask(qa.t.value, { due: today() });
    if (r) {
      qa.t.value = '';
      ui.toast(`Aggiunta per ${U.relDay(r.due)}`);
      setTimeout(() => root.querySelector('[data-qadd] input')?.focus(), 30);
    }
  });
  bindBand(root, ctx, uf);
  bindTasks(root);
  root.querySelectorAll('.tn[data-task]').forEach((el) => el.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), F.openTask(el.dataset.task))));
  root.querySelectorAll('[data-targets]').forEach((el) => el.addEventListener('click', () => F.openTargets()));
  G.ensureRange(t, t);
}

function longDate(d) {
  const s = U.parse(d).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
const areaOf = (st, x) => calc.taskArea(st, x);

// Da fare oggi: scadute e di oggi in una tabella compatta
function todo(st, list, remEst) {
  const t = today();
  if (!list.length) {
    const doneN = Object.values(st.tasks).filter((x) => x.status === 'fatto' && x.done === t).length;
    return `<div class="dempty"><b>Niente in scadenza oggi</b>${doneN ? `${doneN} ${doneN === 1 ? 'attività già fatta' : 'attività già fatte'}. ` : ''}Le prossime sono in <a href="#attivita">Attività</a>.</div>`;
  }
  const MAX = 8;
  return `<div class="dthead"><span></span><span>Attività</span><span>Fronte</span><span>Quando</span><span>Stima</span><span></span></div>${list
    .slice(0, MAX)
    .map((x) => {
      const p = st.projects[x.project];
      const late = x.due < t;
      const a = areaOf(st, x);
      const est = remEst(x);
      return `<div class="drow"><button class="tick" data-tick="${x.id}" aria-label="Completa: ${esc(x.title)}"></button>
        <span class="tn" data-task="${x.id}" role="button" tabindex="0">${x.prio === 'alta' ? '<i class="prio alta" title="Priorità alta"></i> ' : ''}${esc(x.title)}${p ? `<small>${esc(p.name)}</small>` : ''}</span>
        <span class="fpc">${fpill(a)}</span>
        <span class="wh ${late ? 'late-t' : ''}">${late ? esc(U.relDay(x.due)) : x.time ? esc(x.time) : 'oggi'}</span>
        <span class="es">${est ? hrs(est) : '—'}</span>
        <button class="btn sm icon ghost" data-play="${x.id}" aria-label="Avvia il timer: ${esc(x.title)}" data-tip="Avvia il timer">${ui.icon('play')}</button></div>`;
    })
    .join('')}${list.length > MAX ? `<a class="dmore" href="#attivita" data-view="oggi">e altre ${list.length - MAX} · tutte le attività</a>` : ''}`;
}

// Da decidere: risultati e proposte di Guido, poi i punti di attenzione
function decide(items) {
  if (!items.length) return '<div class="dempty"><b>Niente da decidere</b>Guido non ha risultati in sospeso e scadenze e progetti sono sotto controllo.</div>';
  const MAX = 5;
  const shown = expandDec ? items : items.slice(0, MAX);
  const btn = (x) => (x.inc ? 'Leggi' : x.go === '#proposte' ? 'Valuta' : x.act === 'connect' ? 'Collega' : x.act === 'sync' ? 'Aggiorna' : 'Apri');
  return `${shown
    .map(
      (x) => `<div class="drow2"><span class="ic ${x.g ? 'g' : x.lvl === 'late' ? 'late' : x.lvl === 'warn' ? 'warn' : ''}">${x.g ? 'G' : ICON_TXT[x.lvl || '']}</span>
        <span class="tx"><b>${esc(x.title)}</b>${x.sub ? `<small title="${esc(x.sub)}">${esc(x.sub)}</small>` : ''}</span>
        <button class="btn sm ${x.g && x.inc ? 'primary' : ''}" data-dec="${x.k}">${btn(x)}</button></div>`
    )
    .join('')}${items.length > MAX ? `<button class="dmore" style="border:0;background:none;cursor:pointer;width:100%;text-align:left" data-decmore>${expandDec ? 'Mostra meno' : `Mostra tutte (${items.length})`}</button>` : ''}`;
}

// Agenda di oggi: Google Calendar e attività con orario su una linea del tempo
function agendaToday(st, sa, t, area) {
  const toM = (hm) => {
    const [h, m] = String(hm || '').split(':').map(Number);
    return Number.isFinite(h) ? h * 60 + (m || 0) : null;
  };
  const items = [];
  const allDay = [];
  for (const e of G.eventsFor(t, t)) {
    if (e.allDay || !e.time) {
      allDay.push(e);
      continue;
    }
    const s0 = toM(e.time);
    const e0 = toM(e.endTime);
    items.push({ s: s0, e: e0 && e0 > s0 ? e0 : s0 + 60, title: e.title, cls: 'gcal', link: U.safeUrl(e.link) || '', tip: `${e.title}\n${e.time}${e.endTime ? '–' + e.endTime : ''} · Google Calendar` });
  }
  for (const x of Object.values(sa.tasks)) {
    if (x.status === 'fatto' || x.due !== t || !x.time) continue;
    const s0 = toM(x.time);
    if (s0 === null) continue;
    const a = areaOf(st, x);
    items.push({ s: s0, e: s0 + (Number(x.est) || 60), title: x.title, cls: a, area: a, task: x.id, tip: `${x.title}\n${x.time} · ${a ? U.AREAS[a]?.short : 'senza fronte'}${x.est ? ' · ' + hrs(x.est) : ''}` });
  }
  const now = new Date();
  const nowM = now.getHours() * 60 + now.getMinutes();
  const lo = Math.min(8, ...items.map((i) => Math.floor(i.s / 60)));
  const hi = Math.max(20, ...items.map((i) => Math.ceil(i.e / 60)));
  const span = (hi - lo) * 60;
  items.sort((a, c) => a.s - c.s);
  const lanes = [];
  for (const it of items) {
    let l = lanes.findIndex((end) => end <= it.s);
    if (l < 0) l = lanes.push(0) - 1;
    lanes[l] = it.e;
    it.lane = l;
  }
  const nL = Math.max(1, Math.min(lanes.length, 3));
  const pct = (m) => (((m - lo * 60) / span) * 100).toFixed(3);
  const hours = [];
  for (let h = lo; h < hi; h++) hours.push(h);
  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const gconn = G.configured() ? G.connected() : null;
  const empty = !items.length;
  return `<section class="dcard pad" aria-label="Agenda di oggi">
    <div class="dh" style="padding:0 0 12px"><h3>Agenda di oggi</h3><small>${empty ? (gconn === false ? '<button class="btn sm" data-gconnect>Collega Google Calendar</button>' : 'nessun impegno con orario') : `${items.length} ${items.length === 1 ? 'impegno' : 'impegni'} · Google Calendar e attività con orario`}</small></div>
    ${allDay.length ? `<div class="agday">${allDay.map((e) => `<span class="pill">${esc(e.title)}</span>`).join('')}</div>` : ''}
    <div class="agl2" role="img" aria-label="Linea del tempo dalle ${lo} alle ${hi}${items.length ? ': ' + esc(items.map((i) => fmt(i.s) + ' ' + i.title).join(', ')) : ''}">
      <div class="hrs" style="grid-template-columns:repeat(${hours.length},minmax(0,1fr))">${hours.map((h) => `<span>${h}</span>`).join('')}</div>
      <div class="trk" style="grid-template-columns:repeat(${hours.length},minmax(0,1fr))">${hours.map(() => '<span></span>').join('')}</div>
      ${items
        .map((it) => {
          const top = 28 + (it.lane % nL) * (66 / nL);
          const h = 66 / nL - 4;
          const style = `left:calc(${pct(it.s)}% + 2px);width:calc(${(((it.e - it.s) / span) * 100).toFixed(3)}% - 4px);top:${top}px;bottom:auto;height:${h}px;${it.area ? `background:var(--${it.area});color:var(--${it.area}-on,#141414)` : ''}`;
          const attrs = it.task ? `data-task="${it.task}"` : `data-gcal="${esc(it.link)}"`;
          return `<button class="blk ${esc(it.cls || '')} ${it.e <= nowM ? 'past' : ''}" style="${style}" ${attrs} data-tip="${esc(it.tip)}" aria-label="${esc(fmt(it.s) + ' ' + it.title)}"><div>${fmt(it.s)}–${fmt(it.e)}</div><div><b>${esc(it.title)}</b></div></button>`;
        })
        .join('')}
      ${nowM >= lo * 60 && nowM <= hi * 60 ? `<span class="now" style="left:${pct(nowM)}%"></span><span class="nowl" style="left:calc(${pct(nowM)}% - 4px)">ora ${fmt(nowM)}</span>` : ''}
    </div>
    <div class="aglist">${
      empty
        ? '<div class="small muted" style="padding:4px 0">Nessun impegno con orario oggi.</div>'
        : (() => {
            let nowDone = false;
            return items
              .map((it) => {
                const mark = !nowDone && it.s > nowM ? ((nowDone = true), `<div class="nowr">ora ${fmt(nowM)}</div>`) : '';
                const attrs = it.task ? `data-task="${it.task}"` : `data-gcal="${esc(it.link)}"`;
                return `${mark}<button class="ai ${it.e <= nowM ? 'past' : ''}" ${attrs}><span class="tm">${fmt(it.s)}–${fmt(it.e)}</span><b>${it.area ? shape(it.area) : '<span class="pill" style="height:18px;font-size:10.5px">GOOGLE</span>'}<span>${esc(it.title)}</span></b></button>`;
              })
              .join('');
          })()
    }</div></section>`;
}

// Carico della settimana: barre impilate per fronte contro le ore disponibili
function weekChart(st, days, remEst, overdue) {
  const ids = [...U.AREA_IDS];
  const per = days.map((d) => {
    const by = {};
    for (const x of d.tasks) {
      const a = areaOf(st, x) || '';
      by[a] = (by[a] || 0) + remEst(x);
    }
    return by;
  });
  const maxMin = Math.max(8 * 60, ...days.map((d) => Math.max(d.cap, d.min)));
  const top = Math.ceil(maxMin / 120) * 120;
  const px = 120 / top;
  const totA = {};
  per.forEach((by) => Object.entries(by).forEach(([a, m]) => (totA[a] = (totA[a] || 0) + m)));
  const noEst = U.sum(days, (d) => d.noEst);
  const cols = days
    .map((d, i) => {
      const by = per[i];
      const order = [...ids, ''].filter((a) => by[a] > 0);
      const segs = order
        .slice()
        .reverse()
        .map((a, j) => {
          const hgt = Math.max(3, by[a] * px);
          const bg = a ? `var(--${a})` : 'var(--line2)';
          return `<span class="seg2 ${j === 0 ? 'tp' : ''}" style="height:${hgt.toFixed(1)}px;background:${bg};${j ? 'border-top:2px solid var(--panel)' : ''}"></span>`;
        })
        .join('');
      const tip = `${dayName(d.date)} ${dayShort(d.date)}\n${order.length ? order.map((a) => `${a ? U.AREAS[a].short : 'Senza fronte'}: ${hrs(by[a])}`).join('\n') : 'niente in programma'}${d.cap ? `\nDisponibili ${hrs(d.cap)}` : '\nWeekend'}${d.noEst ? `\n${d.noEst} senza stima` : ''}`;
      return `<button class="col2" data-agday="${d.date}" data-tip="${esc(tip)}" aria-label="${esc(tip.replace(/\n/g, ', '))}" style="border:0;background:none;font:inherit">${d.cap ? `<span class="cap" style="bottom:${(d.cap * px).toFixed(1)}px"></span>` : ''}${segs || `<span class="nz">${d.cap ? '–' : 'weekend'}</span>`}</button>`;
    })
    .join('');
  const labels = days.map((d, i) => `<span class="${d.over ? 'late-t' : ''}">${i === 0 ? '<b>oggi</b>' : esc(U.parse(d.date).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric' }))}<br><b>${d.min ? hrs(d.min) : '0'}</b></span>`).join('');
  const odMin = U.sum(overdue, remEst);
  return `<div class="wkc"><div class="ya"><span style="bottom:-6px">0</span><span style="bottom:${60 - 6}px">${U.fmtNum(top / 120)} h</span><span style="bottom:${120 - 6}px">${U.fmtNum(top / 60)} h</span></div>
    <div class="pl"><span class="gl" style="bottom:60px"></span><span class="bl"></span><div class="cols" style="grid-template-columns:repeat(${days.length},minmax(0,1fr))">${cols}</div></div></div>
    <div class="wkc" style="margin-top:8px"><span></span><div class="wkl" style="grid-template-columns:repeat(${days.length},minmax(0,1fr));margin:0">${labels}</div></div>
    <div class="lgd">${[...ids, '']
      .filter((a) => totA[a])
      .map((a) => `<span>${a ? shape(a) : '<i style="width:10px;height:10px;border-radius:2px;background:var(--line2)"></i>'}<b>${a ? esc(U.AREAS[a].short) : 'Senza fronte'}</b> ${hrs(totA[a])}</span>`)
      .join('')}<span><i class="dash2"></i>ore disponibili</span>${noEst ? `<span>${noEst} senza stima</span>` : ''}${odMin ? `<span class="late-t">+ ${hrs(odMin)} scadute</span>` : ''}</div>`;
}

// Dove va il tempo: ore registrate per fronte nel periodo dei filtri, con gli obiettivi
function timeSplit(st, ctx) {
  const ts = calc.timeStats(st, ctx.range, ctx.area);
  const by = ts.byArea || {};
  const ids = [...U.AREA_IDS, ''].filter((a) => by[a] > 0);
  const tot = U.sum(ids, (a) => by[a]);
  if (!tot) return '<div class="dempty" style="padding:6px 0"><b>Nessuna ora registrata nel periodo</b>Usa il timer o registra le ore: qui vedi come si dividono tra i fronti.</div>';
  const tg = st.settings.split || null;
  const pc = (a) => (by[a] / tot) * 100;
  const color = (a) => (a ? `var(--${a})` : 'var(--line2)');
  return `<div class="split2" role="img" aria-label="${esc(ids.map((a) => `${a ? U.AREAS[a].short : 'Senza fronte'} ${Math.round(pc(a))} per cento`).join(', '))}">${ids.map((a) => `<span style="flex:${by[a]};background:${color(a)}" data-tip="${esc(`${a ? U.AREAS[a].short : 'Senza fronte'}\n${hrs(by[a])} · ${Math.round(pc(a))}%`)}"></span>`).join('')}</div>
    <div class="split2l">${ids.map((a) => `<span style="flex:${by[a]}">${pc(a) >= 8 ? Math.round(pc(a)) + '%' : ''}</span>`).join('')}</div>
    <div class="stbl"><div class="sr h"><span>Fronte</span><span>Ore</span><span>Quota</span><span>${tg ? 'Obiettivo' : ''}</span></div>
    ${ids
      .map((a) => {
        const g = tg && a ? Number(tg[a]) : null;
        const diff = g !== null && Number.isFinite(g) ? Math.round(pc(a) - g) : null;
        return `<div class="sr"><span class="nm">${a ? shape(a) : '<i style="width:10px;height:10px;border-radius:2px;background:var(--line2)"></i>'}${a ? esc(U.AREAS[a].short) : 'Senza fronte'}</span><span>${hrs(by[a])}</span><span>${Math.round(pc(a))}%</span><span>${diff === null ? '' : `${g}% <small class="${Math.abs(diff) > 10 ? 'warn-t' : 'faint'}">${diff > 0 ? '+' : ''}${diff}</small>`}</span></div>`;
      })
      .join('')}</div>
    <div style="margin-top:10px"><button class="btn sm" data-targets>${tg ? 'Modifica gli obiettivi' : 'Imposta gli obiettivi per fronte'}</button></div>`;
}

// Un fronte: ore in programma, progetti in corso con la prossima azione
function front(st, stats, a, days, overdue, remEst, curArea) {
  const t = today();
  const A = U.AREAS[a];
  if (!A) return '';
  const act = Object.values(st.projects).filter((p) => p.area === a && ['in_corso', 'in_attesa'].includes(p.status));
  const late = act.filter((p) => stats[p.id]?.overdue).length;
  const weekMin = U.sum(days, (d) => U.sum(d.tasks.filter((x) => areaOf(st, x) === a), remEst)) + U.sum(overdue.filter((x) => areaOf(st, x) === a), remEst);
  const openT = Object.values(st.tasks)
    .filter((x) => x.status !== 'fatto' && x.project)
    .sort((x, y) => (x.due || '9999').localeCompare(y.due || '9999'));
  const rows = act.sort((x, y) => (x.due || '9999').localeCompare(y.due || '9999') || x.name.localeCompare(y.name, 'it'));
  const nextDue = rows.find((p) => p.due && p.due >= t)?.due;
  const sub = late ? `${late} in ritardo` : nextDue ? `prossima consegna ${U.fmtDateShort(nextDue)}` : `${act.length ? 'nessuna consegna fissata' : 'nessun progetto in corso'}`;
  const opps = Object.values(st.opps).filter((o) => o.area === a && U.OPP_OPEN.includes(o.stage)).length;
  const MAX = 3;
  const focusTip = curArea === a ? 'Torna a tutti i fronti' : `Mostra solo ${A.short}`;
  return `<section class="front ${a}" aria-label="${esc(A.short)}">
    <button class="fh" data-focus="${a}" style="background:var(--${a});color:var(--${a}-on,#141414)" data-tip="${esc(focusTip)}" aria-label="${esc(A.short)}: ${esc(focusTip)}">
      <span class="fl"><span>${esc(A.name)}</span><span>${act.length} ${act.length === 1 ? 'progetto' : 'progetti'}</span></span>
      <span class="fv">${weekMin ? hrs(weekMin) : '0 h'}</span>
      <span class="fs">in programma in 7 giorni · ${esc(sub)}${opps ? ` · ${opps} opportunità` : ''}</span>
    </button>
    ${
      rows.length
        ? rows
            .slice(0, MAX)
            .map((p) => {
              const nt = openT.find((x) => x.project === p.id);
              const next = nt ? nt.title : p.nextAction || 'nessuna prossima azione';
              const d = nt?.due || p.due || '';
              const lateP = (nt?.due && nt.due < t) || stats[p.id]?.overdue;
              return `<button class="pr" data-open="${p.id}"><b>${esc(p.name)}</b><span><span class="${!nt && !p.nextAction ? 'warn-t' : ''}">→ ${esc(next)}</span><span class="${lateP ? 'late-t' : ''}">${d ? esc(U.relDay(d)) : ''}</span></span></button>`;
            })
            .join('')
        : '<div class="fe">Nessun progetto in corso.</div>'
    }
    <a class="ff" href="#progetti">${rows.length > MAX ? `+ ${rows.length - MAX} ${rows.length - MAX === 1 ? 'progetto' : 'progetti'} · ` : ''}tutti i progetti</a>
  </section>`;
}

// In arrivo: scadenze dei prossimi 14 giorni da Guido, progetti, opportunità e follow-up
function arriving(st, uf, area) {
  const t = today();
  const hz = U.addDays(t, 14);
  const inA = (a) => area === 'all' || a === area;
  const items = [];
  uf.due.forEach((x, i) => items.push({ date: x.date, title: x.title, meta: x.sub, area: x.opp ? st.opps[x.opp]?.area : '', attr: `data-arr="${i}"`, late: x.date < t }));
  const seenOpp = new Set(uf.due.filter((x) => x.opp).map((x) => x.opp));
  for (const o of Object.values(st.opps)) if (U.OPP_OPEN.includes(o.stage) && o.due && o.due <= hz && !seenOpp.has(o.id) && inA(o.area)) items.push({ date: o.due, title: o.name, meta: `scadenza · ${U.OPP_STAGES.find((s) => s.id === o.stage)?.short || ''}`, area: o.area, attr: `data-oppo="${o.id}"`, late: o.due < t });
  for (const p of Object.values(st.projects)) if (p.due && p.due >= t && p.due <= hz && ['in_corso', 'in_attesa', 'da_avviare'].includes(p.status) && inA(p.area)) items.push({ date: p.due, title: p.name, meta: 'consegna del progetto', area: p.area, attr: `data-open="${p.id}"` });
  for (const c of Object.values(st.contacts)) if (c.nextFollow && c.nextFollow <= hz) items.push({ date: c.nextFollow, title: c.name, meta: 'follow-up', area: '', attr: `data-contact="${c.id}"`, late: c.nextFollow < t });
  items.sort((a, b) => a.date.localeCompare(b.date));
  const MAX = 6;
  return `<section class="dcard pad arr" aria-label="In arrivo">
    <div class="dh" style="padding:0 0 6px"><h3>In arrivo</h3><small>14 giorni</small></div>
    ${
      items.length
        ? items
            .slice(0, MAX)
            .map((x) => {
              const dd = U.parse(x.date);
              return `<button class="ar" ${x.attr}><span class="ad ${x.late ? 'late-t' : ''}">${x.late ? '!' : dd.getDate()}<small>${x.late ? 'scaduta' : esc(dd.toLocaleDateString('it-IT', { month: 'short' }))}</small></span><span style="min-width:0"><b>${esc(x.title)}</b><span class="am">${x.area ? shape(x.area, 9) : ''}<span>${x.area ? esc(U.AREAS[x.area]?.short || '') + ' · ' : ''}${esc(x.meta || '')}</span></span></span></button>`;
            })
            .join('') + (items.length > MAX ? `<div class="small faint" style="padding-top:6px">e altre ${items.length - MAX}</div>` : '')
        : '<div class="dempty" style="padding:6px 0">Niente in scadenza nei prossimi 14 giorni.</div>'
    }
  </section>`;
}

// ---------- Guido · ATLAS: la fascia blu in alto ----------
const lvlColor = (l) => (l === 'late' ? 'danger' : l === 'warn' ? 'warn' : l === 'ok' ? 'ok' : 'ink3');
function ufWhen(stamp) {
  if (!stamp) return '';
  const d = stamp.slice(0, 10);
  return `${U.relDay(d)}${stamp.length > 10 ? ' alle ' + stamp.slice(11, 16) : ''}`;
}
function band(uf) {
  const r = uf.lastRun;
  const status = !uf.linked
    ? 'registro di ATLAS non collegato'
    : r
      ? `giro ${esc(ufWhen(r.startedAt))}${r.next ? ' · prossimo ' + esc(ufWhen(r.next)) : ''}`
      : uf.lastSync
        ? 'registro letto ' + esc(ufWhen(R.stampNow(new Date(uf.lastSync))))
        : 'registro collegato';
  const res = uf.pri.find((x) => x.inc);
  const pend = uf.pri.find((x) => x.go === '#proposte');
  const main = res
    ? `<button class="gres" data-ufb="pri:${uf.pri.indexOf(res)}"><i>RISULTATO PRONTO</i><span>${esc(res.sub.split(' · ')[0])}</span><span aria-hidden="true">→</span></button>`
    : pend
      ? `<button class="gres" data-ufb="pri:${uf.pri.indexOf(pend)}"><i>DA VALUTARE</i><span>${esc(pend.title)}</span><span aria-hidden="true">→</span></button>`
      : '';
  const late = uf.err.filter((e) => e.lvl === 'late').length;
  const sig = uf.err.length
    ? `<button class="gsig" data-ufl="err"><b>${uf.err.length} ${uf.err.length === 1 ? 'segnale' : 'segnali'}</b> · ${esc(uf.err[0].title)}</button>`
    : `<button class="gsig ok" data-ufl="err">Nessun problema</button>`;
  const action = uf.linked
    ? uf.connected
      ? `<button class="gact" data-uf-act="sync" ${R.isBusy() ? 'disabled' : ''} aria-label="${R.isBusy() ? 'Lettura del registro in corso' : 'Aggiorna: rileggi il registro'}" data-tip="${R.isBusy() ? 'Leggo il registro…' : 'Rileggi il registro adesso'}">${ui.icon('refresh')}</button>`
      : `<button class="gact txt" data-uf-act="connect">Collega Google</button>`
    : `<button class="gact txt" data-uf-act="settings">Collega il registro</button>`;
  return `<section class="gband" id="ufficio" aria-label="Guido e ATLAS">
    <span class="gid"><span class="gav" aria-hidden="true">G</span><span><b>Guido · ATLAS</b><small>${status}</small></span></span>
    <span class="grow"></span>
    ${main}
    <button class="gnum" data-ufl="run" aria-label="${uf.run.length} in corso: apri l'elenco"><b>${uf.run.length}</b><span class="gm">in corso</span></button>
    <button class="gnum" data-ufl="due" aria-label="${uf.due.length} scadenze di Guido: apri l'elenco"><b>${uf.due.length}</b><span class="gm">scadenze</span></button>
    ${sig}${action}
  </section>`;
}
const UF_LISTS = { run: ['In corso', 'Nessun incarico o monitoraggio attivo'], due: ['Scadenze di Guido e ATLAS', 'Niente in scadenza nei prossimi 14 giorni'], err: ['Errori e segnali', 'Nessun problema: Guido e il registro funzionano'], pri: ['Da decidere', 'Nessuna decisione in sospeso'] };
function ufList(k, uf, ctx) {
  const [title, empty] = UF_LISTS[k];
  const items = uf[k];
  ui.modal({
    title,
    body: items.length
      ? `<div class="uf-list">${items
          .map(
            (x, i) => `<button type="button" class="uf-item" data-ufm="${i}"><span class="dot" style="background:var(--${lvlColor(x.lvl)})"></span><span class="uf-t"><span>${esc(x.title)}</span><span class="meta">${x.date ? `<span class="${x.lvl === 'late' ? 'late-t' : ''}">${esc(x.date < today() ? 'scaduta ' + U.relDay(x.date) : dayShort(x.date))}</span>` : ''}${x.sub ? `<span>${esc(x.sub)}</span>` : ''}</span></span>${x.tag ? `<span class="pill">${esc(x.tag)}</span>` : ''}</button>`
          )
          .join('')}</div>`
      : `<p class="muted" style="margin:4px 0">${esc(empty)}</p>`,
    ok: 'Chiudi',
    cancel: '',
    onOk: () => {},
    onOpen: (m, close) =>
      m.querySelectorAll('[data-ufm]').forEach((b) =>
        b.addEventListener('click', () => {
          close();
          ufItem(items[Number(b.dataset.ufm)], ctx);
        })
      ),
  });
}
async function ufSync() {
  try {
    await R.sync({ why: 'dalla home' });
  } catch (e) {
    ui.toast(e.message);
  }
}
async function ufItem(x, ctx) {
  if (!x) return;
  if (x.inc) return openInc(x.inc);
  if (x.act === 'connect') {
    try {
      await R.connect();
    } catch (e) {
      return ui.toast(e.message);
    }
    return ufSync();
  }
  if (x.act === 'sync') return ufSync();
  if (x.opp) return ctx.openOpp(x.opp);
  if (x.run) {
    const r = R.guido().runs.find((y) => y.key === x.run);
    if (r)
      return ufDetail(r.name, [
        ['Modulo', R.MODULES[r.module]],
        ['Esito', R.RUN_STATUS[r.status]],
        ['Iniziata', ufWhen(r.startedAt)],
        ['Finita', ufWhen(r.endedAt)],
        ['Prossima', ufWhen(r.next)],
        ['Filoni', r.streams.map((s) => `${s.name}${s.found !== null ? ' (' + s.found + ')' : ''}${s.status !== 'ok' ? ' – ' + R.RUN_STATUS[s.status].toLowerCase() : ''}`).join(', ')],
        ['Errori', r.errors.join(' · ')],
      ], r.summary);
  }
  if (x.go === '#impostazioni') return goRegistro();
  if (x.go) return (location.hash = x.go);
  if (x.url || x.detail)
    return ufDetail(x.title, [['Dettaglio', x.sub]], x.detail, x.url ? `<p style="margin:10px 0 0"><a class="btn sm" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">Apri la fonte</a></p>` : '');
}
function bindBand(root, ctx, uf) {
  const card = root.querySelector('#ufficio');
  if (!card) return;
  card.querySelectorAll('[data-uf-act]').forEach((b) =>
    b.addEventListener('click', async () => {
      const a = b.dataset.ufAct;
      if (a === 'settings') return goRegistro();
      if (a === 'connect') {
        try {
          await R.connect();
        } catch (e) {
          return ui.toast(e.message);
        }
      }
      await ufSync();
    })
  );
  card.querySelectorAll('[data-ufb]').forEach((b) =>
    b.addEventListener('click', () => {
      const [k, i] = b.dataset.ufb.split(':');
      ufItem(uf[k][Number(i)], ctx);
    })
  );
  card.querySelectorAll('[data-ufl]').forEach((b) => b.addEventListener('click', () => ufList(b.dataset.ufl, uf, ctx)));
}

function ufDetail(title, rows, body = '', extra = '') {
  ui.modal({
    title,
    body: `${rows.filter(([, v]) => v).map(([k, v]) => `<div class="small"><span class="faint">${esc(k)}:</span> ${esc(v)}</div>`).join('')}${body ? `<div class="inc-text" style="margin-top:8px">${esc(body)}</div>` : ''}${extra}`,
    ok: 'Chiudi',
    cancel: '',
    onOk: () => {},
  });
}
function goRegistro() {
  location.hash = '#impostazioni';
  setTimeout(() => document.getElementById('registro')?.scrollIntoView({ block: 'start' }), 250);
}
function openInc(id) {
  const inc = store.get('incarichi', id);
  if (!inc) return;
  const unread = inc.atlas?.state === 'completato' && !inc.readAt;
  ui.modal({
    title: `${R.actionOf(inc.action)?.name || inc.action} · Guido`,
    body: `<div class="incs">${incHtml(inc).replace(/<button[^>]*data-inccancel[^>]*>.*?<\/button>/s, '')}</div><p class="small faint" style="margin:8px 0 0">Annullamenti e nuovi incarichi: <a href="#impostazioni" data-goreg>Impostazioni › ATLAS · registro condiviso</a>.</p>`,
    ok: unread ? 'Segna come letto' : 'Chiudi',
    cancel: unread ? 'Chiudi' : '',
    onOpen: (m, close) =>
      m.querySelector('[data-goreg]')?.addEventListener('click', (e) => {
        e.preventDefault();
        close();
        goRegistro();
      }),
    onOk: () => {
      if (unread) R.markRead(id);
    },
  });
}
