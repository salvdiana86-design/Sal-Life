// Progetti e commesse: tabella, kanban, cronoprogramma e scheda di dettaglio.
import * as store from '../store.js';
import * as U from '../util.js';
import * as ui from '../ui.js';
import * as calc from '../calc.js';
import * as F from '../forms.js';
import * as DR from '../gdrive.js';

const { esc, AREAS, fmtEur, fmtEur0, fmtDate, fmtDateShort, fmtMin, today } = U;
const pref = (k, d) => {
  try {
    return localStorage.getItem('studio-' + k) || d;
  } catch {
    return d;
  }
};
const setPref = (k, v) => {
  try {
    localStorage.setItem('studio-' + k, v);
  } catch {}
};
const V = { view: pref('pview', 'tabella'), status: pref('pstatus', 'aperti'), q: '', sort: { key: 'due', dir: 'asc' }, gStart: null };
const OPEN = ['da_avviare', 'in_corso', 'in_attesa', 'sospeso'];

export function render(root, ctx) {
  const { st, stats } = ctx;
  let ps = Object.values(st.projects);
  if (V.status === 'aperti') ps = ps.filter((p) => OPEN.includes(p.status));
  else if (V.status === 'chiusi') ps = ps.filter((p) => !OPEN.includes(p.status));
  if (ctx.area !== 'all') ps = ps.filter((p) => p.area === ctx.area);
  if (V.q) {
    const q = U.norm(V.q);
    ps = ps.filter((p) => U.norm(`${p.name} ${p.client} ${p.place} ${p.desc}`).includes(q));
  }
  const all = Object.values(st.projects).length;
  root.innerHTML = `
    <div class="toolbar">
      <div class="seg" role="tablist">${[
        ['tabella', 'Tabella', 'table'],
        ['kanban', 'Kanban', 'kanban'],
        ['calendario', 'Cronoprogramma', 'gantt'],
      ]
        .map(([k, l, i]) => `<button data-view="${k}" class="${V.view === k ? 'on' : ''}" role="tab" aria-selected="${V.view === k}">${ui.icon(i)} ${l}</button>`)
        .join('')}</div>
      <div class="seg">${[
        ['aperti', 'Aperti'],
        ['chiusi', 'Chiusi'],
        ['tutti', 'Tutti'],
      ]
        .map(([k, l]) => `<button data-st="${k}" class="${V.status === k ? 'on' : ''}">${l}</button>`)
        .join('')}</div>
      <div class="search" style="width:220px">${ui.icon('search')}<input class="ctl" placeholder="Cerca progetto o cliente" value="${esc(V.q)}" data-q></div>
      <span class="grow"></span>
      <button class="btn primary" data-act="new">${ui.icon('plus')}Progetto</button>
    </div>
    <div data-body></div>`;
  const body = root.querySelector('[data-body]');
  if (!all) {
    body.innerHTML = `<div class="card empty"><b>Nessun progetto ancora</b>Crea il primo progetto: bastano nome, area e compenso. Il resto si completa strada facendo.<div style="margin-top:14px"><button class="btn primary" data-act="new">${ui.icon('plus')}Nuovo progetto</button></div></div>`;
  } else if (V.view === 'kanban') body.innerHTML = kanban(ps, stats, ctx);
  else if (V.view === 'calendario') body.innerHTML = gantt(ps, stats);
  else body.innerHTML = table(ps, stats);
  bind(root, ctx);
}

function table(ps, stats) {
  if (!ps.length) return `<div class="card empty">Nessun progetto con questi filtri.</div>`;
  const g = {
    name: (p) => p.name.toLowerCase(),
    area: (p) => p.area,
    status: (p) => U.PROJECT_STATUS.findIndex((s) => s.id === p.status),
    due: (p) => p.due || '9999',
    progress: (p) => Number(p.progress) || 0,
    fee: (p) => stats[p.id].fee,
    incassato: (p) => stats[p.id].incassato,
    daIncassare: (p) => stats[p.id].daIncassare,
    hours: (p) => stats[p.id].hours,
    rate: (p) => stats[p.id].rateEff ?? -1,
    margine: (p) => stats[p.id].margine,
  };
  const rows = ui.sortBy(ps, V.sort.key, V.sort.dir, g);
  const tot = (k) => U.sum(ps, (p) => stats[p.id][k]);
  return `<div class="tbl-wrap"><table class="tbl stack-t"><thead><tr>
    ${ui.th('Progetto', 'name', V.sort)}${ui.th('Area', 'area', V.sort)}${ui.th('Stato', 'status', V.sort)}${ui.th('Consegna', 'due', V.sort)}${ui.th('Avanz.', 'progress', V.sort)}
    ${ui.th('Compenso', 'fee', V.sort, 'n')}${ui.th('Incassato', 'incassato', V.sort, 'n')}${ui.th('Da incassare', 'daIncassare', V.sort, 'n')}${ui.th('Ore', 'hours', V.sort, 'n')}${ui.th('€/h', 'rate', V.sort, 'n')}${ui.th('Margine', 'margine', V.sort, 'n')}
    </tr></thead><tbody>${rows
      .map((p) => {
        const s = stats[p.id];
        return `<tr data-open="${p.id}">
        <td><div class="t-main">${esc(p.name)}</div><div class="t-sub">${esc([p.client, p.nextAction ? '→ ' + p.nextAction : ''].filter(Boolean).join(' · '))}</div></td>
        <td class="mhide">${ui.areaTag(p.area)}</td>
        <td><span class="pill ${p.status}">${esc(U.statusName(U.PROJECT_STATUS, p.status))}</span></td>
        <td class="${s.overdue ? 'late-t' : ''}">${p.due ? fmtDateShort(p.due) : '<span class="faint">—</span>'}</td>
        <td class="mhide"><div style="display:flex;align-items:center;gap:8px"><div class="prog" style="width:70px"><i style="width:${Number(p.progress) || 0}%"></i></div><span class="small muted">${Number(p.progress) || 0}%</span></div></td>
        <td class="n">${fmtEur0(s.fee)}</td><td class="n mhide">${fmtEur0(s.incassato)}</td><td class="n">${fmtEur0(s.daIncassare)}</td>
        <td class="n mhide">${U.fmtNum(s.hours)}${s.hoursPlan ? `<span class="faint">/${U.fmtNum(s.hoursPlan)}</span>` : ''}</td>
        <td class="n mhide">${s.rateEff === null ? '<span class="faint">—</span>' : fmtEur0(s.rateEff)}</td>
        <td class="n mhide">${fmtEur0(s.margine)}</td></tr>`;
      })
      .join('')}</tbody>
    <tfoot><tr><td>${ps.length} progetti</td><td class="mhide"></td><td></td><td></td><td class="mhide"></td><td class="n">${fmtEur0(tot('fee'))}</td><td class="n mhide">${fmtEur0(tot('incassato'))}</td><td class="n">${fmtEur0(tot('daIncassare'))}</td><td class="n mhide">${U.fmtNum(tot('hours'))}</td><td class="mhide"></td><td class="n mhide">${fmtEur0(tot('margine'))}</td></tr></tfoot>
    </table></div>`;
}

