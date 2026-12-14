// Attività e scadenze: scrivania di oggi, settimana, mese e elenco completo.
import * as store from '../store.js';
import * as U from '../util.js';
import * as ui from '../ui.js';
import * as calc from '../calc.js';
import * as F from '../forms.js';
import * as G from '../gcal.js';
import { bindTasks } from './progetti.js';

const { esc, AREAS, fmtMin, today } = U;
const V = { view: localStorage.getItem('studio-tview') || 'oggi', ref: null, sort: { key: 'due', dir: 'asc' }, status: 'aperte', prio: '', q: '' };
// Apre la vista scelta (usato dalla dashboard)
export function showView(v, ref) {
  V.view = v;
  V.ref = ref || null;
  localStorage.setItem('studio-tview', v);
}

function row(t, st, tt, opt = {}) {
  const p = st.projects[t.project];
  const late = t.status !== 'fatto' && t.due && t.due < today();
  const area = p?.area || t.area;
  const cli = t.client && U.norm(t.client) !== U.norm(p?.client || '') ? t.client : '';
  return `<div class="task ${t.status === 'fatto' ? 'done' : ''}"><button class="tick" data-tick="${t.id}" aria-label="${t.status === 'fatto' ? 'Riapri' : 'Completa'}: ${esc(t.title)}">${t.status === 'fatto' ? '<svg class="i" viewBox="0 0 24 24" style="width:12px;height:12px;color:var(--panel)"><path d="M5 12l5 5L20 7"/></svg>' : ''}</button>
    <div class="tt" data-task="${t.id}"><span>${t.prio === 'alta' ? '<i class="prio alta" title="Priorità alta"></i> ' : ''}${esc(t.title)}</span>
    <span class="meta">${p ? `<span class="atag"><i class="dot ${p.area}"></i>${esc(p.name)}${t.fase ? ' · ' + esc(t.fase) : ''}</span>` : area ? ui.areaTag(area) : ''}${cli ? `<span>${esc(cli)}</span>` : ''}${t.due && !opt.noDate ? `<span class="${late ? 'late-t' : ''}">${late ? 'scaduta ' : ''}${esc(U.relDay(t.due))}</span>` : ''}${t.time ? `<span>${esc(t.time)}</span>` : ''}${t.rec ? '<span title="Si ripete">↻</span>' : ''}${tt[t.id] ? `<span>${fmtMin(tt[t.id])}${t.est ? ' / ' + fmtMin(t.est) : ''}</span>` : t.est ? `<span>stima ${fmtMin(t.est)}</span>` : ''}</span></div>
    <div class="side-m">${late && !opt.noMove ? `<button class="btn sm ghost" data-move="${t.id}" data-tip="Sposta a oggi">Oggi</button>` : ''}<button class="btn sm icon ghost" data-play="${t.id}" aria-label="Avvia timer">${ui.icon('play')}</button></div></div>`;
}
const gRow = (e) =>
  `<a class="task" href="${esc(U.safeUrl(e.link) || '#')}" target="_blank" rel="noopener" style="text-decoration:none"><span style="display:grid;place-items:center">${ui.icon('calendar', 'faint')}</span><div class="tt"><span>${esc(e.title)}</span><span class="meta"><span>${e.allDay ? 'tutto il giorno' : esc(e.time + (e.endTime ? '–' + e.endTime : ''))}</span><span class="pill netto">GOOGLE</span>${e.cal ? `<span>${esc(e.cal)}</span>` : ''}</span></div><span></span></a>`;

