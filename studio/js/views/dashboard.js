// Dashboard: indicatori, scrivania di oggi, punti di attenzione e grafici.
import * as store from '../store.js';
import * as U from '../util.js';
import * as ui from '../ui.js';
import * as calc from '../calc.js';
import * as F from '../forms.js';
import * as Ch from '../charts.js';
import * as G from '../gcal.js';
import { openProject, bindTasks } from './progetti.js';
import { goalsHtml, openGoal } from './obiettivi.js';

const { esc, AREAS, fmtEur0, fmtMin, today } = U;

export function attention(ctx) {
  const { st, stats, ledger, netto } = ctx;
  const t = today();
  const out = [];
  const b = calc.taskBuckets(st);
  if (b.overdue.length) out.push({ lvl: 'late', txt: `${b.overdue.length} attività scadute`, sub: b.overdue.slice(0, 3).map((x) => x.title).join(' · '), go: '#attivita' });
  const lateP = Object.values(st.projects).filter((p) => stats[p.id]?.overdue);
  if (lateP.length) out.push({ lvl: 'late', txt: `${lateP.length} ${lateP.length === 1 ? 'progetto ha' : 'progetti hanno'} superato la consegna`, sub: lateP.map((p) => p.name).join(' · '), open: lateP[0].id });
  const overdueInv = ledger.filter((e) => e.kind === 'fattura' && !e.paid && (e.due || e.date) < t);
  if (overdueInv.length) out.push({ lvl: 'late', txt: `${overdueInv.length} fatture scadute da incassare`, sub: fmtEur0(U.sum(overdueInv, (e) => e.amount)) + ' · ' + overdueInv.slice(0, 2).map((e) => e.client || e.label).join(', '), go: '#economia' });
  const active = Object.values(st.projects).filter((p) => p.status === 'in_corso');
  const openByP = new Set(Object.values(st.tasks).filter((x) => x.status !== 'fatto').map((x) => x.project));
  const noNext = active.filter((p) => !openByP.has(p.id) && !p.nextAction);
  if (noNext.length) out.push({ lvl: 'warn', txt: `${noNext.length} progetti in corso senza prossima azione`, sub: noNext.map((p) => p.name).join(' · '), open: noNext[0].id, tab: 'attivita' });
  const sal = Object.values(st.projects).filter((p) => stats[p.id]?.salDaFatturare > 0 && p.status !== 'archiviato');
  if (sal.length) out.push({ lvl: 'warn', txt: `Lavoro maturato da fatturare: ${fmtEur0(U.sum(sal, (p) => stats[p.id].salDaFatturare))}`, sub: sal.map((p) => `${p.name} ${fmtEur0(stats[p.id].salDaFatturare)}`).slice(0, 3).join(' · '), open: sal[0].id, tab: 'economia' });
  const hrs = Object.values(st.projects).filter((p) => stats[p.id]?.hoursAlert && ['in_corso', 'in_attesa'].includes(p.status));
  if (hrs.length) out.push({ lvl: 'warn', txt: `${hrs.length} progetti consumano ore più dell'avanzamento`, sub: hrs.map((p) => `${p.name}: ore ${Math.round(stats[p.id].hoursUsedPct)}%, avanz. ${stats[p.id].progress}%`).join(' · '), open: hrs[0].id, tab: 'tempo' });
  const prevLate = ledger.filter((e) => e.kind === 'prevista' && e.date < t);
  if (prevLate.length) out.push({ lvl: 'warn', txt: `${prevLate.length} entrate previste già passate`, sub: 'Trasformale in fattura o sposta la data', go: '#economia' });
  if (netto?.items?.length) {
    const un = ledger.filter((e) => e.src === 'netto' && !e.area && !e.project && (e.kind === 'incasso' || e.kind === 'fattura' || e.kind === 'spesa'));
    if (un.length) out.push({ lvl: 'info', txt: `${un.length} movimenti di Netto Pro da abbinare`, sub: 'Indica progetto o area: il gestionale impara dai clienti', go: '#economia/netto' });
  }
  const fu = Object.values(st.contacts).filter((c) => c.nextFollow && c.nextFollow <= t);
  if (fu.length) out.push({ lvl: 'warn', txt: `${fu.length} follow-up da fare`, sub: fu.slice(0, 3).map((c) => c.name).join(' · '), go: '#clienti' });
  const os = calc.oppStats(st, 'all');
  const urgent = os.dueSoon.filter((o) => o.due <= U.addDays(t, 7));
  if (urgent.length) out.push({ lvl: 'late', txt: `${urgent.length} ${urgent.length === 1 ? 'scadenza' : 'scadenze'} di bandi o proposte entro 7 giorni`, sub: urgent.map((o) => `${o.name} (${U.relDay(o.due)})`).join(' · '), opp: urgent[0].id });
  if (os.overdue.length) out.push({ lvl: 'warn', txt: `${os.overdue.length} opportunità aperte con scadenza passata`, sub: 'Aggiorna la fase o la data', go: '#opportunita' });
  if (os.noAction.length) out.push({ lvl: 'info', txt: `${os.noAction.length} opportunità senza prossima azione`, sub: os.noAction.slice(0, 3).map((o) => o.name).join(' · '), opp: os.noAction[0].id });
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
  const { st, ledger, stats, range, area } = ctx;
  const t = today();
  const has = Object.keys(st.projects).length + Object.keys(st.tasks).length + Object.keys(st.moves).length + (ctx.netto?.items?.length || 0) > 0;
  if (!has) {
    root.innerHTML = `<div class="card" style="padding:28px;max-width:720px">
      <h2 style="margin:0 0 6px;font-size:22px;letter-spacing:-.02em">Benvenuto nel tuo gestionale</h2>
      <p class="muted" style="margin:0 0 18px">Tre aree, una sola visione: NEEDLE, DOMOTEK e DIANICA. Parti da qui:</p>
      <div class="grid g3">
        <button class="kpi" style="text-align:left" data-start="project" data-go><span>${ui.icon('folder')} Primo passo</span><b style="font-size:16px">Crea un progetto</b><small>Nome, area, compenso</small></button>
        <button class="kpi" style="text-align:left" data-start="netto" data-go><span>${ui.icon('wallet')} Contabilità</span><b style="font-size:16px">Collega Netto Pro</b><small>Fatture, incassi e spese P.IVA in sola lettura</small></button>
        <button class="kpi" style="text-align:left" data-start="demo" data-go><span>${ui.icon('dashboard')} Prova</span><b style="font-size:16px">Esplora con dati di esempio</b><small>Si tolgono con un tocco</small></button>
      </div></div>`;
    root.querySelector('[data-start=project]').onclick = () => ctx.newProject();
    root.querySelector('[data-start=netto]').onclick = () => (location.hash = '#impostazioni');
    root.querySelector('[data-start=demo]').onclick = () => ctx.loadDemo();
    return;
  }
  const mRange = calc.periodRange('mese');
  const yRange = calc.periodRange('anno');
  const tm = calc.totals(ledger, mRange, area);
  const ty = calc.totals(ledger, yRange, area);
  const tp = calc.totals(ledger, range, area);
  const pf = calc.portfolio(st, stats, area);
  const cr = calc.credits(ledger, area);
  const fc = calc.forecastAll(ledger, st, area, 6);
  const os = calc.oppStats(st, area);
  const goals = Object.values(st.goals);
  const tp_ = calc.taxParams(st, ctx.netto);
  const ts = calc.timeStats(st, range, area);
  const wk = calc.timeStats(st, { from: U.startOfWeek(t), to: U.addDays(U.startOfWeek(t), 6) }, area);
  const activeP = Object.values(st.projects).filter((p) => p.status === 'in_corso' && (area === 'all' || p.area === area));
  const b = calc.taskBuckets(st);
  const dueSoon = b.overdue.length + b.today.length + b.soon.length;
  const hv = calc.hourValue(st, stats, range, area);
  const rate = hv.rate;
  const pLabel = ctx.periodName.toLowerCase();
  const att = attention(ctx);

  root.innerHTML = `<div class="dash">
  <div class="kpis">
    <div class="kpi hero" data-go="#economia" data-tip="Margine operativo\nIncassi meno spese professionali, ${esc(pLabel)}.\nTasse e contributi esclusi."><span>Margine operativo · ${esc(pLabel)}</span><b>${fmtEur0(tp.margine)}</b><small>incassi ${fmtEur0(tp.incassi)} − spese ${fmtEur0(tp.spese)}</small></div>
    <div class="kpi" data-go="#economia"><span>Fatturato del mese</span><b>${fmtEur0(tm.fatturato)}</b><small>${esc(U.monthLabel(t.slice(0, 7), true))}</small></div>
    <div class="kpi" data-go="#economia"><span>Fatturato annuale</span><b>${fmtEur0(ty.fatturato)}</b><small>incassato ${fmtEur0(ty.incassi)}</small></div>
    <div class="kpi" data-go="#economia" data-tip="Incassi effettivi\nSoldi arrivati, ${esc(pLabel)}"><span>Incassi effettivi</span><b>${fmtEur0(tp.incassi)}</b><small>${esc(pLabel)}</small></div>
    <div class="kpi" data-go="#progetti" data-tip="Compensi ancora da incassare\nCompensi concordati sui progetti aperti meno quanto già incassato"><span>Da incassare</span><b>${fmtEur0(pf.total)}</b><small>${cr.total ? 'fatture aperte ' + fmtEur0(cr.total) : pf.n + ' progetti'}</small></div>
    <div class="kpi" data-go="#economia/scadenzario" data-tip="Entrate previste\nCrediti alla scadenza + entrate previste, prossimi 6 mesi"><span>Entrate previste</span><b>${fmtEur0(fc.total)}</b><small>prossimi 6 mesi</small></div>
    <div class="kpi" data-go="#economia"><span>Spese professionali</span><b>${fmtEur0(tp.spese)}</b><small>${esc(pLabel)}${tp.fiscale ? ' · tasse a parte ' + fmtEur0(tp.fiscale) : ''}</small></div>
    <div class="kpi" data-go="#opportunita" data-tip="Opportunità in corso\nValore ponderato = compenso possibile × probabilità"><span>Opportunità in corso</span><b>${os.active.length}</b><small>potenziale ${fmtEur0(os.potenziale)} · ponderato ${fmtEur0(os.ponderato)}</small></div>
    <div class="kpi" data-go="#progetti"><span>Progetti attivi</span><b>${activeP.length}</b><small>${Object.values(st.projects).filter((p) => p.status !== 'archiviato' && (area === 'all' || p.area === area)).length} aperti in totale</small></div>
    <div class="kpi" data-go="#attivita"><span>Scadenze imminenti</span><b class="${b.overdue.length ? 'down' : ''}">${dueSoon}</b><small>${b.overdue.length ? b.overdue.length + ' scadute · ' : ''}prossimi 7 giorni</small></div>
    <div class="kpi" data-go="#tempo"><span>Ore questa settimana</span><b>${U.fmtNum(wk.min / 60)} h</b><small>obiettivo ${st.settings.weeklyHours || 40} h · fatturabili ${U.fmtNum(wk.bill / 60)} h</small></div>
    <div class="kpi" data-go="#tempo" data-tip="Compenso orario effettivo\nQuanto vale in media un'ora di lavoro ${esc(pLabel)}: compenso orario di ogni progetto (a fine lavoro, stimato da ore e avanzamento) pesato sulle ore. Le ore senza progetto contano zero."><span>Compenso orario effettivo</span><b>${rate === null ? '—' : fmtEur0(rate) + '/h'}</b><small>${U.fmtNum(ts.min / 60)} h registrate${hv.free ? ' · ' + U.fmtNum(hv.free / 60) + ' h senza progetto' : ''}</small></div>
  </div>
  <div class="grid g2 first">
    <div class="card"><h3>Scrivania di oggi<span class="grow"></span><a href="#attivita" class="small muted">Tutte le attività</a></h3>
      <form class="qadd" data-qadd style="margin-bottom:8px"><input class="ctl" name="t" placeholder="Aggiungi al volo… (domani, 15:30, !alta, #progetto)" autocomplete="off" aria-label="Nuova attività"></form>
      ${desk(st)}</div>
    <div class="card"><h3>Punti di attenzione<span class="grow"></span><small>${att.length || 'tutto in ordine'}</small></h3>
      ${att.length ? `<div class="tasks">${att.map((a, i) => `<button class="task" data-att="${i}" style="text-align:left;border:0;background:none;width:100%;cursor:pointer;grid-template-columns:20px minmax(0,1fr) auto"><span class="dot" style="width:9px;height:9px;background:var(--${a.lvl === 'late' ? 'danger' : a.lvl === 'warn' ? 'warn' : 'ink3'})"></span><span class="tt"><span>${esc(a.txt)}</span><span class="meta"><span>${esc(a.sub || '')}</span></span></span>${ui.icon('right', 'faint')}</button>`).join('')}</div>` : '<div class="empty small"><b>Niente da segnalare</b>Scadenze, fatture e progetti sono sotto controllo.</div>'}
    </div>
  </div>
  <div class="grid g32">
    <div class="card"><h3>Andamento economico mensile<span class="grow"></span><small>ultimi 12 mesi</small></h3><div data-chart="monthly"></div>${Ch.legend([
      { name: 'Incassi', color: Ch.C.s1 },
      { name: 'Spese', color: Ch.C.s2 },
      { name: 'Margine (incassi − spese)', color: 'var(--ink3)', line: true },
    ])}</div>
    <div class="card"><h3>Previsione entrate<span class="grow"></span><small>${fmtEur0(fc.total)} certe · ${fmtEur0(fc.pipelineTotal)} da opportunità</small></h3><div data-chart="forecast"></div>${Ch.legend([
      { name: 'Fatture da incassare', color: Ch.C.s1 },
      { name: 'Entrate previste', color: Ch.C.s2 },
      { name: 'Opportunità × probabilità', color: '#E4DED3' },
    ])}${pf.total > fc.total ? `<p class="small muted" style="margin:8px 0 0">Altri ${fmtEur0(pf.total - fc.total)} di compensi concordati non hanno ancora una data: aggiungi entrate previste ai progetti.</p>` : ''}</div>
  </div>
  <div class="card"><h3>Avanzamento degli obiettivi<span class="grow"></span><a href="#obiettivi" class="small muted">Obiettivi e strategia</a></h3>${
    goals.length ? goalsHtml(goals, st, ledger, tp_, true) : `<div class="empty small">Nessun obiettivo ancora. <a href="#obiettivi">Crea gli obiettivi dal tuo piano</a> (3.000 € netti al mese divisi per area).</div>`
  }</div>
  <div class="grid g3">
    <div class="card"><h3>Fatturato per area<span class="grow"></span><small>${esc(pLabel)}</small><button class="btn sm ghost" data-targets data-tip="Modifica le percentuali obiettivo">Obiettivi</button></h3>${Ch.areaSplit(byArea(ledger, range, 'fattura'), fmtEur0, st.settings.split)}</div>
    <div class="card"><h3>Tempo per area<span class="grow"></span><small>${esc(pLabel)}</small><button class="btn sm ghost" data-targets data-tip="Modifica le percentuali obiettivo">Obiettivi</button></h3>${Ch.areaSplit(ts.byArea, (m) => U.fmtNum(m / 60) + ' h', st.settings.split)}</div>
    <div class="card"><h3>Redditività dei progetti<span class="grow"></span><small>€ per ora</small></h3>${profit(st, stats, area)}</div>
  </div></div>`;

  const keys = calc.monthsBetween(U.addMonths(U.startOfMonth(t), -11), U.endOfMonth(t));
  const mo = calc.monthly(ledger, area, keys);
  Ch.columns(root.querySelector('[data-chart=monthly]'), {
    keys,
    series: [
      { name: 'Incassi', color: Ch.C.s1, values: mo.map((r) => r.incassi) },
      { name: 'Spese', color: Ch.C.s2, values: mo.map((r) => r.spese) },
    ],
    line: { name: 'Margine', color: 'var(--ink3)', dash: '4 3', values: mo.map((r) => r.margine) },
  });
  Ch.columns(root.querySelector('[data-chart=forecast]'), {
    keys: fc.rows.map((r) => r.key),
    stacked: true,
    series: [
      { name: 'Fatture da incassare', color: Ch.C.s1, values: fc.rows.map((r) => r.crediti) },
      { name: 'Entrate previste', color: Ch.C.s2, values: fc.rows.map((r) => r.previste) },
      { name: 'Opportunità ponderate', color: '#E4DED3', values: fc.rows.map((r) => r.pipeline) },
    ],
  });
  root.querySelectorAll('[data-go]').forEach((el) => el.dataset.go && el.addEventListener('click', () => (location.hash = el.dataset.go)));
  root.querySelectorAll('[data-att]').forEach((el) =>
    el.addEventListener('click', () => {
      const a = att[Number(el.dataset.att)];
      if (a.open) openProject(a.open, a.tab || 'panoramica');
      else if (a.opp) ctx.openOpp(a.opp);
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
  root.querySelectorAll('[data-targets]').forEach((b) => b.addEventListener('click', () => F.openTargets()));
  root.querySelectorAll('[data-goal]').forEach((b) => b.addEventListener('click', () => openGoal(b.dataset.goal)));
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
      return `<div class="task"><button class="tick" data-tick="${x.id}" aria-label="Completa: ${esc(x.title)}"></button><div class="tt" data-task="${x.id}"><span>${x.prio === 'alta' ? '<i class="prio alta"></i> ' : ''}${esc(x.title)}</span><span class="meta">${p ? `<span class="atag"><i class="dot ${p.area}"></i>${esc(p.name)}</span>` : ''}${late ? `<span class="late-t">scaduta ${esc(U.relDay(x.due))}</span>` : x.time ? `<span>${esc(x.time)}</span>` : ''}${tt[x.id] ? `<span>${fmtMin(tt[x.id])}</span>` : ''}</span></div><div class="side-m"><button class="btn sm icon ghost" data-play="${x.id}" aria-label="Avvia timer">${ui.icon('play')}</button></div></div>`;
    })
    .join('')}</div>${list.length > 9 ? `<div class="small faint" style="margin:6px">e altre ${list.length - 9}</div>` : ''}`;
}

function byArea(ledger, range, kind) {
  const v = { domotek: 0, needle: 0, dianica: 0, '': 0 };
  for (const e of ledger) if (e.kind === kind && calc.inRange(e.date, range)) v[e.area in v ? e.area : ''] += e.amount;
  return v;
}

function profit(st, stats, area) {
  const rows = Object.values(st.projects)
    .filter((p) => stats[p.id].rateEff !== null && stats[p.id].hours >= 1 && (area === 'all' || p.area === area))
    .sort((a, b) => stats[b.id].rateEff - stats[a.id].rateEff)
    .slice(0, 7)
    .map((p) => ({
      label: p.name,
      area: p.area,
      value: Math.max(0, stats[p.id].rateEff),
      valueLabel: fmtEur0(stats[p.id].rateEff) + '/h',
      open: p.id,
      tip: `${p.name}\n${fmtEur0(stats[p.id].rateEff)}/h effettivi${stats[p.id].ratePlan ? ` · previsti ${fmtEur0(stats[p.id].ratePlan)}/h` : ''}\nmargine ${fmtEur0(stats[p.id].margine)} su ${U.fmtNum(stats[p.id].hours)} h`,
    }));
  return Ch.hbars(rows, { empty: 'Registra ore sui progetti per vedere quanto rende ogni ora.' });
}
void AREAS;
void store;