function kanban(ps, stats, ctx) {
  const cols = V.status === 'tutti' ? U.PROJECT_STATUS : V.status === 'chiusi' ? U.PROJECT_STATUS.filter((s) => !OPEN.includes(s.id)) : U.PROJECT_STATUS.filter((s) => OPEN.includes(s.id) || s.id === 'completato');
  const openT = calc.taskBuckets(ctx.st);
  void openT;
  return `<div class="kanban">${cols
    .map((c) => {
      const items = (V.status === 'aperti' && c.id === 'completato' ? Object.values(ctx.st.projects).filter((p) => p.status === 'completato' && (ctx.area === 'all' || p.area === ctx.area)) : ps.filter((p) => p.status === c.id)).sort((a, b) => (a.due || '9') .localeCompare(b.due || '9'));
      return `<div class="col" data-col="${c.id}"><h4><span class="pill ${c.id}">${esc(c.name)}</span><span class="c">${items.length}</span></h4>${items
        .map((p) => {
          const s = stats[p.id];
          return `<div class="kcard" draggable="true" data-open="${p.id}" data-drag="${p.id}">
            <div class="kt">${esc(p.name)}</div>
            ${p.nextAction ? `<div class="small muted">→ ${esc(p.nextAction)}</div>` : ''}
            <div class="km">${ui.areaTag(p.area)}<span class="${s.overdue ? 'late-t' : ''}">${p.due ? fmtDateShort(p.due) : ''}</span></div>
            ${p.progress ? `<div class="prog"><i style="width:${p.progress}%"></i></div>` : ''}
            <div class="km"><span>${esc(p.client || '')}</span><span class="num">${s.fee ? fmtEur0(s.fee) : ''}</span></div></div>`;
        })
        .join('')}</div>`;
    })
    .join('')}</div><p class="small faint">Trascina una scheda per cambiare stato.</p>`;
}

function gantt(ps, stats) {
  const t = today();
  const start = V.gStart || U.addMonths(U.startOfMonth(t), -2);
  const months = 12;
  const end = U.addDays(U.addMonths(start, months), -1);
  const total = U.daysBetween(start, end) + 1;
  const pos = (d) => (U.clamp(U.daysBetween(start, d), 0, total) / total) * 100;
  const rows = ps.filter((p) => p.start || p.due).sort((a, b) => (a.start || a.due).localeCompare(b.start || b.due));
  const keys = calc.monthsBetween(start, end);
  const head = `<div class="gh"><div class="gname" style="cursor:default"><button class="btn sm icon ghost" data-g="-3" aria-label="Indietro">${ui.icon('left')}</button><button class="btn sm ghost" data-g="0">Oggi</button><button class="btn sm icon ghost" data-g="3" aria-label="Avanti">${ui.icon('right')}</button></div>
    <div class="gmonths" style="grid-template-columns:repeat(${months},1fr)">${keys.map((k) => `<div>${esc(U.monthLabel(k))}</div>`).join('')}</div></div>`;
  const cols = `<div class="gcols" style="grid-template-columns:repeat(${months},1fr)">${keys.map(() => '<i></i>').join('')}</div>`;
  const todayLine = t >= start && t <= end ? `<span class="gtoday" style="left:${pos(t)}%"></span>` : '';
  const body = rows.length
    ? rows
        .map((p) => {
          const s = p.start || p.due;
          const e = p.due || U.addDays(p.start, 30);
          const l = pos(s);
          const w = Math.max(0.8, pos(e) - l);
          const tip = `${p.name}\n${p.start ? 'Inizio ' + fmtDate(p.start) : ''}${p.due ? '\nConsegna ' + fmtDate(p.due) : '\nConsegna non indicata'}\n${U.statusName(U.PROJECT_STATUS, p.status)} · ${Number(p.progress) || 0}%`;
          return `<div class="gr"><div class="gname" data-open="${p.id}"><i class="dot ${p.area}"></i><span>${esc(p.name)}</span></div>
          <div class="glane">${cols}${todayLine}${e >= start && s <= end ? `<span class="gbar fill-${p.area || 'nd'} ${p.due ? '' : 'nodue'}" data-open="${p.id}" data-tip="${esc(tip)}" style="left:${l}%;width:${w}%"></span>${p.due && p.due >= start && p.due <= end ? `<span class="gdue" style="left:calc(${pos(p.due)}% - 5px)" data-tip="${esc('Consegna ' + fmtDate(p.due))}"></span>` : ''}` : ''}</div></div>`;
        })
        .join('')
    : `<div class="empty">Aggiungi data di inizio o consegna ai progetti per vederli nel cronoprogramma.</div>`;
  void stats;
  return `<div class="gantt">${head}${body}</div><p class="small faint">Barre dall'inizio alla consegna; il rombo è la consegna, la linea rossa è oggi.</p>`;
}

function bind(root, ctx) {
  root.querySelectorAll('[data-view]').forEach((b) =>
    b.addEventListener('click', () => {
      V.view = b.dataset.view;
      setPref('pview', V.view);
      ctx.rerender();
    })
  );
  root.querySelectorAll('[data-st]').forEach((b) =>
    b.addEventListener('click', () => {
      V.status = b.dataset.st;
      setPref('pstatus', V.status);
      ctx.rerender();
    })
  );
  const q = root.querySelector('[data-q]');
  q?.addEventListener(
    'input',
    U.debounce(() => {
      V.q = q.value;
      ctx.rerender();
      const nq = root.querySelector('[data-q]');
      nq.focus();
      nq.setSelectionRange(nq.value.length, nq.value.length);
    }, 200)
  );
  root.querySelectorAll('[data-act=new]').forEach((b) => b.addEventListener('click', () => newProject()));
  root.querySelectorAll('th[data-sort]').forEach((th) =>
    th.addEventListener('click', () => {
      ui.toggleSort(V.sort, th.dataset.sort);
      ctx.rerender();
    })
  );
  root.querySelectorAll('[data-open]').forEach((el) => el.addEventListener('click', () => openProject(el.dataset.open)));
  root.querySelectorAll('[data-g]').forEach((b) =>
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const n = Number(b.dataset.g);
      V.gStart = n === 0 ? null : U.addMonths(V.gStart || U.addMonths(U.startOfMonth(today()), -2), n);
      ctx.rerender();
    })
  );
  // trascinamento nel kanban
  let dragId = null;
  root.querySelectorAll('[data-drag]').forEach((c) => {
    c.addEventListener('dragstart', (e) => {
      dragId = c.dataset.drag;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragId);
    });
  });
  root.querySelectorAll('[data-col]').forEach((col) => {
    col.addEventListener('dragover', (e) => {
      e.preventDefault();
      col.classList.add('drop');
    });
    col.addEventListener('dragleave', () => col.classList.remove('drop'));
    col.addEventListener('drop', (e) => {
      e.preventDefault();
      col.classList.remove('drop');
      const id = e.dataTransfer.getData('text/plain') || dragId;
      if (id) setStatus(id, col.dataset.col);
    });
  });
}

export function setStatus(id, status) {
  const p = store.get('projects', id);
  if (!p || p.status === status) return;
  const log = [...(p.log || []), { id: U.uid(), d: today(), k: 'status', t: `Stato: ${U.statusName(U.PROJECT_STATUS, p.status)} → ${U.statusName(U.PROJECT_STATUS, status)}` }];
  const patch = { status, log };
  if (status === 'completato' && !p.progress) patch.progress = 100;
  store.patch('projects', id, patch);
}

