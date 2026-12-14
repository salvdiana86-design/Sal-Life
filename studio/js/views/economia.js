// Controllo economico: movimenti, scadenzario, analisi per commessa, area e cliente, collegamento Netto Pro.
import * as store from '../store.js';
import * as U from '../util.js';
import * as ui from '../ui.js';
import * as calc from '../calc.js';
import * as F from '../forms.js';
import * as S from '../sync.js';
import { openProject } from './progetti.js';

const { esc, AREAS, fmtEur, fmtEur0, fmtDate, fmtDateShort, today } = U;
const V = { tab: 'movimenti', kind: '', q: '', sort: { key: 'date', dir: 'desc' }, psort: { key: 'fee', dir: 'desc' }, nettoFilter: 'da_abbinare' };
const KN = U.KIND_NAMES;

export function render(root, ctx, sub) {
  if (sub) V.tab = sub;
  const { st, ledger, stats, range, area } = ctx;
  const tp = calc.totals(ledger, range, area);
  const fc = calc.forecastAll(ledger, st, area, 6);
  const contr = U.sum(Object.values(st.projects).filter((p) => p.status !== 'archiviato' && (area === 'all' || p.area === area)), (p) => p.fee);
  const pl = ctx.periodName.toLowerCase();
  const al = moneyAlerts(ctx);
  root.innerHTML = `
    <p class="note" style="margin:0 0 12px">Tutti i valori sono <b>i tuoi compensi</b>, non il fatturato di DOMOTEK o NEEDLE: i budget complessivi dei progetti restano a parte, solo come informazione.</p>
    <div class="kpis" style="margin-bottom:14px">
      <div class="kpi" data-tip="Compensi contrattualizzati\nSomma dei compensi concordati sui progetti non archiviati"><span>Compensi concordati</span><b>${fmtEur0(contr)}</b><small>progetti aperti</small></div>
      <div class="kpi"><span>Incassi</span><b>${fmtEur0(tp.incassi)}</b><small>${esc(pl)}</small></div>
      <div class="kpi" data-tip="Entrate previste\nEntrate attese con una data, più le opportunità pesate per la probabilità"><span>Entrate previste</span><b>${fmtEur0(fc.total)}</b><small>6 mesi${fc.pipelineTotal ? ' · + ' + fmtEur0(fc.pipelineTotal) + ' da opportunità' : ''}</small></div>
      <div class="kpi" data-tip="Spese varie\nTutte le spese tranne tasse e Inarcassa, raccolte in automatico"><span>Spese varie</span><b>${fmtEur0(tp.spese)}</b><small>${esc(pl)}</small></div>
      <div class="kpi" data-tip="Spese generali\nTasse e Inarcassa"><span>Spese generali</span><b>${fmtEur0(tp.fiscale)}</b><small>tasse e Inarcassa · ${esc(pl)}</small></div>
      <div class="kpi" data-tip="Margine operativo\nIncassi − spese varie"><span>Margine operativo</span><b>${fmtEur0(tp.margine)}</b><small>incassi − spese varie</small></div>
      <div class="kpi hero" style="grid-column:span 1" data-tip="Netto di cassa\nIncassi − spese varie − spese generali"><span>Netto di cassa</span><b>${fmtEur0(tp.nettoCassa)}</b><small>dopo tasse e Inarcassa · ${esc(pl)}</small></div>
    </div>
    ${alertsHtml(al)}
    <div class="toolbar"><div class="seg" role="tablist">${[
      ['movimenti', 'Movimenti'],
      ['scadenzario', 'Scadenzario'],
      ['commesse', 'Per commessa'],
      ['aree', 'Per area e cliente'],
      ['netto', 'Incassi da Netto Pro'],
    ]
      .map(([k, l]) => `<button data-tab="${k}" class="${V.tab === k ? 'on' : ''}" role="tab" aria-selected="${V.tab === k}">${l}</button>`)
      .join('')}</div><span class="grow"></span>
      ${['incasso', 'spesa', 'prevista'].map((t) => `<button class="btn sm ${t === 'incasso' ? 'primary' : ''}" data-new="${t}">${ui.icon('plus')}${{ incasso: 'Incasso', spesa: 'Spesa', prevista: 'Prevista' }[t]}</button>`).join('')}</div>
    <div data-body></div>`;
  root.querySelectorAll('[data-malert]').forEach((el) =>
    el.addEventListener('click', () => {
      const a = al[Number(el.dataset.malert)];
      if (a.open) openProject(a.open, 'economia');
      else location.hash = a.go;
    })
  );
  const body = root.querySelector('[data-body]');
  if (V.tab === 'scadenzario') body.innerHTML = scadenzario(ledger, area);
  else if (V.tab === 'commesse') body.innerHTML = commesse(st, stats, area);
  else if (V.tab === 'aree') body.innerHTML = aree(st, ledger, range, pl);
  else if (V.tab === 'netto') body.innerHTML = netto(ctx);
  else body.innerHTML = movimenti(ledger, range, area, st);
  bind(root, ctx);
}

