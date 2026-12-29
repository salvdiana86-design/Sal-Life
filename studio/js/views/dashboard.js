// Dashboard operativa: cosa fare oggi, scadenze, carico della settimana, progetti e tempo.
// Niente economia qui: incassi e spese stanno solo in Controllo economico.
import * as U from '../util.js';
import * as ui from '../ui.js';
import * as calc from '../calc.js';
import * as F from '../forms.js';
import * as Ch from '../charts.js';
import * as G from '../gcal.js';
import { openProject, bindTasks } from './progetti.js';
import { showView } from './attivita.js';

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
  const pq = Object.values(st.proposals || {}).filter((p) => p.status === 'pending').length;
  if (pq) out.push({ lvl: 'info', txt: `${pq} ${pq === 1 ? 'proposta' : 'proposte'} di ATLAS da valutare`, sub: 'Contatti, opportunità e attività suggerite: accetti o rifiuti tu', go: '#proposte' });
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

export function render(root, ctx) {
  const { st, stats, range } = ctx;
  const area = ctx.area || 'all';
  const t = today();
  const has = Object.keys(st.projects).length + Object.keys(st.tasks).length + Object.keys(st.time).length + Object.keys(st.contacts).length + Object.keys(st.opps).length > 0;
  if (!has) {
    root.innerHTML = `<div class="card" style="padding:28px;max-width:720px">
      <h2 style="margin:0 0 6px;font-size:22px;letter-spacing:-.02em">Benvenuto in Regia Pro</h2>
      <p class="muted" style="margin:0 0 18px">Tutto il tuo lavoro in un posto: NEEDLE, DOMOTEK e DIANICA. Parti da qui:</p>
      <div class="grid g3">
        <button class="kpi" style="text-align:left" data-start="task" data-go><span>${ui.icon('check')} Primo passo</span><b style="font-size:16px">Scrivi cosa devi fare</b><small>Un'attività con una data</small></button>
        <button class="kpi" style="text-align:left" data-start="notion" data-go><span>${ui.icon('upload')} Da Notion</span><b style="font-size:16px">Importa le tue attività</b><small>Dal CSV esportato da Notion</small></button>
        <button class="kpi" style="text-align:left" data-start="demo" data-go><span>${ui.icon('dashboard')} Prova</span><b style="font-size:16px">Esplora con dati di esempio</b><small>Si tolgono con un tocco</small></button>
      </div></div>`;
    root.querySelector('[data-start=task]').onclick = () => F.openTask(null, { due: t });
    root.querySelector('[data-start=notion]').onclick = () => (location.hash = '#impostazioni');
    root.querySelector('[data-start=demo]').onclick = () => ctx.loadDemo();
    return;
  }
  const sa = scoped(st, area);
  const b = calc.taskBuckets(sa);
  const all = Object.values(sa.tasks);
  const doneToday = all.filter((x) => x.status === 'fatto' && x.done === t).length;
  const wFrom = U.startOfWeek(t);
  const wTo = U.addDays(wFrom, 6);
  const weekOpen = all.filter((x) => x.status !== 'fatto' && x.due && x.due >= t && x.due <= wTo);
  const weekDone = all.filter((x) => x.status === 'fatto' && x.done >= wFrom && x.done <= wTo).length;
  const wk = calc.timeStats(st, { from: wFrom, to: wTo }, area);
  const weeklyH = Number(st.settings.weeklyHours) || 40;
  // carico: ore stimate ancora da fare (scadute + fino a domenica) contro le ore che restano nella settimana
  const tt = calc.taskTime(st);
  const remEst = (x) => Math.max(0, (Number(x.est) || 0) - (tt[x.id] || 0));
  const loadMin = U.sum([...b.overdue, ...weekOpen], remEst);
  const leftMin = Math.max(0, weeklyH * 60 - wk.min);
  const noEstWeek = [...b.overdue, ...weekOpen].filter((x) => !Number(x.est)).length;
  const inA = (p) => area === 'all' || p.area === area;
  const activeP = Object.values(st.projects).filter((p) => p.status === 'in_corso' && inA(p));
  const lateP = activeP.filter((p) => stats[p.id]?.overdue).length;
  const openByP = new Set(Object.values(st.tasks).filter((x) => x.status !== 'fatto').map((x) => x.project));
  const noNextP = activeP.filter((p) => !openByP.has(p.id) && !p.nextAction).length;
  const os = calc.oppStats(st, area);
  const opp14 = os.dueSoon.filter((o) => o.due <= U.addDays(t, 14));
  const fu = Object.values(st.contacts).filter((c) => c.nextFollow && c.nextFollow <= U.addDays(t, 7));
  const ts = calc.timeStats(st, range, area);
  const pLabel = ctx.periodName.toLowerCase();
  const att = attention(ctx);
  const days = calc.workload(st, t, 7, area);

  root.innerHTML = `<div class="dash">
  <div class="kpis k4">
    <div class="kpi hero" data-view="oggi"><span>Da fare oggi</span><b>${b.today.length}</b><small>${doneToday ? doneToday + ' già fatte · ' : ''}${b.today.length ? hrs(U.sum(b.today, remEst)) + ' stimate' : 'nessuna in programma'}</small></div>
    <div class="kpi" data-view="oggi" data-tip="Attività scadute\nAttività aperte con la data già passata: completale o dagli una nuova data"><span>Scadute</span><b class="${b.overdue.length ? 'down' : ''}">${b.overdue.length}</b><small>${b.overdue.length ? 'da ripianificare' : 'tutto in pari'}</small></div>
    <div class="kpi" data-view="settimana"><span>Resto della settimana</span><b>${weekOpen.length}</b><small>attività fino a domenica · ${weekDone} fatte</small></div>
    <div class="kpi" data-view="settimana" data-tip="Carico della settimana\nOre stimate ancora da fare sulle attività scadute e in scadenza fino a domenica, contro le ore che ti restano (ore settimanali meno quelle già registrate)"><span>Carico della settimana</span><b class="${loadMin > leftMin ? 'down' : ''}">${hrs(loadMin)}</b><small>su ${hrs(leftMin)} disponibili${noEstWeek ? ' · ' + noEstWeek + ' senza stima' : ''}</small></div>
    <div class="kpi" data-go="#tempo"><span>Ore lavorate</span><b>${hrs(wk.min)}</b><small>questa settimana · obiettivo ${weeklyH} h</small></div>
    <div class="kpi" data-view="tutte" data-tip="Senza data\nAttività aperte che non hai ancora messo in calendario"><span>Da pianificare</span><b>${b.nodate.length}</b><small>attività senza data</small></div>
    <div class="kpi" data-go="#progetti"><span>Progetti in corso</span><b>${activeP.length}</b><small>${lateP ? lateP + ' in ritardo · ' : ''}${noNextP ? noNextP + ' senza prossima azione' : 'tutti con un prossimo passo'}</small></div>
    <div class="kpi" data-go="#opportunita"><span>Bandi e follow-up</span><b>${opp14.length + fu.length}</b><small>${opp14.length} ${opp14.length === 1 ? 'scadenza' : 'scadenze'} in 14 gg · ${fu.length} follow-up</small></div>
  </div>
  <div class="grid g2 first">
    <div class="card"><h3>Scrivania di oggi<span class="grow"></span><a href="#attivita" class="small muted" data-view="oggi">Tutte le attività</a></h3>
      <form class="qadd" data-qadd style="margin-bottom:8px"><input class="ctl" name="t" placeholder="Aggiungi al volo… (domani, 15:30, !alta, #progetto)" autocomplete="off" aria-label="Nuova attività"></form>
      ${desk(sa)}</div>
    <div class="card"><h3>Punti di attenzione<span class="grow"></span><small>${att.length || 'tutto in ordine'}</small></h3>
      ${att.length ? `<div class="tasks">${att.map((a, i) => `<button class="task" data-att="${i}" style="text-align:left;border:0;background:none;width:100%;cursor:pointer;grid-template-columns:20px minmax(0,1fr) auto"><span class="dot" style="width:9px;height:9px;background:var(--${a.lvl === 'late' ? 'danger' : a.lvl === 'warn' ? 'warn' : 'ink3'})"></span><span class="tt"><span>${esc(a.txt)}</span><span class="meta"><span>${esc(a.sub || '')}</span></span></span>${ui.icon('right', 'faint')}</button>`).join('')}</div>` : '<div class="empty small"><b>Niente da segnalare</b>Scadenze, progetti e tempi sono sotto controllo.</div>'}
    </div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>Prossimi 7 giorni<span class="grow"></span><small>ore stimate su ore disponibili</small></h3>${agenda(days, b.overdue.length)}</div>
    <div class="card"><h3>Progetti in corso<span class="grow"></span><a href="#progetti" class="small muted">Tutti i progetti</a></h3>${projects(st, stats, activeP)}</div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>Attività completate<span class="grow"></span><small>ultime 8 settimane</small></h3><div data-chart="done"></div></div>
    <div class="card"><h3>Tempo per area<span class="grow"></span><small>${esc(pLabel)}</small><button class="btn sm ghost" data-targets data-tip="Modifica le percentuali obiettivo">Obiettivi</button></h3>${Ch.areaSplit(ts.byArea, (m) => U.fmtNum(m / 60) + ' h', st.settings.split)}</div>
  </div></div>`;

  // ritmo: attività completate per settimana
  const weeks = [];
  for (let i = 7; i >= 0; i--) weeks.push(U.addDays(wFrom, -7 * i));
  const doneW = weeks.map((w) => all.filter((x) => x.status === 'fatto' && x.done >= w && x.done <= U.addDays(w, 6)).length);
  const chartEl = root.querySelector('[data-chart=done]');
  if (doneW.some(Boolean))
    Ch.columns(chartEl, {
      keys: weeks,
      labels: weeks.map((w, i) => (i === weeks.length - 1 ? 'questa' : U.parse(w).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }))),
      series: [{ name: 'Attività completate', color: Ch.C.s1, values: doneW }],
      height: 190,
      fmt: (v) => U.fmtNum(Math.round(v)),
      axisFmt: (v) => U.fmtNum(Math.round(v)),
      max: Math.max(4, Math.ceil(Math.max(...doneW) / 4) * 4),
    });
  else chartEl.innerHTML = '<div class="empty small"><b>Ancora nessuna attività completata</b>Spunta le attività fatte: qui vedrai il tuo ritmo settimana per settimana.</div>';

  const goView = (v, ref) => {
    showView(v, ref);
    location.hash = '#attivita';
  };
  root.querySelectorAll('[data-go]').forEach((el) => el.dataset.go && el.addEventListener('click', () => (location.hash = el.dataset.go)));
  root.querySelectorAll('[data-view]').forEach((el) =>
    el.addEventListener('click', (e) => {
      e.preventDefault();
      goView(el.dataset.view);
    })
  );
  root.querySelectorAll('[data-agday]').forEach((el) => el.addEventListener('click', () => goView(el.dataset.agday === t ? 'oggi' : 'settimana', el.dataset.agday)));
  root.querySelectorAll('[data-att]').forEach((el) =>
    el.addEventListener('click', () => {
      const a = att[Number(el.dataset.att)];
      if (a.open) openProject(a.open, a.tab || 'panoramica');
      else if (a.opp) ctx.openOpp(a.opp);
      else if (a.view) goView(a.view, a.ref);
      else location.hash = a.go;
    })
  );
  root.querySelectorAll('[data-open]').forEach((el) => el.addEventListener('click', () => openProject(el.dataset.open, 'panoramica')));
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
  bindTasks(root);
  root.querySelectorAll('[data-targets]').forEach((el) => el.addEventListener('click', () => F.openTargets()));
  G.ensureRange(t, t);
}