// ---------- Nuovo progetto ----------
export function newProject(defaults = {}) {
  ui.modal({
    title: 'Nuovo progetto',
    ok: 'Crea progetto',
    body: `<div class="fgrid">${ui.fText('name', 'Nome del progetto', defaults.name, { req: true, af: true, full: true })}
      ${ui.fArea('area', 'Area', defaults.area || U.AREA_IDS[0], { none: false })}${ui.fClient('client', 'Cliente o committente', defaults.client || '')}
      ${ui.fEntity('entity', 'Entità contraente', defaults.entity || calc.defaultEntity(store.state(), defaults.area || U.AREA_IDS[0]), { hint: 'Chi firma con il cliente e incassa' })}${ui.fEur('fee', 'Compenso previsto per te', defaults.fee, { hint: 'Il tuo compenso, non il budget del progetto' })}
      ${ui.fDate('due', 'Consegna prevista', defaults.due)}${ui.fSelect('status', 'Stato', 'in_corso', U.PROJECT_STATUS.map((s) => [s.id, s.name]))}
      ${ui.fDate('start', 'Inizio', today())}</div>
`,
    onOpen: (m) => {
      let touched = false;
      m.elements.entity.addEventListener('change', () => (touched = true));
      m.elements.area.addEventListener('change', () => {
        if (!touched && m.elements.area.value !== ui.ADD_VALUE) m.elements.entity.value = calc.defaultEntity(store.state(), m.elements.area.value);
      });
    },
    onOk: (f) => {
      const v = ui.readForm(f);
      if (!v.name) throw new Error('Dai un nome al progetto');
      const p = store.put('projects', { ...v, progress: 0, log: [] });
      setTimeout(() => openProject(p.id), 50);
    },
  });
}

// ---------- Scheda progetto ----------
const PRATICHE = ['', 'CILA', 'CILAS', 'SCIA', 'SCIA alternativa al PdC', 'Permesso di costruire', 'Autorizzazione paesaggistica', 'Agibilità (SCA)', 'Altro'];
let tab = 'panoramica';
export function openProject(id, startTab) {
  const p0 = store.get('projects', id);
  if (!p0) return;
  if (startTab) tab = startTab;
  ui.openDrawer((el, d) => {
    const draw = () => {
      const p = store.get('projects', id);
      if (!p) return ui.closeDrawer();
      const ctx = d.ctx();
      const s = ctx.stats[id];
      const tasks = Object.values(ctx.st.tasks).filter((t) => t.project === id);
      const openN = tasks.filter((t) => t.status !== 'fatto').length;
      el.classList.add('wide');
      el.innerHTML = `<div class="dh"><i class="dot ${p.area}"></i><input class="title-in" value="${esc(p.name)}" aria-label="Nome del progetto" data-name>
          <span class="saved" data-saved></span>
          <button class="btn icon ghost" data-act="more" aria-label="Altre azioni">${ui.icon('more')}</button>
          <button class="btn icon ghost" data-act="close" aria-label="Chiudi">${ui.icon('x')}</button></div>
        ${hero(p, s, tasks, ctx)}
        <div class="tabs" role="tablist">${[
          ['panoramica', 'Panoramica'],
          ['attivita', `Attività${openN ? ` (${openN})` : ''}`],
          ['file', `File${DR.cached(id)?.files?.length ? ` (${DR.cached(id).files.length})` : ''}`],
          ['economia', 'Economia'],
          ['tempo', 'Tempo'],
          ['cronistoria', 'Cronistoria'],
        ]
          .map(([k, l]) => `<button role="tab" data-tab="${k}" class="${tab === k ? 'on' : ''}" aria-selected="${tab === k}">${l}</button>`)
          .join('')}</div>
        <div class="db" data-tabbody></div>`;
      const tb = el.querySelector('[data-tabbody]');
      if (tab === 'panoramica') panoramica(tb, p, s, d);
      else if (tab === 'attivita') attivitaTab(tb, p, tasks, ctx);
      else if (tab === 'file') filesTab(tb, p);
      else if (tab === 'economia') economiaTab(tb, p, s, ctx);
      else if (tab === 'tempo') tempoTab(tb, p, s, ctx);
      else cronistoria(tb, p, tasks, ctx);
      el.querySelectorAll('[data-tab]').forEach((b) =>
        b.addEventListener('click', () => {
          tab = b.dataset.tab;
          draw();
        })
      );
      el.querySelector('[data-act=close]').onclick = ui.closeDrawer;
      const nameIn = el.querySelector('[data-name]');
      nameIn.addEventListener(
        'input',
        U.debounce(() => {
          if (nameIn.value.trim()) {
            d.silent = true;
            store.patch('projects', id, { name: nameIn.value.trim() });
          }
        }, 450)
      );
      el.querySelector('[data-act=more]').onclick = (e) =>
        ui.popMenu(e.currentTarget, [
          { label: 'Duplica', icon: 'copy', onClick: () => duplicate(id) },
          { label: 'Copia scheda per Notion', icon: 'copy', onClick: () => copyMarkdown(id, d.ctx()) },
          { label: p.status === 'archiviato' ? 'Ripristina' : 'Archivia', icon: 'archive', onClick: () => setStatus(id, p.status === 'archiviato' ? 'in_corso' : 'archiviato') },
          { sep: true },
          { label: 'Elimina progetto', icon: 'trash', danger: true, onClick: () => removeProject(id) },
        ]);
    };
    d.draw = draw;
    d.ctx = () => ctxGetter();
    draw();
    const off = store.onChange(() => {
      if (d.silent) {
        d.silent = false;
        refreshStats(el, id, d);
        return;
      }
      // non ridisegno mentre si scrive in un campo della scheda
      if (el.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return refreshStats(el, id, d);
      draw();
    });
    d.cleanup.push(off);
  });
}
let ctxGetter = () => ({});
export function setCtxGetter(f) {
  ctxGetter = f;
}

// Testata colorata del progetto: fronte, stato, prossimo passo, consegna, ore e avanzamento
function hero(p, s, tasks, ctx) {
  const t = today();
  const A = U.AREAS[p.area];
  const open = tasks.filter((x) => x.status !== 'fatto').sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.time || '99').localeCompare(b.time || '99'));
  const nt = open[0];
  const next = nt ? `${nt.title}${nt.due ? ' · ' + U.relDay(nt.due) + (nt.time ? ' ' + nt.time : '') : ''}` : p.nextAction || 'Nessuna prossima azione';
  const doneN = tasks.length - open.length;
  const prog = Math.max(0, Math.min(100, Number(p.progress) || 0));
  const meta = [p.client, p.place, U.statusName(U.PROJECT_STATUS, p.status)].filter(Boolean).join(' · ');
  const style = p.area ? `background:var(--${p.area});color:var(--${p.area}-on,#141414)` : '';
  return `<div class="phero ${esc(p.area || '')}" style="${style}">
    <div><div class="pl">${esc(A ? A.name : 'SENZA FRONTE')}${p.pratica ? ' · ' + esc(p.pratica.toUpperCase()) : ''}</div><div class="pm">${esc(meta)}</div></div>
    <div class="pk">
      <div style="flex:1 1 220px"><small>Prossimo passo</small><b class="t">${esc(next)}</b></div>
      <div><small>Consegna</small><b class="${s?.overdue ? 'late-t' : ''}" style="${s?.overdue ? 'color:inherit;text-decoration:underline wavy' : ''}">${p.due ? esc(U.fmtDateShort(p.due)) : '—'}</b></div>
      <div><small>Ore</small><b>${U.fmtNum(s?.hours || 0)}${s?.hoursPlan ? ` <span style="font-size:13px;font-weight:600">su ${U.fmtNum(s.hoursPlan)}</span>` : ''}</b></div>
    </div>
    <div class="pbar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${prog}" aria-label="Avanzamento del progetto"><i style="width:${prog}%"></i></div>
    <div class="pbl"><span>Avanzamento ${prog}%</span><span>${doneN} di ${tasks.length} attività fatte${s?.overdue ? ' · consegna superata' : ''}</span></div>
  </div>`;
}