export function render(root, ctx) {
  const { st } = ctx;
  const tt = calc.taskTime(st);
  const areaOk = (t) => ctx.area === 'all' || (st.projects[t.project]?.area || t.area) === ctx.area;
  const tasks = Object.values(st.tasks).filter(areaOk);
  root.innerHTML = `<div class="toolbar"><div class="seg" role="tablist">${[
    ['oggi', 'Oggi'],
    ['settimana', 'Settimana'],
    ['mese', 'Mese'],
    ['tutte', 'Tutte'],
  ]
    .map(([k, l]) => `<button data-view="${k}" class="${V.view === k ? 'on' : ''}" role="tab" aria-selected="${V.view === k}">${l}</button>`)
    .join('')}</div><span class="grow"></span>${G.statusChip()}<button class="btn primary" data-act="new">${ui.icon('plus')}Attività</button></div>
    <div class="card" style="padding:10px 12px;margin-bottom:14px"><form class="qadd" data-qadd><input class="ctl" name="t" placeholder="Aggiungi al volo… es. “chiamare Iovino domani 15:30 !alta #battipaglia”" autocomplete="off" aria-label="Nuova attività veloce"><button class="btn">Aggiungi</button></form>
    <div class="small faint" style="margin-top:6px">Capisco: oggi, domani, lun…dom, 15/1, 15:30, !alta, #progetto</div></div>
    <div data-body></div>`;
  const body = root.querySelector('[data-body]');
  if (V.view === 'oggi') body.innerHTML = today_(tasks, st, tt);
  else if (V.view === 'settimana') body.innerHTML = week(tasks, st);
  else if (V.view === 'mese') body.innerHTML = month(tasks, st);
  else body.innerHTML = all(tasks, st, tt);
  bind(root, ctx);
}

function today_(tasks, st, tt) {
  const t = today();
  const open = tasks.filter((x) => x.status !== 'fatto');
  const overdue = open.filter((x) => x.due && x.due < t).sort((a, b) => a.due.localeCompare(b.due));
  const td = open.filter((x) => x.due === t).sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || prioN(a) - prioN(b));
  const soon = open.filter((x) => x.due && x.due > t && x.due <= U.addDays(t, 7)).sort((a, b) => a.due.localeCompare(b.due));
  const nodate = open.filter((x) => !x.due).sort((a, b) => prioN(a) - prioN(b));
  const doneToday = tasks.filter((x) => x.status === 'fatto' && x.done === t);
  const gToday = G.eventsFor(t, t);
  const est = U.sum(td, (x) => x.est);
  const sec = (title, list, extra = '', opt) => (list.length ? `<div class="group-h">${title}<span class="faint">${list.length}</span>${extra}</div><div class="tasks">${list.map((x) => row(x, st, tt, opt)).join('')}</div>` : '');
  return `<div class="grid g32"><div class="card">
      <h3>${esc(U.fmtDay(t).replace(/^./, (c) => c.toUpperCase()))}<span class="grow"></span><small>${td.length} da fare${est ? ' · ' + fmtMin(est) + ' stimati' : ''}${doneToday.length ? ' · ' + doneToday.length + ' fatte' : ''}</small></h3>
      ${overdue.length ? `<div class="group-h"><span class="late-t">Scadute</span><span class="faint">${overdue.length}</span><span style="flex:1"></span><button class="btn sm" data-allToday>Sposta tutte a oggi</button></div><div class="tasks">${overdue.map((x) => row(x, st, tt)).join('')}</div>` : ''}
      ${gToday.length ? `<div class="group-h">Appuntamenti Google</div><div class="tasks">${gToday.map(gRow).join('')}</div>` : ''}
      ${td.length ? sec('Oggi', td, '', { noDate: true }) : !overdue.length ? '<div class="empty"><b>Niente in scadenza oggi</b>Scegli dalle prossime o aggiungi al volo qui sopra.</div>' : ''}
      ${doneToday.length ? `<details style="margin-top:10px"><summary class="small muted" style="cursor:pointer">Fatte oggi (${doneToday.length})</summary><div class="tasks">${doneToday.map((x) => row(x, st, tt)).join('')}</div></details>` : ''}
    </div><div class="grid" style="align-content:start">
      <div class="card"><h3>Prossimi 7 giorni<span class="grow"></span><small>${soon.length}</small></h3>${soon.length ? `<div class="tasks">${soon.map((x) => row(x, st, tt)).join('')}</div>` : '<div class="empty small">Niente in arrivo.</div>'}</div>
      <div class="card"><h3>Senza data<span class="grow"></span><small>${nodate.length}</small></h3>${nodate.length ? `<div class="tasks">${nodate.slice(0, 12).map((x) => row(x, st, tt)).join('')}</div>${nodate.length > 12 ? `<div class="small faint" style="margin:6px">e altre ${nodate.length - 12} in “Tutte”</div>` : ''}` : '<div class="empty small">Tutto ha una data.</div>'}</div>
    </div></div>`;
}
const prioN = (t) => ({ alta: 0, media: 1, bassa: 2 }[t.prio] ?? 1);