function desk(st) {
  const t = today();
  const tt = calc.taskTime(st);
  const open = Object.values(st.tasks).filter((x) => x.status !== 'fatto');
  const list = [...open.filter((x) => x.due && x.due < t).sort((a, b) => a.due.localeCompare(b.due)), ...open.filter((x) => x.due === t).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))];
  const g = G.eventsFor(t, t);
  const doneN = Object.values(st.tasks).filter((x) => x.status === 'fatto' && x.done === t).length;
  if (!list.length && !g.length)
    return `<div class="empty small"><b>Niente in scadenza oggi</b>${doneN ? `${doneN} attività già fatte. ` : ''}Le prossime sono in <a href="#attivita">Attività</a>.</div>`;
  return `<div class="tasks">${g
    .map((e) => `<a class="task" href="${esc(U.safeUrl(e.link) || '#')}" target="_blank" rel="noopener" style="text-decoration:none"><span style="display:grid;place-items:center">${ui.icon('calendar', 'faint')}</span><div class="tt"><span>${esc(e.title)}</span><span class="meta"><span>${e.allDay ? 'tutto il giorno' : esc(e.time)}</span><span class="pill netto">GOOGLE</span></span></div><span></span></a>`)
    .join('')}${list
    .slice(0, 9)
    .map((x) => {
      const p = st.projects[x.project];
      const late = x.due < t;
      const cli = x.client && U.norm(x.client) !== U.norm(p?.client || '') ? x.client : '';
      return `<div class="task"><button class="tick" data-tick="${x.id}" aria-label="Completa: ${esc(x.title)}"></button><div class="tt" data-task="${x.id}"><span>${x.prio === 'alta' ? '<i class="prio alta"></i> ' : ''}${esc(x.title)}</span><span class="meta">${p ? `<span class="atag"><i class="dot ${p.area}"></i>${esc(p.name)}</span>` : x.area ? ui.areaTag(x.area) : ''}${cli ? `<span>${esc(cli)}</span>` : ''}${late ? `<span class="late-t">scaduta ${esc(U.relDay(x.due))}</span>` : x.time ? `<span>${esc(x.time)}</span>` : ''}${tt[x.id] ? `<span>${fmtMin(tt[x.id])}</span>` : ''}</span></div><div class="side-m"><button class="btn sm icon ghost" data-play="${x.id}" aria-label="Avvia timer">${ui.icon('play')}</button></div></div>`;
    })
    .join('')}</div>${list.length > 9 ? `<div class="small faint" style="margin:6px">e altre ${list.length - 9}</div>` : ''}`;
}

