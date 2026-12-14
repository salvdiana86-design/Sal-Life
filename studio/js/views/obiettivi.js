// Obiettivi e strategia: situazione attuale e desiderata, netto stimato, obiettivi, crescita e previsioni.
import * as store from '../store.js';
import * as U from '../util.js';
import * as ui from '../ui.js';
import * as calc from '../calc.js';
import * as F from '../forms.js';
import * as Ch from '../charts.js';

const { esc, AREAS, AREA_IDS, fmtEur0, today } = U;

function closedMonths(n) {
  const end = U.endOfMonth(U.addMonths(U.startOfMonth(today()), -1));
  return { from: U.addMonths(U.startOfMonth(today()), -n), to: end };
}

export function render(root, ctx) {
  const { st, ledger, stats, netto } = ctx;
  const s = st.settings;
  const p = calc.taxParams(st, netto);
  const share = calc.netShare(p);
  const r3 = closedMonths(3);
  const r12 = closedMonths(12);
  const target = Number(s.targetNet) || 0;
  const avg = (area, r, n) => {
    const x = calc.netIncome(ledger, r, area, p);
    return x ? x.netto / n : calc.totals(ledger, r, area).margine / n;
  };
  const rows = AREA_IDS.map((a) => {
    const goal = (target * (Number(s.split[a]) || 0)) / 100;
    const m3 = avg(a, r3, 3);
    const m12 = avg(a, r12, 12);
    return { a, goal, m3, m12, pct: goal ? (m3 / goal) * 100 : null };
  });
  const tot3 = avg('all', r3, 3);
  const tot12 = avg('all', r12, 12);
  // spese medie mensili e incassi necessari per arrivare all'obiettivo
  const sp12 = calc.totals(ledger, r12, 'all').spese / 12;
  const needed = share ? (target + sp12) / share : target + sp12;
  const fc = calc.forecastAll(ledger, st, 'all', 12);
  const next3 = U.sum(fc.rows.slice(0, 3), (r) => r.all);
  const incShare = calc.areaShares(byArea(ledger, ctx.range, 'incasso'));
  const tm = calc.timeStats(st, ctx.range, 'all');
  const goals = Object.values(st.goals);
  const pl = ctx.periodName.toLowerCase();

  root.innerHTML = `<div class="dash">
  <div class="grid g32">
    <div class="card"><h3>${ui.icon('flag')} Direzione professionale<span class="grow"></span><span class="saved small" data-saved></span></h3>
      <form data-strategy><textarea class="ctl" name="strategy" rows="3" aria-label="Direzione professionale">${esc(s.strategy || '')}</textarea></form>
      <div class="mstats" style="margin:12px 0 0">${AREA_IDS.map((a) => `<div class="mstat"><span><i class="dot ${a}"></i> ${esc(AREAS[a].name)} · ${U.fmtNum(s.split[a])}%</span><b>${fmtEur0((target * (Number(s.split[a]) || 0)) / 100)}</b><small>netti al mese</small></div>`).join('')}</div>
      <div style="display:flex;gap:8px;margin-top:10px;align-items:center;flex-wrap:wrap"><button class="btn sm" data-act="targets">Modifica obiettivi e percentuali</button><span class="small muted">Obiettivo totale ${fmtEur0(target)} netti al mese</span></div></div>
    <div class="card"><h3>Parametri fiscali<span class="grow"></span><button class="btn sm ghost" data-act="tax">Modifica</button></h3>
      ${
        p
          ? `<p class="small muted" style="margin:0 0 10px">${esc(p.label)} · regime forfettario: coefficiente ${U.fmtNum(p.coefficiente)}%, imposta sostitutiva ${U.fmtNum(p.aliquota)}%, Inarcassa soggettivo ${U.fmtNum(p.soggettivo)}%, integrativo ${U.fmtNum(p.integrativo)}%${p.bolloAlCliente ? ', bollo addebitato al cliente' : ''}.</p>
             <div class="mstats" style="margin:0"><div class="mstat"><span>Su 1.000 € incassati</span><b>${fmtEur0(1000 * share)}</b><small>ti restano prima delle spese</small></div><div class="mstat"><span>Incassi necessari</span><b>${fmtEur0(needed)}</b><small>al mese per ${fmtEur0(target)} netti</small></div><div class="mstat"><span>Spese medie</span><b>${fmtEur0(sp12)}</b><small>al mese, ultimi 12</small></div></div>`
          : `<p class="muted" style="margin:0 0 10px">Per stimare il reddito netto servono i tuoi parametri: coefficiente di redditività, imposta sostitutiva e contributi Inarcassa. Nessuna aliquota viene inventata.</p><p class="small faint" style="margin:0">Con Netto Pro collegato uso automaticamente i suoi parametri. Finché mancano, al posto del netto vedi il margine operativo.</p>`
      }</div>
  </div>

  <div class="card"><h3>Situazione attuale e desiderata<span class="grow"></span><small>${p ? 'netto stimato' : 'margine operativo'} medio al mese</small></h3>
    <div class="tbl-wrap" style="border:0"><table class="tbl"><thead><tr><th>Area</th><th class="n">Obiettivo</th><th class="n">Ultimi 3 mesi</th><th class="n">Ultimi 12 mesi</th><th style="width:30%">Raggiunto (3 mesi)</th></tr></thead><tbody>${rows
      .map(
        (r) => `<tr><td>${ui.areaTag(r.a)}</td><td class="n">${fmtEur0(r.goal)}</td><td class="n">${fmtEur0(r.m3)}</td><td class="n">${fmtEur0(r.m12)}</td><td><div style="display:flex;gap:8px;align-items:center"><div class="prog" style="flex:1"><i style="width:${U.clamp(r.pct || 0, 0, 100)}%;background:var(--${r.a})"></i></div><span class="small num ${r.pct !== null && r.pct >= 100 ? 'up' : 'muted'}">${r.pct === null ? '—' : Math.round(r.pct) + '%'}</span></div></td></tr>`
      )
      .join('')}</tbody><tfoot><tr><td>Totale</td><td class="n">${fmtEur0(target)}</td><td class="n">${fmtEur0(tot3)}</td><td class="n">${fmtEur0(tot12)}</td><td><span class="small muted">${target ? Math.round((tot3 / target) * 100) + '% dell’obiettivo' : ''}</span></td></tr></tfoot></table></div>
    <p class="small faint" style="margin:8px 0 0">Mesi chiusi: ${esc(U.fmtDate(r3.from))} – ${esc(U.fmtDate(r3.to))}. Le spese senza area sono divise tra le aree in proporzione agli incassi.${p ? '' : ' Imposta i parametri fiscali per vedere il netto.'}</p></div>

  <div class="grid g32">
    <div class="card"><h3>Entrate effettive e obiettivo<span class="grow"></span><small>${p ? 'netto stimato' : 'margine'} mese per mese</small></h3><div data-chart="net"></div>${Ch.legend([
      { name: p ? 'Netto stimato' : 'Margine operativo', color: Ch.C.s1 },
      { name: 'Obiettivo mensile', color: 'var(--ink3)', line: true },
    ])}</div>
    <div class="card"><h3>Previsione<span class="grow"></span><small>prossimi 12 mesi</small></h3>
      <div class="mstats"><div class="mstat"><span>Prossimi 3 mesi</span><b>${fmtEur0(next3)}</b><small>incassi attesi</small></div><div class="mstat"><span>12 mesi</span><b>${fmtEur0(U.sum(fc.rows, (r) => r.all))}</b><small>di cui pipeline ${fmtEur0(fc.pipelineTotal)}</small></div><div class="mstat"><span>Necessari</span><b>${fmtEur0(needed)}</b><small>al mese</small></div></div>
      <div data-chart="fc"></div>${Ch.legend([
        { name: 'Fatture da incassare', color: Ch.C.s1 },
        { name: 'Entrate previste', color: Ch.C.s2 },
        { name: 'Opportunità × probabilità', color: '#E4DED3' },
        { name: 'Incassi necessari', color: 'var(--ink3)', line: true },
      ])}${fc.undated ? `<p class="small muted" style="margin:8px 0 0">${fmtEur0(fc.undated)} di opportunità ponderate senza data di avvio: aggiungila per vederle nei mesi.</p>` : ''}</div>
  </div>

  <div class="grid g3">
    <div class="card"><h3>Incassi per area<span class="grow"></span><small>${esc(pl)}</small><button class="btn sm ghost" data-act="targets">Obiettivi</button></h3>${Ch.areaSplit(byArea(ledger, ctx.range, 'incasso'), fmtEur0, s.split)}</div>
    <div class="card"><h3>Tempo per area<span class="grow"></span><small>${esc(pl)}</small></h3>${Ch.areaSplit(tm.byArea, (m) => U.fmtNum(m / 60) + ' h', s.split)}</div>
    <div class="card"><h3>Redditività per area<span class="grow"></span><small>${esc(pl)}</small></h3>${Ch.hbars(
      AREA_IDS.map((a) => {
        const hv = calc.hourValue(st, stats, ctx.range, a);
        return { label: AREAS[a].short, area: a, value: Math.max(0, hv.rate || 0), valueLabel: hv.rate === null ? '—' : fmtEur0(hv.rate) + '/h', tip: `${AREAS[a].short}\n${hv.rate === null ? 'nessuna ora registrata' : fmtEur0(hv.rate) + ' per ora'}\n${U.fmtNum(hv.min / 60)} h nel periodo` };
      }),
      { empty: 'Registra ore per confrontare le aree.' }
    )}<p class="small faint" style="margin:8px 0 0">Valore medio di un'ora per area. Distribuzione incassi: ${AREA_IDS.map((a) => `${AREAS[a].short} ${Math.round(incShare[a])}%`).join(' · ')}.</p></div>
  </div>

  <div class="grid g2">
    <div class="card"><h3>Crescita delle aree<span class="grow"></span><small>incassi per trimestre</small></h3><div data-chart="growth"></div>${Ch.legend(AREA_IDS.map((a) => ({ name: AREAS[a].short, color: `var(--${a})` })))}</div>
    <div class="card"><h3>Evoluzione professionale<span class="grow"></span><small>anno per anno</small></h3>${evolution(st, ledger, stats, p)}</div>
  </div>

  <div class="card"><h3>I tuoi obiettivi<span class="grow"></span>${goals.length ? '' : `<button class="btn sm" data-act="suggest">Crea dal tuo piano</button>`}<button class="btn sm primary" data-act="newgoal">${ui.icon('plus')}Obiettivo</button></h3>
    ${goals.length ? goalsHtml(goals, st, ledger, p) : '<div class="empty small">Imposta obiettivi mensili, trimestrali o annuali: netto, incassi, ore fatturabili, incarichi acquisiti… Il gestionale ne misura l’avanzamento da solo.</div>'}</div>
  </div>`;

  // grafici
  const keys = calc.monthsBetween(U.addMonths(U.startOfMonth(today()), -11), U.endOfMonth(today()));
  const netVals = keys.map((k) => {
    const r = { from: k + '-01', to: U.endOfMonth(k + '-01') };
    const x = calc.netIncome(ledger, r, 'all', p);
    return x ? x.netto : calc.totals(ledger, r, 'all').margine;
  });
  Ch.columns(root.querySelector('[data-chart=net]'), { keys, series: [{ name: p ? 'Netto stimato' : 'Margine', color: Ch.C.s1, values: netVals }], line: { name: 'Obiettivo', color: 'var(--ink3)', dash: '4 3', values: keys.map(() => target) } });
  Ch.columns(root.querySelector('[data-chart=fc]'), {
    keys: fc.rows.map((r) => r.key),
    stacked: true,
    series: [
      { name: 'Fatture da incassare', color: Ch.C.s1, values: fc.rows.map((r) => r.crediti) },
      { name: 'Entrate previste', color: Ch.C.s2, values: fc.rows.map((r) => r.previste) },
      { name: 'Opportunità ponderate', color: '#E4DED3', values: fc.rows.map((r) => r.pipeline) },
    ],
    line: { name: 'Incassi necessari', color: 'var(--ink3)', dash: '4 3', values: fc.rows.map(() => Math.round(needed)) },
  });
  const quarters = [];
  let qs = U.addMonths(calc.periodRange('trimestre').from, -21);
  for (let i = 0; i < 8; i++) {
    quarters.push({ from: qs, to: U.endOfMonth(U.addMonths(qs, 2)), label: `T${Math.floor(Number(qs.slice(5, 7)) / 3) + 1} ${qs.slice(2, 4)}` });
    qs = U.addMonths(qs, 3);
  }
  Ch.columns(root.querySelector('[data-chart=growth]'), {
    keys: quarters.map((q) => q.from.slice(0, 7)),
    labels: quarters.map((q) => q.label),
    series: AREA_IDS.map((a) => ({ name: AREAS[a].short, color: `var(--${a})`, values: quarters.map((q) => calc.totals(ledger, q, a).incassi) })),
  });

  // azioni
  root.querySelectorAll('[data-act=targets]').forEach((b) => b.addEventListener('click', () => F.openTargets()));
  root.querySelector('[data-act=tax]').onclick = () => openTax(ctx);
  root.querySelector('[data-act=newgoal]').onclick = () => openGoal(null);
  root.querySelector('[data-act=suggest]')?.addEventListener('click', () => {
    store.put('goals', { title: 'Netto mensile totale', metric: 'netto', area: '', period: 'mese', target });
    for (const a of AREA_IDS) store.put('goals', { title: `Netto mensile ${AREAS[a].name}`, metric: 'netto', area: a, period: 'mese', target: Math.round((target * (Number(s.split[a]) || 0)) / 100) });
    store.put('goals', { title: 'Ore per nuove opportunità', metric: 'ore_dev', area: '', period: 'mese', target: 16 });
    ui.toast('Obiettivi creati: modificali come vuoi');
  });
  root.querySelectorAll('[data-goal]').forEach((b) => b.addEventListener('click', () => openGoal(b.dataset.goal)));
  ui.autosave(root.querySelector('[data-strategy]'), (v) => store.setSettings({ strategy: v.strategy }), root.querySelector('[data-saved]'));
}