function week(tasks, st) {
  const ref = V.ref || today();
  const days = calc.weekDays(ref);
  const t = today();
  return `<div class="toolbar" style="margin-top:0"><button class="btn sm icon" data-nav="-7" aria-label="Settimana precedente">${ui.icon('left')}</button><button class="btn sm" data-nav="0">Questa settimana</button><button class="btn sm icon" data-nav="7" aria-label="Settimana successiva">${ui.icon('right')}</button><span class="muted small">${U.fmtDateShort(days[0])} – ${U.fmtDateShort(days[6])}</span></div>
  <div class="week">${days
    .map((d) => {
      const list = tasks.filter((x) => x.due === d).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
      const g = G.eventsFor(d, d);
      return `<div class="day ${d === t ? 'today' : ''}" data-day="${d}"><h4><span>${U.DAYS_S[U.parse(d).getDay()]} ${U.parse(d).getDate()}</span><button class="btn sm icon ghost" data-addday="${d}" aria-label="Aggiungi attività il ${U.fmtDate(d)}" style="height:22px;width:22px">${ui.icon('plus')}</button></h4>
      ${g.map((e) => `<a class="mini" href="${esc(U.safeUrl(e.link) || '#')}" target="_blank" rel="noopener" style="text-decoration:none;background:var(--fill2)">${e.allDay ? '' : esc(e.time) + ' '}${esc(e.title)}</a>`).join('')}
      ${list.map((x) => `<div class="mini ${x.status === 'fatto' ? 'done' : ''} ${x.status !== 'fatto' && d < t ? 'late' : ''}" data-task="${x.id}"><i class="dot ${st.projects[x.project]?.area || x.area || ''}"></i>${x.time ? esc(x.time) + ' ' : ''}${esc(x.title)}</div>`).join('')}</div>`;
    })
    .join('')}</div>`;
}

function month(tasks, st) {
  const ref = V.ref || today();
  const first = U.startOfMonth(ref);
  const start = U.startOfWeek(first);
  const t = today();
  const cells = [];
  for (let i = 0; i < 42; i++) cells.push(U.addDays(start, i));
  const last = U.endOfMonth(ref);
  const show = cells[35] > last ? cells.slice(0, 35) : cells;
  return `<div class="toolbar" style="margin-top:0"><button class="btn sm icon" data-mnav="-1" aria-label="Mese precedente">${ui.icon('left')}</button><button class="btn sm" data-mnav="0">Oggi</button><button class="btn sm icon" data-mnav="1" aria-label="Mese successivo">${ui.icon('right')}</button><b style="text-transform:capitalize">${esc(U.monthLabel(first.slice(0, 7), true))}</b></div>
  <div class="month">${['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'].map((d) => `<div class="dh">${d}</div>`).join('')}${show
    .map((d) => {
      const list = tasks.filter((x) => x.due === d);
      const g = G.eventsFor(d, d);
      const n = list.length + g.length;
      const items = [...g.map((e) => `<a class="mini" href="${esc(U.safeUrl(e.link) || '#')}" target="_blank" rel="noopener" style="text-decoration:none;background:var(--fill2)">${esc(e.title)}</a>`), ...list.map((x) => `<div class="mini ${x.status === 'fatto' ? 'done' : ''} ${x.status !== 'fatto' && d < t ? 'late' : ''}" data-task="${x.id}"><i class="dot ${st.projects[x.project]?.area || x.area || ''}"></i>${esc(x.title)}</div>`)];
      return `<div class="md ${d.slice(0, 7) !== first.slice(0, 7) ? 'out' : ''} ${d === t ? 'today' : ''}" data-addday="${d}"><div class="dn">${U.parse(d).getDate()}</div>${items.slice(0, 3).join('')}${n > 3 ? `<div class="small faint">+${n - 3}</div>` : ''}</div>`;
    })
    .join('')}</div><p class="small faint">Tocca un giorno vuoto per aggiungere un'attività.</p>`;
}