// Agenda dei prossimi 7 giorni con il carico di ogni giorno
function agenda(days, overdueN) {
  return `<div class="agenda">${days
    .map((d, i) => {
      const n = d.tasks.length;
      const pct = d.cap ? Math.min(100, (d.min / d.cap) * 100) : d.min ? 100 : 0;
      const names = d.tasks.slice(0, 2).map((x) => esc(x.title)).join(' · ') + (n > 2 ? ` · +${n - 2}` : '');
      const extra = i === 0 && overdueN ? `<span class="late-t"> + ${overdueN} scadute</span>` : '';
      const loadTxt = d.cap ? `${hrs(d.min)} / ${hrs(d.cap)}` : d.min ? `${hrs(d.min)} nel weekend` : 'weekend';
      return `<button class="agrow ${d.over ? 'over' : ''} ${d.cap ? '' : 'wkend'}" data-agday="${d.date}" aria-label="${esc(dayName(d.date))}: ${n} attività, ${esc(loadTxt)}">
        <span class="agd"><b>${esc(dayName(d.date))}</b><small>${esc(dayShort(d.date))}</small></span>
        <span class="agb"><span class="agn">${n ? `${n} ${n === 1 ? 'attività' : 'attività'}` : '<span class="faint">libero</span>'}${d.noEst ? `<span class="faint"> · ${d.noEst} senza stima</span>` : ''}${extra}</span>${n ? `<span class="agl">${names}</span>` : ''}</span>
        <span class="agload"><span class="prog"><i style="width:${pct.toFixed(0)}%;background:var(${d.over ? '--danger' : '--ink2'})"></i></span><small class="${d.over ? 'late-t' : ''}">${esc(loadTxt)}</small></span>
      </button>`;
    })
    .join('')}</div>`;
}