// Ore per fase: lavorate (registrate) contro stimate, dalle fasi delle attività
function fasiHtml(p, ctx) {
  const st = ctx.st;
  const tt = calc.taskTime(st);
  const tasks = Object.values(st.tasks).filter((x) => x.project === p.id);
  const by = new Map();
  for (const x of tasks) {
    const k = (x.fase || '').trim() || 'Senza fase';
    const r = by.get(k) || { est: 0, done: 0 };
    r.est += Number(x.est) || 0;
    r.done += tt[x.id] || 0;
    by.set(k, r);
  }
  const loose = U.sum(Object.values(st.time).filter((e) => e.project === p.id && !e.task), (e) => e.min);
  if (loose) {
    const r = by.get('Senza fase') || { est: 0, done: 0 };
    r.done += loose;
    by.set('Senza fase', r);
  }
  const rows = [...by.entries()].filter(([, r]) => r.est || r.done);
  if (!rows.length || (rows.length === 1 && rows[0][0] === 'Senza fase')) return '';
  const max = Math.max(...rows.map(([, r]) => Math.max(r.est, r.done)));
  const h = (m) => U.fmtNum(Math.round((m / 60) * 2) / 2);
  const pct = (m) => ((m / max) * 100).toFixed(2);
  const totE = U.sum(rows, ([, r]) => r.est);
  const totD = U.sum(rows, ([, r]) => r.done);
  return `<div class="card fasi" style="margin-bottom:14px;padding:14px 16px"><h3 style="font-size:16px;margin-bottom:8px">Ore per fase<span class="grow"></span><small>lavorate su stimate · ${h(totD)} su ${h(totE)} h</small></h3>
    ${rows
      .map(([k, r]) => {
        const over = r.est && r.done > r.est;
        return `<div class="fr" data-tip="${esc(`${k}\n${h(r.done)} h lavorate${r.est ? ' su ' + h(r.est) + ' h stimate' : ''}${over ? '\n' + h(r.done - r.est) + ' h oltre la stima' : ''}`)}"><span class="nm">${esc(k)}</span><span class="tr">${r.est ? `<i class="est" style="width:${pct(r.est)}%"></i>` : ''}<i class="done" style="width:${pct(Math.min(r.done, r.est || r.done))}%;${p.area ? `background:var(--${p.area})` : ''}"></i>${over ? `<i class="ovr" style="left:calc(${pct(r.est)}% + 2px);width:calc(${pct(r.done - r.est)}% - 2px)"></i>` : ''}</span><span class="v">${h(r.done)}${r.est ? ' su ' + h(r.est) : ''} h${over ? ` <b class="late-t">+${h(r.done - r.est)}</b>` : ''}</span></div>`;
      })
      .join('')}
    <div class="legend"><span><i style="background:${p.area ? `var(--${p.area})` : 'var(--ink)'}"></i>lavorate</span><span><i style="background:var(--fill2)"></i>stimate</span><span><i style="background:var(--danger)"></i>oltre la stima</span></div></div>`;
}

function statsHtml(p, s) {
  const rate = (v) => (v === null || v === undefined ? '—' : fmtEur0(v) + '/h');
  return `<div class="mstats" data-stats>
    <div class="mstat"><span>Compenso concordato</span><b>${fmtEur0(s.fee)}</b><small>${p.budget ? 'budget progetto ' + fmtEur0(p.budget) : 'solo la tua parte'}</small></div>
    <div class="mstat"><span>Incassato</span><b>${fmtEur0(s.incassato)}</b><small>${s.fee ? Math.round((s.incassato / s.fee) * 100) + '% del compenso' : ''}</small></div>
    <div class="mstat"><span>Da incassare</span><b>${fmtEur0(s.daIncassare)}</b><small>${s.previste ? 'previsti ' + fmtEur0(s.previste) : 'nessuna entrata prevista'}</small></div>
    <div class="mstat"><span>Costi diretti</span><b>${fmtEur0(s.costi)}</b><small>${p.costPlan ? 'previsti ' + fmtEur0(p.costPlan) : 'nessuna previsione'}</small></div>
    <div class="mstat"><span>Margine</span><b>${fmtEur0(s.margine)}</b><small>${s.fee ? Math.round(s.marginePct) + '% del compenso' : '—'}</small></div>
    <div class="mstat"><span>Ore</span><b>${U.fmtNum(s.hours)} h</b><small>${s.hoursPlan ? 'previste ' + U.fmtNum(s.hoursPlan) + ' h' : 'nessuna previsione'}</small></div>
    <div class="mstat"><span>Compenso orario effettivo</span><b>${rate(s.rateEff)}</b><small>previsto ${rate(s.ratePlan)}</small></div>
    <div class="mstat"><span>€/h stimato a fine lavoro</span><b>${rate(s.rateProj)}</b><small>da ore e avanzamento</small></div>
    <div class="mstat"><span>Maturato da incassare</span><b>${fmtEur0(s.salDaFatturare)}</b><small>${s.progress}% di avanzamento</small></div>
  </div>${alerts(p, s)}`;
}
function alerts(p, s) {
  const a = [];
  if (s.overdue) a.push(`Consegna superata (${fmtDate(p.due)})`);
  if (s.hoursAlert) a.push(`Ore al ${Math.round(s.hoursUsedPct)}% del previsto con avanzamento al ${s.progress}%`);
  if (s.salDaFatturare > 0) a.push(`Lavoro maturato non ancora incassato: ${fmtEur0(s.salDaFatturare)}`);
  if (s.costDelta > 0) a.push(`Costi oltre il previsto di ${fmtEur0(s.costDelta)}`);
  return a.length ? `<div class="banner" role="note">${ui.icon('alert')}<div>${a.map(esc).join('<br>')}</div></div>` : '';
}
function refreshStats(el, id, d) {
  const box = el.querySelector('[data-stats]');
  if (!box) return;
  const ctx = d.ctx();
  const p = store.get('projects', id);
  if (!p) return;
  const wrap = document.createElement('div');
  wrap.innerHTML = statsHtml(p, ctx.stats[id]);
  const next = box.nextElementSibling?.classList.contains('banner') ? box.nextElementSibling : null;
  next?.remove();
  box.replaceWith(...wrap.childNodes);
}