function all(tasks, st, tt) {
  let list = tasks;
  if (V.status === 'aperte') list = list.filter((t) => t.status !== 'fatto');
  else if (V.status === 'fatte') list = list.filter((t) => t.status === 'fatto');
  if (V.prio) list = list.filter((t) => (t.prio || 'media') === V.prio);
  if (V.q) {
    const q = U.norm(V.q);
    list = list.filter((t) => U.norm(`${t.title} ${t.notes} ${st.projects[t.project]?.name || ''} ${t.fase} ${calc.taskClient(t, st)}`).includes(q));
  }
  const g = {
    title: (t) => t.title.toLowerCase(),
    project: (t) => (st.projects[t.project]?.name || AREAS[t.area]?.name || '').toLowerCase(),
    client: (t) => calc.taskClient(t, st).toLowerCase(),
    notes: (t) => (t.notes || '').trim().toLowerCase(),
    due: (t) => t.due || '9999',
    prio: (t) => prioN(t),
    status: (t) => U.TASK_STATUS.findIndex((s) => s.id === t.status),
    time: (t) => tt[t.id] || 0,
  };
  const rows = ui.sortBy(list, V.sort.key, V.sort.dir, g);
  return `<div class="toolbar" style="margin-top:0"><div class="seg">${[
    ['aperte', 'Aperte'],
    ['fatte', 'Fatte'],
    ['tutte', 'Tutte'],
  ]
    .map(([k, l]) => `<button data-fst="${k}" class="${V.status === k ? 'on' : ''}">${l}</button>`)
    .join('')}</div>
    <select class="ctl" data-fprio style="width:150px"><option value="">Ogni priorità</option>${U.PRIORITIES.map((p) => `<option value="${p.id}" ${V.prio === p.id ? 'selected' : ''}>${p.name}</option>`).join('')}</select>
    <div class="search" style="width:220px">${ui.icon('search')}<input class="ctl" placeholder="Cerca" value="${esc(V.q)}" data-fq></div></div>
    ${
      rows.length
        ? `<div class="tbl-wrap"><table class="tbl stack-t ttbl"><thead><tr>${ui.th('Progetto', 'project', V.sort)}${ui.th('Attività', 'title', V.sort)}${ui.th('Note', 'notes', V.sort)}${ui.th('Cliente', 'client', V.sort)}${ui.th('Scadenza', 'due', V.sort)}${ui.th('Priorità', 'prio', V.sort)}${ui.th('Stato', 'status', V.sort)}${ui.th('Tempo', 'time', V.sort, 'n')}</tr></thead><tbody>${rows
            .map((t) => {
              const p = st.projects[t.project];
              const late = t.status !== 'fatto' && t.due && t.due < today();
              const cli = calc.taskClient(t, st);
              const note = (t.notes || '').trim();
              return `<tr data-open-task="${t.id}" data-open class="${t.status === 'fatto' ? 'is-done' : ''}"><td class="c-proj">${p ? `<span class="atag" title="${esc(p.name)}"><i class="dot ${p.area}"></i>${esc(p.name)}</span>` : t.area ? ui.areaTag(t.area) : '<span class="faint">—</span>'}${t.fase ? `<div class="t-sub">${esc(t.fase)}</div>` : ''}</td><td class="c-title"><div class="t-main">${esc(t.title)}</div></td><td class="c-note">${note ? `<div class="t-note" title="${esc(note)}">${esc(note)}</div>` : '<span class="faint mhide">—</span>'}</td><td class="c-cli">${cli ? `<span title="${esc(cli)}">${esc(cli)}</span>` : '<span class="faint mhide">—</span>'}</td><td class="c-due ${late ? 'late-t' : ''}">${t.due ? U.fmtDateShort(t.due) + (t.time ? ' ' + esc(t.time) : '') : '<span class="faint">—</span>'}</td><td class="c-nw mhide"><span class="pill ${t.prio === 'alta' ? 'alta' : ''}">${esc(U.statusName(U.PRIORITIES, t.prio || 'media'))}</span></td><td class="c-nw mhide">${esc(U.statusName(U.TASK_STATUS, t.status))}</td><td class="n mhide">${tt[t.id] ? fmtMin(tt[t.id]) : ''}${t.est ? `<span class="faint"> / ${fmtMin(t.est)}</span>` : ''}</td></tr>`;
            })
            .join('')}</tbody></table></div>`
        : '<div class="card empty">Nessuna attività con questi filtri.</div>'
    }`;
}