// Progetti in corso: prossima azione, avanzamento e consegna
function projects(st, stats, list) {
  if (!list.length) return '<div class="empty small"><b>Nessun progetto in corso</b>Crea un progetto o cambia lo stato di uno esistente in "In corso".</div>';
  const t = today();
  const rows = [...list].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.name.localeCompare(b.name, 'it'));
  const openT = Object.values(st.tasks)
    .filter((x) => x.status !== 'fatto' && x.project)
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  return `<div class="plist">${rows
    .slice(0, 8)
    .map((p) => {
      const s = stats[p.id] || {};
      const nt = openT.find((x) => x.project === p.id);
      const next = nt ? `${esc(nt.title)}${nt.due ? ` <span class="${nt.due < t ? 'late-t' : 'faint'}">· ${esc(U.relDay(nt.due))}</span>` : ''}` : p.nextAction ? esc(p.nextAction) : '<span class="warn-t">Nessuna prossima azione</span>';
      const prog = Math.max(0, Math.min(100, Number(p.progress) || 0));
      return `<button class="prow" data-open="${p.id}">
        <span class="pn"><i class="dot ${p.area}"></i><b>${esc(p.name)}</b>${p.client ? `<small>${esc(p.client)}</small>` : ''}</span>
        <span class="pd ${s.overdue ? 'late-t' : 'faint'}" title="${p.due ? (s.overdue ? 'Consegna passata: ' : 'Consegna ') + esc(U.fmtDate(p.due)) : ''}">${p.due ? (s.overdue ? '⚠ ' : '') + esc(U.fmtDateShort(p.due)) : 'senza consegna'}</span>
        <span class="pa">${next}</span>
        <span class="pp"><span class="prog"><i style="width:${prog}%;background:var(--${p.area || 'ink2'})"></i></span><small>${prog}%</small></span>
      </button>`;
    })
    .join('')}</div>${rows.length > 8 ? `<div class="small faint" style="margin:6px 4px 0">e altri ${rows.length - 8} in corso</div>` : ''}`;
}