function byArea(ledger, range, kind) {
  const v = { domotek: 0, needle: 0, dianica: 0, '': 0 };
  for (const e of ledger) if (e.kind === kind && calc.inRange(e.date, range)) v[e.area in v ? e.area : ''] += e.amount;
  return v;
}

function evolution(st, ledger, stats, p) {
  const y = Number(today().slice(0, 4));
  const years = [];
  for (let k = y - 3; k <= y; k++) years.push(k);
  const rows = years
    .map((k) => {
      const r = { from: `${k}-01-01`, to: `${k}-12-31` };
      const t = calc.totals(ledger, r, 'all');
      const n = calc.netIncome(ledger, r, 'all', p);
      const ts = calc.timeStats(st, r, 'all');
      const hv = calc.hourValue(st, stats, r, 'all');
      const dom = calc.totals(ledger, r, 'domotek').incassi;
      const started = Object.values(st.projects).filter((x) => calc.inRange(x.start, r)).length;
      return { k, inc: t.incassi, net: n ? n.netto : t.margine, h: ts.min / 60, rate: hv.rate, dom: t.incassi ? (dom / t.incassi) * 100 : null, started, empty: !t.incassi && !ts.min && !started };
    })
    .filter((r) => !r.empty || r.k === y);
  return `<div class="tbl-wrap" style="border:0"><table class="tbl"><thead><tr><th>Anno</th><th class="n">Incassi</th><th class="n">${p ? 'Netto stimato' : 'Margine'}</th><th class="n">Ore</th><th class="n">€/h</th><th class="n" data-tip="Quota degli incassi che arriva da DOMOTEK\nLa tua direzione è farla scendere">% Domotek</th><th class="n" data-tip="Progetti avviati nell'anno">Avviati</th></tr></thead><tbody>${rows
    .map((r) => `<tr><td>${r.k}${r.k === y ? '*' : ''}</td><td class="n">${fmtEur0(r.inc)}</td><td class="n">${fmtEur0(r.net)}</td><td class="n">${U.fmtNum(r.h)}</td><td class="n">${r.rate === null ? '—' : fmtEur0(r.rate)}</td><td class="n">${r.dom === null ? '—' : Math.round(r.dom) + '%'}</td><td class="n">${r.started}</td></tr>`)
    .join('')}</tbody></table></div><p class="small faint" style="margin:8px 0 0">* anno in corso. La colonna % Domotek misura quanto dipendi ancora da DOMOTEK: la tua direzione è farla scendere.</p>`;
}