function rowsFor(list, st) {
  return list
    .map((e) => {
      const p = st.projects[e.project];
      const neg = e.kind === 'spesa' || e.kind === 'fiscale';
      const sub = [KN[e.kind], e.kind === 'fattura' ? (e.paid ? 'incassata ' + fmtDateShort(e.paid) : 'da incassare') : '', e.src === 'netto' && e.sub ? e.sub : '', e.rec ? 'ricorrente' : ''].filter(Boolean).join(' · ');
      const late = e.kind === 'fattura' && !e.paid && (e.due || e.date) < today();
      return `<tr data-mv="${esc(e.ref)}" data-src="${e.src}" data-open>
      <td>${fmtDateShort(e.date)}</td>
      <td><div class="t-main">${esc(e.label || e.client || KN[e.kind])}${e.number ? ` <span class="faint">n. ${esc(e.number)}</span>` : ''}</div><div class="t-sub ${late ? 'late-t' : ''}">${esc(sub)}</div></td>
      <td class="mhide">${p ? `<span class="atag"><i class="dot ${p.area}"></i>${esc(p.name)}</span>` : e.area ? ui.areaTag(e.area) : e.kind === 'incasso' ? '<span class="pill warn">da assegnare</span>' : '<span class="faint">automatico</span>'}</td>
      <td class="mhide">${e.src === 'netto' ? '<span class="pill netto">NETTO</span>' : ''}</td>
      <td class="n ${neg ? 'muted' : ''}">${neg ? '−' : ''}${fmtEur(e.amount)}</td></tr>`;
    })
    .join('');
}

function movimenti(ledger, range, area, st) {
  let list = ledger.filter((e) => !e.derived && calc.inRange(e.date, range) && (area === 'all' || e.area === area) && !(e.future && e.kind !== 'prevista'));
  if (V.kind) list = list.filter((e) => e.kind === V.kind);
  if (V.q) {
    const q = U.norm(V.q);
    list = list.filter((e) => U.norm(`${e.label} ${e.client} ${e.number} ${e.cat} ${st.projects[e.project]?.name || ''}`).includes(q));
  }
  const g = { date: (e) => e.date, label: (e) => (e.label || '').toLowerCase(), amount: (e) => e.amount, project: (e) => st.projects[e.project]?.name || '' };
  list = ui.sortBy(list, V.sort.key, V.sort.dir, g);
  const tot = (k) => U.sum(list.filter((e) => e.kind === k), (e) => e.amount);
  return `<div class="toolbar" style="margin-top:0"><div class="chips">${[
    ['', 'Tutti'],
    ['incasso', 'Incassi'],
    ['spesa', 'Spese varie'],
    ['fiscale', 'Spese generali'],
    ['prevista', 'Previste'],
  ]
    .map(([k, l]) => `<button class="chip ${V.kind === k ? 'on' : ''}" data-kind="${k}">${l}</button>`)
    .join('')}</div><div class="search" style="width:220px">${ui.icon('search')}<input class="ctl" placeholder="Cerca" value="${esc(V.q)}" data-q></div></div>
  ${
    list.length
      ? `<div class="tbl-wrap"><table class="tbl stack-t"><thead><tr>${ui.th('Data', 'date', V.sort)}${ui.th('Descrizione', 'label', V.sort)}${ui.th('Commessa / area', 'project', V.sort, 'mhide')}<th class="mhide"></th>${ui.th('Importo', 'amount', V.sort, 'n')}</tr></thead>
    <tbody>${rowsFor(list, st)}</tbody><tfoot><tr><td colspan="5" class="small" style="font-weight:500">Incassi ${fmtEur0(tot('incasso'))} · Spese varie ${fmtEur0(tot('spesa'))} · Spese generali ${fmtEur0(tot('fiscale'))}${tot('prevista') ? ' · Previste ' + fmtEur0(tot('prevista')) : ''}</td></tr></tfoot></table></div>`
      : '<div class="card empty">Nessun movimento nel periodo. Cambia periodo in alto oppure aggiungine uno.</div>'
  }`;
}