function panoramica(tb, p, s, d) {
  tb.innerHTML = `${fasiHtml(p, d.ctx())}${statsHtml(p, s)}
    <form class="fgrid" data-form>
      ${ui.fArea('area', 'Area', p.area, { none: false })}${ui.fSelect('status', 'Stato', p.status, U.PROJECT_STATUS.map((x) => [x.id, x.name]))}
      ${ui.fClient('client', 'Cliente o committente', p.client)}${ui.fEntity('entity', 'Entità contraente', calc.entityOf(store.state(), p), { hint: 'Chi firma con il cliente e incassa' })}
      ${ui.fText('place', 'Luogo', p.place)}${ui.fDate('start', 'Inizio', p.start)}${ui.fDate('due', 'Consegna prevista', p.due)}
      <label class="field full"><span>Avanzamento: <b data-pv>${Number(p.progress) || 0}%</b></span><input type="range" name="progress" data-t="num" min="0" max="100" step="5" value="${Number(p.progress) || 0}" style="accent-color:var(--ink)"></label>
      ${ui.fText('nextAction', 'Prossima azione', p.nextAction, { full: true, ph: 'Il prossimo passo concreto' })}
      ${ui.fEur('fee', 'Compenso concordato (tuo)', p.fee, { hint: 'Quanto spetta a te' })}${ui.fEur('budget', 'Budget complessivo del progetto', p.budget, { hint: 'Solo informativo: non entra nei tuoi conti' })}
      ${ui.fEur('costPlan', 'Costi diretti previsti', p.costPlan)}${ui.fNum('hoursPlan', 'Ore previste', p.hoursPlan, { ph: 'Es. 120' })}
      ${ui.fText('collab', 'Collaboratori', p.collab, { full: true, ph: 'Nomi separati da virgola' })}
      ${ui.fTextarea('desc', 'Descrizione', p.desc, { rows: 3 })}
      <div class="full section-title" style="margin:6px 0 0">Dati catastali e pratica edilizia</div>
      ${ui.fText('catasto', 'Dati catastali', p.catasto, { ph: 'Foglio, particella, sub' })}${ui.fSelect('pratica', 'Pratica', p.pratica || '', PRATICHE.map((x) => [x, x || '—']))}
      ${ui.fText('protocollo', 'Protocollo', p.protocollo)}${ui.fDate('dataPres', 'Data di presentazione', p.dataPres)}
      ${ui.fTextarea('notes', 'Note', p.notes, { rows: 3 })}
    </form>

    <div class="section-title">Documenti e collegamenti</div>
    <div class="links-list" data-links>${(p.links || [])
      .map((l) => {
        const url = U.safeUrl(l.url);
        const kind = /drive\.google|docs\.google/.test(url) ? 'Drive' : /notion\.(so|site|com)/.test(url) ? 'Notion' : /dropbox/.test(url) ? 'Dropbox' : '';
        return `<div class="lrow">${ui.icon('link')}${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(l.label || url)}</a>` : `<span style="flex:1">${esc(l.label)}</span>`}${kind ? `<span class="pill">${kind}</span>` : ''}<button class="btn sm icon ghost" data-dellink="${esc(l.id)}" aria-label="Rimuovi collegamento">${ui.icon('x')}</button></div>`;
      })
      .join('')}</div>
    <form class="qadd" data-addlink style="margin-top:8px"><select class="ctl" name="kind" style="width:150px">${['Preventivo', 'Contratto', 'Fattura', 'Elaborati grafici', 'Computo metrico', 'Verbale', 'Documento amministrativo', 'Cartella Drive', 'Pagina Notion', 'Altro'].map((k) => `<option>${k}</option>`).join('')}</select><input class="ctl" name="url" placeholder="Incolla il link (Drive, Notion, Dropbox…)" inputmode="url"><button class="btn">Aggiungi</button></form>
    <p class="small faint">I file restano dove sono: qui salvi solo il collegamento.</p>`;
  const form = tb.querySelector('[data-form]');
  const saved = tb.closest('.drawer').querySelector('[data-saved]');
  ui.autosave(
    form,
    (v) => {
      const p1 = store.get('projects', p.id);
      if (v.status !== p1.status) {
        setStatus(p.id, v.status);
        delete v.status;
      }
      d.silent = true;
      store.patch('projects', p.id, v);
    },
    saved
  );
  const rng = form.querySelector('[name=progress]');
  rng.addEventListener('input', () => (tb.querySelector('[data-pv]').textContent = rng.value + '%'));
  tb.querySelector('[data-addlink]').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const url = f.url.value.trim();
    if (!url) return;
    const full = /^https?:\/\//i.test(url) ? url : 'https://' + url;
    const links = [...(store.get('projects', p.id).links || []), { id: U.uid(), label: f.kind.value, url: full }];
    store.patch('projects', p.id, { links });
  });
  tb.querySelectorAll('[data-dellink]').forEach((b) =>
    b.addEventListener('click', () => {
      const links = (store.get('projects', p.id).links || []).filter((l) => l.id !== b.dataset.dellink);
      store.patch('projects', p.id, { links });
    })
  );
}

function taskRow(t, tt) {
  const late = t.status !== 'fatto' && t.due && t.due < today();
  return `<div class="task ${t.status === 'fatto' ? 'done' : ''}"><button class="tick" data-tick="${t.id}" aria-label="${t.status === 'fatto' ? 'Riapri' : 'Completa'}: ${esc(t.title)}">${t.status === 'fatto' ? `<svg class="i" viewBox="0 0 24 24" style="width:12px;height:12px;color:var(--panel)"><path d="M5 12l5 5L20 7"/></svg>` : ''}</button>
    <div class="tt" data-task="${t.id}"><span>${esc(t.title)}</span><span class="meta">${t.prio && t.prio !== 'media' ? `<span><i class="prio ${t.prio}"></i> ${esc(t.prio)}</span>` : ''}${t.due ? `<span class="${late ? 'late-t' : ''}">${esc(U.relDay(t.due))}${t.time ? ' ' + esc(t.time) : ''}</span>` : ''}${t.rec ? '<span>↻</span>' : ''}${tt[t.id] ? `<span>${fmtMin(tt[t.id])}${t.est ? ' / ' + fmtMin(t.est) : ''}</span>` : t.est ? `<span>stima ${fmtMin(t.est)}</span>` : ''}</span></div>
    <div class="side-m"><button class="btn sm icon ghost" data-play="${t.id}" aria-label="Avvia timer">${ui.icon('play')}</button></div></div>`;
}
function attivitaTab(tb, p, tasks, ctx) {
  const tt = calc.taskTime(ctx.st);
  const open = tasks.filter((t) => t.status !== 'fatto');
  const done = tasks.filter((t) => t.status === 'fatto');
  const groups = U.groupBy(open.sort((a, b) => (a.due || '9').localeCompare(b.due || '9')), (t) => t.fase || '');
  tb.innerHTML = `<form class="qadd" data-qadd><input class="ctl" name="t" placeholder="Nuova attività… (es. sopralluogo venerdì 10:00 !alta)" autocomplete="off"><input class="ctl" name="fase" list="fasi-p" placeholder="Fase" style="max-width:170px"><button class="btn primary">Aggiungi</button></form>
    <datalist id="fasi-p">${F.FASI_STD.map((f) => `<option value="${esc(f)}">`).join('')}</datalist>
    ${open.length ? '' : '<div class="empty small">Nessuna attività aperta. Qual è il prossimo passo?</div>'}
    ${[...groups]
      .map(([fase, ts]) => `<div class="group-h">${esc(fase || 'Senza fase')}<span class="faint">${ts.length}</span></div><div class="tasks">${ts.map((t) => taskRow(t, tt)).join('')}</div>`)
      .join('')}
    ${done.length ? `<details style="margin-top:14px"><summary class="small muted" style="cursor:pointer">Completate (${done.length})</summary><div class="tasks">${done.map((t) => taskRow(t, tt)).join('')}</div></details>` : ''}`;
  tb.querySelector('[data-qadd]').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    if (F.quickTask(f.t.value, { project: p.id, fase: f.fase.value.trim() })) f.t.value = '';
  });
  bindTasks(tb);
}
export function bindTasks(root) {
  root.querySelectorAll('[data-tick]').forEach((b) => b.addEventListener('click', (e) => (e.stopPropagation(), F.toggleTask(b.dataset.tick))));
  root.querySelectorAll('[data-task]').forEach((b) => b.addEventListener('click', () => F.openTask(b.dataset.task)));
  root.querySelectorAll('[data-play]').forEach((b) => b.addEventListener('click', (e) => (e.stopPropagation(), F.startTimer({ task: b.dataset.play }))));
}

function economiaTab(tb, p, s, ctx) {
  const items = ctx.ledger.filter((e) => e.project === p.id && !e.derived).sort((a, b) => b.date.localeCompare(a.date));
  const kindName = U.KIND_NAMES;
  tb.innerHTML = `<div class="mstats">
      <div class="mstat"><span>Compenso</span><b>${fmtEur0(s.fee)}</b></div><div class="mstat"><span>Incassato</span><b>${fmtEur0(s.incassato)}</b></div><div class="mstat"><span>Da incassare</span><b>${fmtEur0(s.daIncassare)}</b></div>
      <div class="mstat"><span>Costi diretti</span><b>${fmtEur0(s.costi)}</b><small>${p.costPlan ? 'previsti ' + fmtEur0(p.costPlan) : ''}</small></div><div class="mstat"><span>Margine atteso</span><b>${fmtEur0(s.margine)}</b></div><div class="mstat"><span>Entrate previste</span><b>${fmtEur0(s.previste)}</b></div></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">${['incasso', 'prevista', 'spesa'].map((t) => `<button class="btn sm ${t === 'incasso' ? 'primary' : ''}" data-newmove="${t}">${ui.icon('plus')}${{ incasso: 'Incasso', prevista: 'Entrata prevista', spesa: 'Costo della commessa' }[t]}</button>`).join('')}</div>
    ${
      items.length
        ? `<div class="tbl-wrap"><table class="tbl"><tbody>${items
            .map(
              (e) => `<tr data-mv="${esc(e.ref)}" data-src="${e.src}"><td style="width:90px">${fmtDateShort(e.date)}</td><td><div class="t-main">${esc(e.label || kindName[e.kind])}</div><div class="t-sub">${kindName[e.kind]}${e.kind === 'fattura' ? (e.paid ? ' · incassata' : ' · da incassare') : ''}${e.rec ? ' · ricorrente' : ''}</div></td><td>${e.src === 'netto' ? '<span class="pill netto">NETTO</span>' : ''}</td><td class="n ${e.kind === 'spesa' || e.kind === 'fiscale' ? 'muted' : ''}">${e.kind === 'spesa' || e.kind === 'fiscale' ? '−' : ''}${fmtEur(e.amount)}</td></tr>`
            )
            .join('')}</tbody></table></div>`
        : '<div class="empty small">Nessun movimento collegato a questo progetto.</div>'
    }`;
  tb.querySelectorAll('[data-newmove]').forEach((b) => b.addEventListener('click', () => F.openMove(null, b.dataset.newmove, { project: p.id, client: b.dataset.newmove !== 'spesa' ? p.client : '' })));
  tb.querySelectorAll('[data-mv]').forEach((r) => r.addEventListener('click', () => (r.dataset.src === 'netto' ? F.openNettoItem(r.dataset.mv) : F.openMove(r.dataset.mv.split(':')[0]))));
}

function tempoTab(tb, p, s, ctx) {
  const entries = Object.values(ctx.st.time)
    .filter((e) => e.project === p.id || ctx.st.tasks[e.task]?.project === p.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  tb.innerHTML = `<div class="mstats"><div class="mstat"><span>Ore registrate</span><b>${U.fmtNum(s.hours)} h</b><small>fatturabili ${U.fmtNum(s.minBill / 60)} h</small></div><div class="mstat"><span>Ore previste</span><b>${s.hoursPlan ? U.fmtNum(s.hoursPlan) + ' h' : '—'}</b><small>${s.hoursDelta !== null ? (s.hoursDelta > 0 ? 'oltre di ' : 'restano ') + U.fmtNum(Math.abs(s.hoursDelta)) + ' h' : ''}</small></div><div class="mstat"><span>€/h effettivo</span><b>${s.rateEff === null ? '—' : fmtEur0(s.rateEff)}</b></div></div>
    <div style="display:flex;gap:6px;margin-bottom:12px"><button class="btn sm primary" data-act="timer">${ui.icon('play')}Avvia timer</button><button class="btn sm" data-act="add">${ui.icon('plus')}Registra ore</button></div>
    ${
      entries.length
        ? `<div class="tbl-wrap"><table class="tbl"><tbody>${entries
            .map(
              (e) => `<tr data-time="${e.id}" data-open><td style="width:90px">${fmtDateShort(e.date)}</td><td><div>${esc(ctx.st.tasks[e.task]?.title || e.note || 'Lavoro sul progetto')}</div><div class="t-sub">${e.bill ? 'fatturabile' : 'non fatturabile'}${e.dev ? ' · sviluppo' : ''}${e.src === 'timer' ? ' · timer' : ''}</div></td><td class="n">${fmtMin(e.min)}</td></tr>`
            )
            .join('')}</tbody></table></div>`
        : '<div class="empty small">Nessuna ora registrata.</div>'
    }`;
  tb.querySelector('[data-act=timer]').onclick = () => F.startTimer({ project: p.id });
  tb.querySelector('[data-act=add]').onclick = () => F.openTime(null, { project: p.id });
  tb.querySelectorAll('[data-time]').forEach((r) => r.addEventListener('click', () => F.openTime(r.dataset.time)));
}

// ---------- File del progetto (Google Drive) ----------
// I file stanno nella cartella Drive "Regia Pro / AREA / Progetto": qui li carichi e li consulti.
const UPQ = new Map(); // progetto → file in caricamento
const FQ = new Map(); // progetto → testo di ricerca
function refreshFilesTab(pid) {
  const cur = document.querySelector(`[data-ftab="${pid}"]`);
  const p = store.get('projects', pid);
  if (cur && p) filesTab(cur, p);
}
function paintUp(it) {
  const row = document.querySelector(`[data-upq="${it.id}"]`);
  if (!row) return;
  row.querySelector('i').style.width = Math.round(it.pct * 100) + '%';
  row.querySelector('small').textContent = it.st === 'err' ? it.err : it.st === 'ok' ? 'Caricato' : it.st === 'wait' ? 'In attesa' : Math.round(it.pct * 100) + '%';
  row.classList.toggle('err', it.st === 'err');
}
async function uploadFiles(pid, list) {
  const files = [...list].filter((f) => f && f.size >= 0);
  if (!files.length) return;
  const items = files.map((f) => ({ id: U.uid(), name: f.name, size: f.size, pct: 0, st: 'wait' }));
  UPQ.set(pid, [...(UPQ.get(pid) || []), ...items]);
  refreshFilesTab(pid);
  let folder;
  try {
    folder = (await DR.projectFolder(pid)).folder;
  } catch (e) {
    items.forEach((it) => Object.assign(it, { st: 'err', err: e.message }));
    refreshFilesTab(pid);
    return;
  }
  const ok = [];
  for (const [i, f] of files.entries()) {
    const it = items[i];
    it.st = 'up';
    paintUp(it);
    try {
      await DR.upload(f, folder, (x) => ((it.pct = x), paintUp(it)));
      Object.assign(it, { st: 'ok', pct: 1 });
      ok.push(f.name);
    } catch (e) {
      Object.assign(it, { st: 'err', err: e.message });
    }
    paintUp(it);
  }
  if (ok.length) {
    const p = store.get('projects', pid);
    store.patch('projects', pid, { log: [...(p.log || []), { id: U.uid(), d: today(), k: 'file', t: `Caricati su Drive: ${ok.join(', ')}` }] });
    try {
      await DR.listFiles(pid);
    } catch {}
    ui.toast(ok.length === 1 ? 'File caricato su Drive' : `${ok.length} file caricati su Drive`);
  }
  setTimeout(() => {
    UPQ.set(pid, (UPQ.get(pid) || []).filter((x) => x.st !== 'ok'));
    refreshFilesTab(pid);
  }, 1200);
  refreshFilesTab(pid);
}
function filesTab(tb, p) {
  tb.dataset.ftab = p.id;
  const conf = DR.configured();
  const conn = DR.connected();
  const c = DR.cached(p.id);
  const qtxt = FQ.get(p.id) || '';
  const all = c?.files || [];
  const files = qtxt ? all.filter((f) => U.norm(f.name).includes(U.norm(qtxt))) : all;
  const queue = UPQ.get(p.id) || [];
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
  const areaName = U.AREAS[p.area]?.name || 'Senza area';
  const actions = conn
    ? `<label class="btn primary">${ui.icon('upload')}Carica file<input type="file" multiple hidden data-up></label>${touch ? `<label class="btn">${ui.icon('camera')}Scatta foto<input type="file" accept="image/*" capture="environment" hidden data-up></label>` : ''}<button class="btn icon ghost" data-fact="refresh" aria-label="Aggiorna elenco" data-tip="Aggiorna l'elenco da Drive">${ui.icon('refresh')}</button>`
    : conf
      ? `<button class="btn primary" data-fact="conn">${ui.icon('cloud')}Collega Google Drive</button>`
      : `<button class="btn primary" data-fact="setup">${ui.icon('settings')}Configura Google</button>`;
  tb.innerHTML = `<div class="fbar">${p.drive?.link ? `<a class="btn sm" href="${esc(p.drive.link)}" target="_blank" rel="noopener">${ui.icon('external')}Apri la cartella su Drive</a>` : `<span class="small faint">Cartella su Drive: ${esc(U.APP_NAME)} › ${esc(areaName)} › ${esc(p.name)}</span>`}<span class="grow"></span>${actions}</div>
    ${!conf ? `<div class="note-box" style="margin:12px 0">Per caricare i file sul tuo Drive serve collegare Google una volta, con lo stesso ID client di Google Calendar. Vai in <b>Impostazioni → Google</b> e segui la guida.</div>` : !conn ? `<p class="small muted" style="margin:10px 0">Collega Google Drive per caricare file e vedere quelli della cartella del progetto. L'accesso dura circa un'ora, poi basta un tocco per ricollegarlo.</p>` : ''}
    ${conn && !touch ? `<div class="dropzone" data-drop>${ui.icon('upload')} Trascina qui i file da caricare</div>` : ''}
    ${queue.length ? `<div class="upq">${queue.map((it) => `<div class="uprow ${it.st === 'err' ? 'err' : ''}" data-upq="${it.id}"><span class="un">${esc(it.name)}<small>${it.st === 'err' ? esc(it.err) : it.st === 'ok' ? 'Caricato' : it.st === 'wait' ? 'In attesa' : Math.round(it.pct * 100) + '%'}</small></span><span class="prog"><i style="width:${Math.round(it.pct * 100)}%"></i></span></div>`).join('')}</div>` : ''}
    ${all.length > 8 ? `<input class="ctl" data-fsearch placeholder="Cerca tra i file…" value="${esc(qtxt)}" style="margin:12px 0 4px" aria-label="Cerca tra i file">` : ''}
    <div class="flist">${
      files.length
        ? files
            .map((f) => {
              const k = DR.kindOf(f);
              const meta = [DR.isFolder(f) ? '' : DR.fmtSize(f.size), f.modifiedTime ? U.fmtDateShort(f.modifiedTime.slice(0, 10)) : '', f.lastModifyingUser?.displayName || ''].filter(Boolean).join(' · ');
              return `<a class="frow" href="${esc(U.safeUrl(f.webViewLink) || '#')}" target="_blank" rel="noopener"><span class="fk ${DR.isFolder(f) ? 'dir' : ''}">${DR.isFolder(f) ? ui.icon('folder') : esc(DR.badge(f))}</span><span class="fn"><b>${esc(f.name)}</b><small>${esc(k)}${meta ? ' · ' + esc(meta) : ''}</small></span>${ui.icon('external', 'faint')}</a>`;
            })
            .join('')
        : `<div class="empty small"><b>${qtxt ? 'Nessun file con questo nome' : c ? 'Nessun file in questa cartella' : 'Ancora nessun file'}</b>${qtxt ? '' : conn ? 'Carica preventivi, elaborati, foto del cantiere: finiscono nella cartella del progetto su Drive.' : 'I file caricati finiscono su Drive, in una cartella dedicata al progetto.'}</div>`
    }</div>
    ${c?.at ? `<p class="small faint" style="margin:8px 2px 0">Elenco aggiornato alle ${new Date(c.at).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}${conn ? '' : ' · collega Drive per aggiornarlo'}</p>` : ''}
    ${DR.error() ? `<p class="small late-t">${esc(DR.error())}</p>` : ''}`;

  const refresh = async (quiet) => {
    try {
      await DR.listFiles(p.id);
    } catch (e) {
      if (!quiet) ui.toast(e.message);
    }
    refreshFilesTab(p.id);
  };
  tb.querySelectorAll('[data-up]').forEach((inp) =>
    inp.addEventListener('change', () => {
      const fl = [...inp.files];
      inp.value = '';
      uploadFiles(p.id, fl);
    })
  );
  tb.querySelector('[data-fact=refresh]')?.addEventListener('click', () => refresh(false));
  tb.querySelector('[data-fact=conn]')?.addEventListener('click', async () => {
    try {
      await DR.connect();
      ui.toast('Google Drive collegato');
      await refresh(true);
    } catch (e) {
      ui.toast(e.message);
    }
  });
  tb.querySelector('[data-fact=setup]')?.addEventListener('click', () => {
    ui.closeDrawer();
    location.hash = '#impostazioni';
  });
  const fs = tb.querySelector('[data-fsearch]');
  fs?.addEventListener('input', () => {
    FQ.set(p.id, fs.value);
    const pos = fs.selectionStart;
    refreshFilesTab(p.id);
    const n = document.querySelector(`[data-ftab="${p.id}"] [data-fsearch]`);
    n?.focus();
    n?.setSelectionRange(pos, pos);
  });
  // trascinamento: un solo gruppo di ascoltatori per contenitore (il contenuto si ridisegna spesso)
  if (!tb._dnd) {
    tb._dnd = true;
    const zone = () => tb.querySelector('[data-drop]');
    tb.addEventListener('dragover', (e) => {
      if (!zone() || ![...(e.dataTransfer?.types || [])].includes('Files')) return;
      e.preventDefault();
      zone().classList.add('on');
    });
    tb.addEventListener('dragleave', (e) => e.target === zone() && zone().classList.remove('on'));
    tb.addEventListener('drop', (e) => {
      if (!zone() || !e.dataTransfer?.files?.length) return;
      e.preventDefault();
      zone().classList.remove('on');
      uploadFiles(tb.dataset.ftab, e.dataTransfer.files);
    });
  }
  // aggiorno l'elenco da Drive all'apertura (se è vecchio di più di 30 secondi)
  if (conn && p.drive?.folder && (!c || Date.now() - c.at > 30000) && !tb._loading) {
    tb._loading = true;
    refresh(true);
  }
}

function cronistoria(tb, p, tasks, ctx) {
  const ev = [];
  ev.push({ d: U.iso(new Date(p.c || Date.now())), t: 'Progetto creato', k: 'sys' });
  for (const l of p.log || []) ev.push({ d: l.d, t: l.t, k: l.k, id: l.id });
  for (const t of tasks) if (t.status === 'fatto' && t.done) ev.push({ d: t.done, t: `Completata: ${t.title}`, k: 'task' });
  for (const e of ctx.ledger) {
    if (e.project !== p.id || e.derived) continue;
    if (e.kind === 'fattura') ev.push({ d: e.date, t: `Fattura ${e.number || ''} emessa: ${fmtEur(e.amount)}`, k: 'eco' });
    if (e.kind === 'incasso') ev.push({ d: e.date, t: `Incasso ${fmtEur(e.amount)}${e.label ? ' · ' + e.label : ''}`, k: 'eco' });
    if (e.kind === 'fattura' && e.paid && e.src === 'man') ev.push({ d: e.paid, t: `Incassata fattura ${e.number || ''}: ${fmtEur(e.amount)}`, k: 'eco' });
  }
  if (p.dataPres && p.pratica) ev.push({ d: p.dataPres, t: `Presentata ${p.pratica}${p.protocollo ? ' (prot. ' + p.protocollo + ')' : ''}`, k: 'sys' });
  ev.sort((a, b) => b.d.localeCompare(a.d));
  tb.innerHTML = `<form data-note class="fgrid" style="margin-bottom:16px">${ui.fDate('d', 'Data', today())}<label class="field"><span>Tipo</span><select class="ctl" name="k"><option value="note">Annotazione</option><option value="cantiere">Visita in cantiere</option><option value="riunione">Riunione</option><option value="telefonata">Telefonata</option></select></label>
      <label class="field full"><span>Cosa è successo</span><textarea class="ctl" name="t" rows="3" placeholder="Es. sopralluogo con impresa: verificati i getti, da rivedere il nodo del solaio"></textarea></label><div class="full"><button class="btn primary sm">Aggiungi alla cronistoria</button></div></form>
    <div class="log">${ev
      .map((e) => {
        const lbl = { cantiere: 'Visita in cantiere', riunione: 'Riunione', telefonata: 'Telefonata', note: 'Annotazione', file: 'File' }[e.k];
        return `<div class="le ${['note', 'cantiere', 'riunione', 'telefonata'].includes(e.k) ? 'note' : ''}"><small>${fmtDate(e.d)}${lbl ? ' · ' + lbl : ''}${e.id ? ` · <button class="btn sm ghost" style="height:auto;padding:0 4px" data-dellog="${esc(e.id)}">elimina</button>` : ''}</small>${esc(e.t).replace(/\n/g, '<br>')}</div>`;
      })
      .join('')}</div>`;
  tb.querySelector('[data-note]').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const t = f.t.value.trim();
    if (!t) return;
    const log = [...(store.get('projects', p.id).log || []), { id: U.uid(), d: f.d.value || today(), k: f.k.value, t }];
    store.patch('projects', p.id, { log });
  });
  tb.querySelectorAll('[data-dellog]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!(await ui.confirmDialog({ title: 'Eliminare questa annotazione?', text: "L'operazione non si può annullare.", ok: 'Elimina' }))) return;
      const log = (store.get('projects', p.id).log || []).filter((l) => l.id !== b.dataset.dellog);
      store.patch('projects', p.id, { log });
    })
  );
}

function duplicate(id) {
  const p = store.get('projects', id);
  const n = store.put('projects', { ...p, id: undefined, c: undefined, name: p.name + ' (copia)', status: 'da_avviare', progress: 0, log: [] });
  openProject(n.id, 'panoramica');
}
async function removeProject(id) {
  const p = store.get('projects', id);
  const tasks = store.list('tasks').filter((t) => t.project === id);
  const ok = await ui.confirmDialog({
    title: `Eliminare “${p.name}”?`,
    text: `Verranno eliminati il progetto e le sue ${tasks.length} attività. Movimenti e ore restano, ma senza progetto. Se vuoi solo toglierlo dalla vista, usa Archivia.`,
    ok: 'Elimina definitivamente',
  });
  if (!ok) return;
  ui.closeDrawer();
  store.removeMany([['projects', id], ...tasks.map((t) => ['tasks', t.id])]);
  ui.toast('Progetto eliminato');
}

export function copyMarkdown(id, ctx) {
  const p = store.get('projects', id);
  const s = ctx.stats[id];
  const tasks = store.list('tasks').filter((t) => t.project === id && t.status !== 'fatto');
  const md = [
    `# ${p.name}`,
    '',
    `**Area:** ${AREAS[p.area]?.name || '—'}  `,
    `**Cliente:** ${p.client || '—'}  `,
    `**Stato:** ${U.statusName(U.PROJECT_STATUS, p.status)} · ${Number(p.progress) || 0}%  `,
    `**Consegna:** ${p.due ? fmtDate(p.due) : '—'}  `,
    p.nextAction ? `**Prossima azione:** ${p.nextAction}  ` : '',
    '',
    '## Economia',
    '| Compenso | Incassato | Da incassare | Costi | Margine | Ore | €/h |',
    '|---|---|---|---|---|---|---|',
    `| ${fmtEur0(s.fee)} | ${fmtEur0(s.incassato)} | ${fmtEur0(s.daIncassare)} | ${fmtEur0(s.costi)} | ${fmtEur0(s.margine)} | ${U.fmtNum(s.hours)} | ${s.rateEff === null ? '—' : fmtEur0(s.rateEff)} |`,
    '',
    tasks.length ? '## Attività aperte' : '',
    ...tasks.map((t) => `- [ ] ${t.title}${t.due ? ` (entro ${fmtDate(t.due)})` : ''}`),
    p.desc ? `\n## Descrizione\n${p.desc}` : '',
    p.links?.length ? `\n## Collegamenti\n${p.links.map((l) => `- [${l.label}](${l.url})`).join('\n')}` : '',
  ]
    .filter((x) => x !== '')
    .join('\n');
  navigator.clipboard?.writeText(md).then(
    () => ui.toast('Scheda copiata: incollala in una pagina Notion'),
    () => ui.toast('Copia non riuscita su questo dispositivo')
  );
}