function bind(root, ctx) {
  root.querySelectorAll('[data-view]').forEach((b) =>
    b.addEventListener('click', () => {
      V.view = b.dataset.view;
      V.ref = null;
      try {
        localStorage.setItem('studio-tview', V.view);
      } catch {}
      ctx.rerender();
    })
  );
  root.querySelector('[data-act=new]').onclick = () => F.openTask(null);
  const qa = root.querySelector('[data-qadd]');
  qa.addEventListener('submit', (e) => {
    e.preventDefault();
    const r = F.quickTask(qa.t.value, V.view === 'oggi' ? { due: today() } : {});
    if (r) {
      qa.t.value = '';
      ui.toast(`Aggiunta${r.due ? ' per ' + U.relDay(r.due) : ''}${r.project ? ' in ' + (store.get('projects', r.project)?.name || '') : ''}`);
      setTimeout(() => root.querySelector('[data-qadd] input')?.focus(), 30);
    }
  });
  bindTasks(root);
  root.querySelectorAll('[data-move]').forEach((b) => b.addEventListener('click', (e) => (e.stopPropagation(), store.patch('tasks', b.dataset.move, { due: today() }))));
  root.querySelector('[data-allToday]')?.addEventListener('click', () => {
    for (const t of store.list('tasks')) if (t.status !== 'fatto' && t.due && t.due < today()) store.patch('tasks', t.id, { due: today() });
    ui.toast('Spostate a oggi');
  });
  root.querySelectorAll('[data-nav]').forEach((b) =>
    b.addEventListener('click', () => {
      const n = Number(b.dataset.nav);
      V.ref = n === 0 ? null : U.addDays(V.ref || today(), n);
      ctx.rerender();
    })
  );
  root.querySelectorAll('[data-mnav]').forEach((b) =>
    b.addEventListener('click', () => {
      const n = Number(b.dataset.mnav);
      V.ref = n === 0 ? null : U.addMonths(U.startOfMonth(V.ref || today()), n);
      ctx.rerender();
    })
  );
  root.querySelectorAll('[data-addday]').forEach((b) =>
    b.addEventListener('click', (e) => {
      if (e.target.closest('[data-task],a')) return;
      F.openTask(null, { due: b.dataset.addday });
    })
  );
  root.querySelectorAll('[data-fst]').forEach((b) => b.addEventListener('click', () => ((V.status = b.dataset.fst), ctx.rerender())));
  root.querySelector('[data-fprio]')?.addEventListener('change', (e) => ((V.prio = e.target.value), ctx.rerender()));
  const fq = root.querySelector('[data-fq]');
  fq?.addEventListener(
    'input',
    U.debounce(() => {
      V.q = fq.value;
      ctx.rerender();
      const n = root.querySelector('[data-fq]');
      n.focus();
      n.setSelectionRange(n.value.length, n.value.length);
    }, 200)
  );
  root.querySelectorAll('th[data-sort]').forEach((th) => th.addEventListener('click', () => (ui.toggleSort(V.sort, th.dataset.sort), ctx.rerender())));
  root.querySelectorAll('[data-open-task]').forEach((r) => r.addEventListener('click', () => F.openTask(r.dataset.openTask)));
  // carica gli eventi Google per l'intervallo visibile
  const ref = V.ref || today();
  if (V.view === 'mese') G.ensureRange(U.startOfWeek(U.startOfMonth(ref)), U.addDays(U.startOfWeek(U.startOfMonth(ref)), 42));
  else if (V.view === 'settimana') G.ensureRange(U.startOfWeek(ref), U.addDays(U.startOfWeek(ref), 7));
  else G.ensureRange(today(), U.addDays(today(), 1));
  void AREAS;
}