function scadenzario(ledger, area) {
  const t = today();
  const ok = (e) => area === 'all' || e.area === area;
  const attivo = ledger.filter((e) => ok(e) && ((e.kind === 'fattura' && !e.paid) || e.kind === 'prevista')).map((e) => ({ ...e, when: e.kind === 'fattura' ? e.due || e.date : e.date }));
  const passivo = ledger.filter((e) => ok(e) && (e.kind === 'spesa' || e.kind === 'fiscale') && e.date >= t && e.date <= U.addDays(t, 120)).map((e) => ({ ...e, when: e.date }));
  const block = (title, list, sign) => {
    if (!list.length) return `<div class="card"><h3>${title}</h3><div class="empty small">Niente in programma.</div></div>`;
    list.sort((a, b) => a.when.localeCompare(b.when));
    const groups = U.groupBy(list, (e) => (e.when < t ? 'scaduto' : e.when.slice(0, 7)));
    return `<div class="card"><h3>${title}<span class="grow"></span><small>${fmtEur0(U.sum(list, (e) => e.amount))}</small></h3>${[...groups]
      .map(
        ([k, l]) => `<div class="group-h">${k === 'scaduto' ? '<span class="late-t">Scaduto</span>' : esc(U.monthLabel(k, true))}<span class="faint">${fmtEur0(U.sum(l, (e) => e.amount))}</span></div>
        <div class="tasks">${l
          .map(
            (e) => `<button class="task" data-mv="${esc(e.ref)}" data-src="${e.src}" style="border:0;background:none;width:100%;text-align:left;cursor:pointer;grid-template-columns:64px minmax(0,1fr) auto"><span class="small ${e.when < t ? 'late-t' : 'muted'}">${fmtDateShort(e.when)}</span><span class="tt"><span>${esc(e.label || e.client || KN[e.kind])}</span><span class="meta"><span>${KN[e.kind]}${e.src === 'netto' ? ' · Netto' : ''}</span>${e.area ? ui.areaTag(e.area) : ''}</span></span><span class="num">${sign}${fmtEur0(e.amount)}</span></button>`
          )
          .join('')}</div>`
      )
      .join('')}</div>`;
  };
  return `<div class="grid g2">${block('Entrate attese', attivo, '')}${block('Uscite programmate (4 mesi)', passivo, '−')}</div>
    <p class="small faint">Entrate: le entrate previste con la loro data. Uscite: spese future e ricorrenti inserite qui.</p>`;
}