function fmtGoal(v, metric) {
  const u = calc.GOAL_METRICS.find((m) => m.id === metric)?.unit;
  if (v === null || v === undefined) return '—';
  return u === '€' ? fmtEur0(v) : u === 'h' ? U.fmtNum(v) + ' h' : U.fmtNum(v);
}
export function goalsHtml(goals, st, ledger, p, compact) {
  const order = { mese: 0, trimestre: 1, anno: 2 };
  return `<div class="hbars">${goals
    .slice()
    .sort((a, b) => order[a.period] - order[b.period] || (a.title || '').localeCompare(b.title || ''))
    .map((g) => {
      const hist = calc.goalHistory(g, st, ledger, p, compact ? 1 : 6);
      const cur = hist[hist.length - 1];
      const pct = g.target ? ((cur.value || 0) / g.target) * 100 : 0;
      const per = U.statusName(calc.GOAL_PERIODS, g.period);
      // a che punto del periodo siamo, per capire se si è in linea
      const elapsed = Math.min(1, (U.daysBetween(cur.range.from, today()) + 1) / (U.daysBetween(cur.range.from, cur.range.to) + 1));
      const onTrack = pct >= elapsed * 100 - 5;
      const spark = compact
        ? ''
        : `<div style="display:flex;gap:2px;align-items:flex-end;height:22px" data-tip="${esc(`${g.title}\n` + hist.map((h) => `${U.fmtDateShort(h.range.from)}: ${fmtGoal(h.value, g.metric)}`).join('\n'))}">${hist
            .map((h) => `<i style="display:block;width:6px;border-radius:2px;height:${Math.max(2, Math.min(22, ((h.value || 0) / (g.target || 1)) * 22))}px;background:${(h.value || 0) >= g.target ? 'var(--ink)' : 'var(--line2)'}"></i>`)
            .join('')}</div>`;
      return `<div class="hbar" data-goal="${g.id}" style="cursor:pointer;grid-template-columns:minmax(120px,220px) minmax(0,1fr) auto ${compact ? '' : 'auto'}">
        <div class="lab">${g.area ? `<i class="dot ${g.area}"></i>` : ''}<span>${esc(g.title || 'Obiettivo')}<span class="faint small"> · ${esc(per.toLowerCase())}</span></span></div>
        <div class="track" data-tip="${esc(`${g.title}\n${fmtGoal(cur.value, g.metric)} su ${fmtGoal(g.target, g.metric)}\n${onTrack ? 'in linea con il periodo' : 'sotto il ritmo del periodo'}`)}"><i class="${g.area ? 'fill-' + g.area : ''}" style="width:${U.clamp(pct, 0, 100).toFixed(1)}%;${g.area ? '' : 'background:var(--ink2)'}"></i><span class="tgt" style="left:calc(${(elapsed * 100).toFixed(1)}% - 1px);background:var(--ink3)"></span></div>
        <div class="val">${fmtGoal(cur.value, g.metric)} / ${fmtGoal(g.target, g.metric)} <span class="${pct >= 100 ? 'up' : onTrack ? 'muted' : 'down'}">${Math.round(pct)}%</span></div>${spark}</div>`;
    })
    .join('')}</div><div class="legend"><span><i style="width:2px;height:12px;background:var(--ink3)"></i>dove dovresti essere oggi</span></div>`;
}