function commesse(st, stats, area) {
  const ps = Object.values(st.projects).filter((p) => p.status !== 'archiviato' && (area === 'all' || p.area === area));
  if (!ps.length) return '<div class="card empty">Nessun progetto.</div>';
  const g = {
    name: (p) => p.name.toLowerCase(),
    fee: (p) => stats[p.id].fee,
    fatturato: (p) => stats[p.id].fatturato,
    incassato: (p) => stats[p.id].incassato,
    daIncassare: (p) => stats[p.id].daIncassare,
    costi: (p) => stats[p.id].costi,
    margine: (p) => stats[p.id].margine,
    pct: (p) => stats[p.id].marginePct,
    rate: (p) => stats[p.id].rateEff ?? -1,
    sal: (p) => stats[p.id].salDaFatturare,
  };
  const rows = ui.sortBy(ps, V.psort.key, V.psort.dir, g);
  const tot = (k) => U.sum(ps, (p) => stats[p.id][k]);
  return `<div class="tbl-wrap"><table class="tbl stack-t"><thead><tr>${ui.th('Commessa', 'name', V.psort)}${ui.th('Compenso', 'fee', V.psort, 'n')}${ui.th('Incassato', 'incassato', V.psort, 'n')}${ui.th('Da incassare', 'daIncassare', V.psort, 'n mhide')}${ui.th('Maturato da incassare', 'sal', V.psort, 'n mhide')}${ui.th('Costi', 'costi', V.psort, 'n mhide')}${ui.th('Margine', 'margine', V.psort, 'n')}${ui.th('Marg. %', 'pct', V.psort, 'n mhide')}${ui.th('€/h', 'rate', V.psort, 'n mhide')}</tr></thead><tbody>${rows
    .map((p) => {
      const s = stats[p.id];
      return `<tr data-proj="${p.id}" data-open><td><div class="t-main"><i class="dot ${p.area}"></i> ${esc(p.name)}</div><div class="t-sub">${esc(p.client || '')}${p.budget ? ' · budget progetto ' + fmtEur0(p.budget) : ''}</div></td><td class="n">${fmtEur0(s.fee)}</td><td class="n">${fmtEur0(s.incassato)}</td><td class="n mhide">${fmtEur0(s.daIncassare)}</td><td class="n mhide ${s.salDaFatturare > 0 ? 'soon-t' : ''}">${s.salDaFatturare ? fmtEur0(s.salDaFatturare) : '—'}</td><td class="n mhide">${fmtEur0(s.costi)}${s.costDelta > 0 ? ' <span class="late-t">▲</span>' : ''}</td><td class="n">${fmtEur0(s.margine)}</td><td class="n mhide">${s.fee ? Math.round(s.marginePct) + '%' : '—'}</td><td class="n mhide">${s.rateEff === null ? '—' : fmtEur0(s.rateEff)}</td></tr>`;
    })
    .join('')}</tbody><tfoot><tr><td>Totale</td><td class="n">${fmtEur0(tot('fee'))}</td><td class="n">${fmtEur0(tot('incassato'))}</td><td class="n mhide">${fmtEur0(tot('daIncassare'))}</td><td class="n mhide">${fmtEur0(tot('salDaFatturare'))}</td><td class="n mhide">${fmtEur0(tot('costi'))}</td><td class="n">${fmtEur0(tot('margine'))}</td><td class="mhide"></td><td class="mhide"></td></tr></tfoot></table></div>
  <p class="small faint">Margine = compenso concordato − costi diretti della commessa. “Maturato da incassare” = compenso × avanzamento − incassato.</p>`;
}

function aree(st, ledger, range, pl) {
  const ts = calc.timeStats(st, range, 'all');
  const rows = U.AREA_IDS.map((a) => {
    const t = calc.totals(ledger, range, a);
    const h = ts.byArea[a] / 60;
    return { a, ...t, h, rate: h ? t.margine / h : null };
  });
  const und = ledger.filter((e) => !e.area && calc.inRange(e.date, range) && e.kind === 'incasso');
  const clients = new Map();
  for (const e of ledger) {
    if (!calc.inRange(e.date, range) || e.kind !== 'incasso') continue;
    const k = (e.client || st.projects[e.project]?.client || '').trim() || '(senza cliente)';
    const c = clients.get(k) || { fatt: 0, inc: 0 };
    if (e.kind === 'fattura') c.fatt += e.amount;
    else c.inc += e.amount;
    clients.set(k, c);
  }
  const cl = [...clients].sort((a, b) => b[1].fatt + b[1].inc - (a[1].fatt + a[1].inc));
  return `<div class="grid g2"><div class="card"><h3>Per area<span class="grow"></span><small>${esc(pl)}</small></h3>
    <div class="tbl-wrap" style="border:0"><table class="tbl"><thead><tr><th>Area</th><th class="n">Incassi</th><th class="n">Spese varie</th><th class="n">Margine</th><th class="n">Ore</th><th class="n">€/h</th></tr></thead><tbody>${rows
      .map((r) => `<tr><td>${ui.areaTag(r.a)}</td><td class="n">${fmtEur0(r.incassi)}</td><td class="n">${fmtEur0(r.spese)}</td><td class="n"><b>${fmtEur0(r.margine)}</b></td><td class="n">${U.fmtNum(r.h)}</td><td class="n">${r.rate === null ? '—' : fmtEur0(r.rate)}</td></tr>`)
      .join('')}</tbody></table></div>
    ${und.length ? `<p class="small muted">${und.length} incassi del periodo senza commessa né area (${fmtEur0(U.sum(und, (e) => e.amount))}): assegnali per vederli qui.</p>` : ''}<p class="small faint">Le spese varie senza area restano nel totale, non divise per area.</p></div>
    <div class="card"><h3>Per cliente<span class="grow"></span><small>${esc(pl)}</small></h3>${
      cl.length
        ? `<div class="tbl-wrap" style="border:0"><table class="tbl"><thead><tr><th>Cliente</th><th class="n">Incassato</th></tr></thead><tbody>${cl
            .slice(0, 15)
            .map(([k, c]) => `<tr><td>${esc(k)}</td><td class="n">${fmtEur0(c.inc)}</td></tr>`)
            .join('')}</tbody></table></div>`
        : '<div class="empty small">Nessun incasso nel periodo.</div>'
    }</div></div>`;
}