export function openGoal(id) {
  const g = id ? store.get('goals', id) : { metric: 'netto', period: 'mese', area: '' };
  ui.modal({
    title: id ? 'Obiettivo' : 'Nuovo obiettivo',
    body: `<div class="fgrid">${ui.fText('title', 'Nome', g.title, { full: true, req: true, af: !id, ph: 'Es. Netto mensile NEEDLE' })}
      ${ui.fSelect('metric', 'Cosa misurare', g.metric, calc.GOAL_METRICS.map((m) => [m.id, m.name]))}${ui.fSelect('period', 'Periodo', g.period, calc.GOAL_PERIODS.map((m) => [m.id, m.name]))}
      ${ui.fArea('area', 'Area', g.area, { noneLabel: 'Tutte le aree' })}${ui.fNum('target', 'Valore da raggiungere', g.target)}
      ${ui.fNum('current', 'Valore attuale (solo per “Altro”)', g.current)}${ui.fTextarea('note', 'Note', g.note, { rows: 2 })}</div>
      ${id ? `<div style="display:flex;justify-content:flex-end;margin-top:12px"><button type="button" class="btn sm danger" data-act="del">${ui.icon('trash')}Elimina</button></div>` : ''}`,
    onOk: (f) => {
      const v = ui.readForm(f);
      if (!v.title) throw new Error("Dai un nome all'obiettivo");
      if (!v.target) throw new Error('Indica il valore da raggiungere');
      store.put('goals', { ...g, ...v, id: g.id });
    },
    onOpen: (m, close) =>
      m.querySelector('[data-act=del]')?.addEventListener('click', async () => {
        if (await ui.confirmDialog({ title: 'Eliminare questo obiettivo?', text: "L'operazione non si può annullare.", ok: 'Elimina' })) {
          store.remove('goals', id);
          close();
        }
      }),
  });
}