function netto(ctx) {
  const n = ctx.netto;
  const s = S.getStatus();
  if (!n?.items)
    return `<div class="card" style="max-width:760px"><h3>${ui.icon('link')} Collega Netto Pro</h3>
      <p>Il gestionale legge da Netto Pro le entrate e le uscite della partita IVA, <b>in sola lettura</b>: in Netto non cambia nulla.</p>
      <ul class="muted" style="padding-left:18px;line-height:1.7"><li><b>Entrate</b> → diventano <b>incassi</b>, che assegni alla commessa giusta.</li><li><b>Tasse e Inarcassa</b> → vanno da sole in <b>Spese generali</b>.</li><li><b>Tutte le altre uscite</b> → vanno da sole in <b>Spese varie</b>.</li></ul>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn primary" href="#impostazioni">Entra con l'account di Netto</a><label class="btn">${ui.icon('upload')}Oppure carica il backup di Netto<input type="file" accept=".json,application/json" data-nfile hidden></label></div></div>`;
  const items = ctx.ledger.filter((e) => e.src === 'netto');
  const inc = items.filter((e) => e.kind === 'incasso');
  const todo = inc.filter((e) => !e.area && !e.project);
  const ignored = n.items.length - items.length;
  let list = V.nettoFilter === 'da_abbinare' ? todo : V.nettoFilter === 'incassi' ? inc : items;
  list = list.slice().sort((a, b) => b.date.localeCompare(a.date));
  const sum = (k) => U.sum(items.filter((e) => e.kind === k), (e) => e.amount);
  return `<div class="card" style="margin-bottom:12px;display:flex;gap:14px;align-items:center;flex-wrap:wrap">
      <div style="flex:1;min-width:220px"><b>Netto Pro</b> · ${n.source === 'file' ? 'da file di backup' : 'collegato in sola lettura'}<div class="small muted">Ultima lettura ${n.fetchedAt ? fmtDate(n.fetchedAt.slice(0, 10)) + ' ' + n.fetchedAt.slice(11, 16) : '—'} · ${inc.length} incassi · spese varie ${fmtEur0(sum('spesa'))} · spese generali ${fmtEur0(sum('fiscale'))}${ignored ? ` · ${ignored} esclusi` : ''}</div></div>
      ${n.source === 'file' ? `<label class="btn sm">${ui.icon('upload')}Carica backup più recente<input type="file" accept=".json,application/json" data-nfile hidden></label>` : `<button class="btn sm" data-nrefresh ${s.email ? '' : 'disabled'}>${ui.icon('refresh')}Aggiorna ora</button>`}
    </div>
    <div class="toolbar" style="margin-top:0"><div class="seg">${[
      ['da_abbinare', `Incassi da assegnare (${todo.length})`],
      ['incassi', `Tutti gli incassi (${inc.length})`],
      ['tutti', 'Tutto'],
    ]
      .map(([k, l]) => `<button data-nf="${k}" class="${V.nettoFilter === k ? 'on' : ''}">${l}</button>`)
      .join('')}</div></div>
    ${list.length ? `<div class="tbl-wrap"><table class="tbl stack-t"><tbody>${rowsFor(list, ctx.st)}</tbody></table></div>` : `<div class="card empty">${V.nettoFilter === 'da_abbinare' ? 'Tutti gli incassi hanno la loro commessa.' : 'Nessun movimento P.IVA in Netto Pro.'}</div>`}
    <p class="small faint">Assegna ogni incasso alla commessa: per i clienti ricorrenti puoi creare una regola e il gestionale lo farà da solo. Le spese non vanno assegnate. Giroconti e rimborsi sono esclusi.</p>`;
}

function bind(root, ctx) {
  root.querySelectorAll('[data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      V.tab = b.dataset.tab;
      history.replaceState(null, '', '#economia' + (V.tab === 'movimenti' ? '' : '/' + V.tab));
      ctx.rerender();
    })
  );
  root.querySelectorAll('[data-new]').forEach((b) => b.addEventListener('click', () => F.openMove(null, b.dataset.new)));
  root.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => ((V.kind = b.dataset.kind), ctx.rerender())));
  root.querySelectorAll('[data-nf]').forEach((b) => b.addEventListener('click', () => ((V.nettoFilter = b.dataset.nf), ctx.rerender())));
  root.querySelectorAll('th[data-sort]').forEach((th) =>
    th.addEventListener('click', () => {
      ui.toggleSort(V.tab === 'commesse' ? V.psort : V.sort, th.dataset.sort);
      ctx.rerender();
    })
  );
  root.querySelectorAll('[data-mv]').forEach((r) => r.addEventListener('click', () => (r.dataset.src === 'netto' ? F.openNettoItem(r.dataset.mv) : F.openMove(r.dataset.mv.split(':')[0]))));
  root.querySelectorAll('[data-proj]').forEach((r) => r.addEventListener('click', () => openProject(r.dataset.proj, 'economia')));
  const q = root.querySelector('[data-q]');
  q?.addEventListener(
    'input',
    U.debounce(() => {
      V.q = q.value;
      ctx.rerender();
      const n = root.querySelector('[data-q]');
      n.focus();
      n.setSelectionRange(n.value.length, n.value.length);
    }, 200)
  );
  root.querySelector('[data-nrefresh]')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try {
      await S.refreshNetto();
      ui.toast('Dati di Netto Pro aggiornati');
    } catch (err) {
      ui.toast(err.message);
    }
  });
  root.querySelectorAll('[data-nfile]').forEach((inp) =>
    inp.addEventListener('change', async () => {
      const f = inp.files[0];
      if (!f) return;
      try {
        const n = S.importNettoFile(await f.text());
        ui.toast(`Letti ${n.items.length} movimenti P.IVA dal backup di Netto`);
      } catch (err) {
        ui.toast(err.message);
      }
    })
  );
  void AREAS;
  void store;
}

// Punti di attenzione economici (stanno qui e non nella dashboard, che è solo operativa)
function moneyAlerts(ctx) {
  const { st, stats, ledger, netto } = ctx;
  const area = ctx.area || 'all';
  const inA = (x) => area === 'all' || x.area === area;
  const t = U.today();
  const out = [];
  const overdueInv = ledger.filter((e) => e.kind === 'fattura' && !e.paid && (e.due || e.date) < t && inA(e));
  if (overdueInv.length) out.push({ lvl: 'late', txt: `${overdueInv.length} fatture scadute da incassare`, sub: fmtEur0(U.sum(overdueInv, (e) => e.amount)) + ' · ' + overdueInv.slice(0, 2).map((e) => e.client || e.label).join(', '), go: '#economia/scadenzario' });
  const sal = Object.values(st.projects).filter((p) => inA(p) && stats[p.id]?.salDaFatturare > 0 && p.status !== 'archiviato');
  if (sal.length) out.push({ lvl: 'warn', txt: `Lavoro maturato non ancora incassato: ${fmtEur0(U.sum(sal, (p) => stats[p.id].salDaFatturare))}`, sub: sal.map((p) => `${p.name} ${fmtEur0(stats[p.id].salDaFatturare)}`).slice(0, 3).join(' · '), open: sal[0].id });
  const prevLate = ledger.filter((e) => e.kind === 'prevista' && e.date < t && inA(e));
  if (prevLate.length) out.push({ lvl: 'warn', txt: `${prevLate.length} entrate previste con la data già passata`, sub: 'Segnale come incassate o sposta la data', go: '#economia/scadenzario' });
  if (netto?.items?.length) {
    const un = ledger.filter((e) => e.src === 'netto' && !e.area && !e.project && e.kind === 'incasso');
    if (un.length) out.push({ lvl: 'info', txt: `${un.length} incassi di Netto Pro da assegnare a una commessa`, sub: 'Il gestionale impara dai clienti ricorrenti', go: '#economia/netto' });
  }
  return out;
}
function alertsHtml(al) {
  if (!al.length) return '';
  return `<div class="card" style="margin-bottom:14px;padding:10px 12px"><div class="tasks">${al
    .map((a, i) => `<button class="task" data-malert="${i}" style="text-align:left;border:0;background:none;width:100%;cursor:pointer;grid-template-columns:20px minmax(0,1fr) auto"><span class="dot" style="width:9px;height:9px;background:var(--${a.lvl === 'late' ? 'danger' : a.lvl === 'warn' ? 'warn' : 'ink3'})"></span><span class="tt"><span>${esc(a.txt)}</span><span class="meta"><span>${esc(a.sub || '')}</span></span></span>${ui.icon('right', 'faint')}</button>`)
    .join('')}</div></div>`;
}