function openTax(ctx) {
  const st = store.state();
  const cur = calc.taxParams(st, ctx.netto) || {};
  const src = st.settings.tax?.source || (ctx.netto?.items ? 'netto' : 'manuale');
  ui.modal({
    title: 'Parametri fiscali',
    body: `<p class="small muted" style="margin-top:0">Servono solo a stimare il reddito netto. La formula è la stessa di Netto Pro (regime forfettario), applicata a ogni incasso.</p>
      <div class="fgrid">${ui.fSelect('source', 'Da dove prenderli', src, [
        ['netto', 'Da Netto Pro (consigliato)'],
        ['manuale', 'Li inserisco io'],
      ])}<span></span>
      ${ui.fNum('coefficiente', 'Coefficiente di redditività %', cur.coefficiente)}${ui.fNum('aliquota', 'Imposta sostitutiva %', cur.aliquota)}
      ${ui.fNum('soggettivo', 'Contributo soggettivo Inarcassa %', cur.soggettivo)}${ui.fNum('integrativo', 'Contributo integrativo %', cur.integrativo)}
      ${ui.fCheck('bolloAlCliente', 'Il bollo da 2 € è addebitato al cliente (compreso negli incassi)', cur.bolloAlCliente ?? true, { full: true })}</div>
      <p class="small faint">Con “Da Netto Pro” i valori seguono quelli impostati in Netto; quelli scritti qui contano solo se scegli “Li inserisco io”.</p>`,
    onOk: (f) => {
      const v = ui.readForm(f);
      if (v.source === 'manuale') {
        for (const k of ['coefficiente', 'aliquota', 'soggettivo', 'integrativo']) if (v[k] === '' || v[k] === null) throw new Error('Compila tutti i parametri');
        store.setSettings({ tax: { source: 'manuale', coefficiente: v.coefficiente, aliquota: v.aliquota, soggettivo: v.soggettivo, integrativo: v.integrativo, bolloAlCliente: v.bolloAlCliente } });
      } else {
        if (!ctx.netto?.items) throw new Error('Netto Pro non è collegato: collegalo in Impostazioni o scegli “Li inserisco io”');
        store.setSettings({ tax: { source: 'netto', last: calc.taxParams({ settings: { tax: null } }, ctx.netto) } });
      }
      ui.toast('Parametri salvati');
    },
  });
}
