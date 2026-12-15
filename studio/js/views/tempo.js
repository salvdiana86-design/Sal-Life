// Gestione del tempo: timer, registrazione manuale, distribuzione e valore delle ore.
import * as store from '../store.js';
import * as U from '../util.js';
import * as ui from '../ui.js';
import * as calc from '../calc.js';
import * as F from '../forms.js';
import * as Ch from '../charts.js';

const { esc, AREAS, fmtEur0, fmtMin, today } = U;
const V = { ref: null };

export function render(root, ctx) {
  const { st, stats, ledger, range, area } = ctx;
  const t = today();
  const tm = st.settings.timer;
  const ref = V.ref || t;
  const wdays = calc.weekDays(ref);
  const dStats = calc.timeStats(st, { from: t, to: t }, area);
  const wStats = calc.timeStats(st, { from: wdays[0], to: wdays[6] }, area);
  const mStats = calc.timeStats(st, calc.periodRange('mese'), area);
  const pStats = calc.timeStats(st, range, area);
  const tp = calc.totals(ledger, range, area);
  const hv = calc.hourValue(st, stats, range, area);
  const rate = hv.rate;
  void tp;
  const pl = ctx.periodName.toLowerCase();
  const target = Number(st.settings.weeklyHours) || 40;
  const p = tm ? st.projects[tm.project] : null;
  const tk = tm ? st.tasks[tm.task] : null;

  root.innerHTML = `
  <div class="grid g32" style="margin-bottom:14px">
    <div class="card" style="display:flex;flex-direction:column;gap:12px">
      <h3>${ui.icon('clock')} Timer</h3>
      ${
        tm
          ? `<div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap"><div class="bigtimer" data-big>${F.timerLabel(tm)}</div><div class="muted">${p ? `<span class="atag"><i class="dot ${p.area}"></i>${esc(p.name)}</span>` : 'Nessun progetto'}${tk ? '<br>' + esc(tk.title) : ''}<br><span class="small">${tm.bill ? 'fatturabile' : 'non fatturabile'}${tm.dev ? ' · sviluppo' : ''} · dalle ${new Date(tm.start).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</span></div></div>
             <div style="display:flex;gap:8px"><button class="btn primary" data-act="stop">${ui.icon('stop')}Ferma e salva</button><button class="btn ghost" data-act="cancel">Annulla</button></div>`
          : `<form class="fgrid" data-start>${ui.fProject('project', 'Progetto', localStorage.getItem('studio-lastproj') || '')}${ui.fText('note', 'Su cosa lavori', '', { ph: 'Facoltativo' })}
             <div class="field full" style="flex-direction:row;gap:16px;flex-wrap:wrap">${ui.fCheck('bill', 'Fatturabile', true)}${ui.fCheck('dev', 'Sviluppo nuove opportunità', false)}</div>
             <div class="full" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary">${ui.icon('play')}Avvia</button><button type="button" class="btn" data-act="manual">${ui.icon('plus')}Registra ore a mano</button></div></form>`
      }
    </div>
    <div class="kpis" style="grid-template-columns:repeat(2,minmax(0,1fr));align-content:start">
      <div class="kpi"><span>Oggi</span><b>${U.fmtNum(dStats.min / 60)} h</b><small>fatturabili ${U.fmtNum(dStats.bill / 60)} h</small></div>
      <div class="kpi"><span>Questa settimana</span><b>${U.fmtNum(wStats.min / 60)} h</b><small>su ${target} h · ${Math.round((wStats.min / 60 / target) * 100)}%</small></div>
      <div class="kpi"><span>Questo mese</span><b>${U.fmtNum(mStats.min / 60)} h</b><small>fatturabili ${mStats.min ? Math.round((mStats.bill / mStats.min) * 100) : 0}%</small></div>
      <div class="kpi" data-tip="Compenso orario effettivo\nValore medio di un'ora ${esc(pl)}: compenso orario di ogni progetto pesato sulle ore; le ore senza progetto contano zero"><span>€/h effettivo</span><b>${rate === null ? '—' : fmtEur0(rate)}</b><small>${esc(pl)}${hv.free ? ' · ' + U.fmtNum(hv.free / 60) + ' h senza progetto' : ''}</small></div>
      <div class="kpi" data-tip="Tempo per lo sviluppo\nOre segnate come “sviluppo nuove opportunità”"><span>Sviluppo opportunità</span><b>${U.fmtNum(pStats.dev / 60)} h</b><small>${pStats.min ? Math.round((pStats.dev / pStats.min) * 100) : 0}% del tempo · ${esc(pl)}</small></div>
      <div class="kpi"><span>Ore ${esc(pl)}</span><b>${U.fmtNum(pStats.min / 60)} h</b><small>fatturabili ${U.fmtNum(pStats.bill / 60)} h</small></div>
    </div>
  </div>
  <div class="grid g32" style="margin-bottom:14px">
    <div class="card"><h3>Settimana<span class="grow"></span><button class="btn sm icon ghost" data-nav="-7" aria-label="Settimana precedente">${ui.icon('left')}</button><small>${U.fmtDateShort(wdays[0])} – ${U.fmtDateShort(wdays[6])}</small><button class="btn sm icon ghost" data-nav="7" aria-label="Settimana successiva">${ui.icon('right')}</button></h3>${weekBars(st, wdays, area)}</div>
    <div class="card"><h3>Tempo per area<span class="grow"></span><small>${esc(pl)}</small><button class="btn sm ghost" data-targets>Obiettivi</button></h3>${Ch.areaSplit(pStats.byArea, (m) => U.fmtNum(m / 60) + ' h', st.settings.split)}</div>
  </div>
  <div class="grid g2" style="margin-bottom:14px">
    <div class="card"><h3>Ore previste ed effettive<span class="grow"></span><small>progetti aperti</small></h3>${planVsActual(st, stats, area)}</div>
    <div class="card"><h3>Registrazioni recenti<span class="grow"></span><button class="btn sm" data-act="manual2">${ui.icon('plus')}Ore</button></h3>${recent(st, area)}</div>
  </div>`;

  // aggiorna il timer ogni secondo
  if (tm) {
    const big = root.querySelector('[data-big]');
    const iv = setInterval(() => {
      if (!big.isConnected) return clearInterval(iv);
      big.textContent = F.timerLabel(tm);
    }, 1000);
  }
  root.querySelector('[data-act=stop]')?.addEventListener('click', () => F.stopTimer());
  root.querySelector('[data-act=cancel]')?.addEventListener('click', async () => {
    if (await ui.confirmDialog({ title: 'Annullare il timer?', text: 'Il tempo in corso non verrà registrato.', ok: 'Annulla timer' })) F.cancelTimer();
  });
  root.querySelector('[data-start]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = ui.readForm(e.currentTarget);
    try {
      localStorage.setItem('studio-lastproj', v.project || '');
    } catch {}
    F.startTimer(v);
  });
  root.querySelectorAll('[data-act=manual],[data-act=manual2]').forEach((b) => b.addEventListener('click', () => F.openTime(null)));
  root.querySelectorAll('[data-time]').forEach((r) => r.addEventListener('click', () => F.openTime(r.dataset.time)));
  root.querySelectorAll('[data-nav]').forEach((b) =>
    b.addEventListener('click', () => {
      V.ref = U.addDays(V.ref || today(), Number(b.dataset.nav));
      ctx.rerender();
    })
  );
  root.querySelectorAll('[data-open]').forEach((el) => el.addEventListener('click', () => ctx.openProject(el.dataset.open, 'tempo')));
  root.querySelectorAll('[data-targets]').forEach((b) => b.addEventListener('click', () => F.openTargets()));
}

function weekBars(st, days, area) {
  const per = days.map((d) => {
    const s = calc.timeStats(st, { from: d, to: d }, area);
    return { d, ...s.byArea, tot: s.min };
  });
  const max = Math.max(60 * 8, ...per.map((x) => x.tot));
  return `<div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;align-items:end;height:170px;padding-top:6px">${per
    .map((x) => {
      const segs = [...U.AREA_IDS].reverse().concat('')
        .filter((a) => x[a] > 0)
        .map((a) => `<i class="fill-${a || 'nd'}" style="display:block;height:${((x[a] / max) * 130).toFixed(1)}px;border-radius:3px"></i>`)
        .join('<span style="display:block;height:2px"></span>');
      const tip = `${U.fmtDay(x.d)}\n${fmtMin(x.tot)}${U.AREA_IDS.filter((a) => x[a]).map((a) => `\n${AREAS[a].short}: ${fmtMin(x[a])}`).join('')}`;
      return `<div style="display:flex;flex-direction:column;justify-content:flex-end;gap:0;height:100%;text-align:center" data-tip="${esc(tip)}"><div class="small muted num" style="margin-bottom:4px">${x.tot ? U.fmtNum(x.tot / 60) : ''}</div><div style="display:flex;flex-direction:column;justify-content:flex-end;width:min(36px,80%);margin:0 auto">${segs || '<i style="display:block;height:2px;background:var(--line)"></i>'}</div><div class="small faint" style="margin-top:6px">${U.DAYS_S[U.parse(x.d).getDay()]} ${U.parse(x.d).getDate()}</div></div>`;
    })
    .join('')}</div><div class="legend">${U.AREA_IDS.map((a) => `<span><i class="fill-${a}"></i>${AREAS[a].short}</span>`).join('')}</div>`;
}

function planVsActual(st, stats, area) {
  const ps = Object.values(st.projects)
    .filter((p) => ['in_corso', 'in_attesa', 'da_avviare', 'sospeso'].includes(p.status) && (area === 'all' || p.area === area) && (stats[p.id].hoursPlan || stats[p.id].hours))
    .sort((a, b) => stats[b.id].hours - stats[a.id].hours)
    .slice(0, 10);
  if (!ps.length) return '<div class="empty small">Indica le ore previste nei progetti per confrontarle con quelle registrate.</div>';
  return `<div class="hbars">${ps
    .map((p) => {
      const s = stats[p.id];
      const max = Math.max(s.hoursPlan, s.hours, 1);
      const over = s.hoursPlan && s.hours > s.hoursPlan;
      return `<div class="hbar" data-open="${p.id}" style="cursor:pointer"><div class="lab"><i class="dot ${p.area}"></i><span>${esc(p.name)}</span></div>
        <div class="track" data-tip="${esc(`${p.name}\n${U.fmtNum(s.hours)} h registrate${s.hoursPlan ? ` su ${U.fmtNum(s.hoursPlan)} previste` : ''}\navanzamento ${s.progress}%`)}"><i class="fill-${p.area}" style="width:${((s.hours / max) * 100).toFixed(1)}%"></i>${s.hoursPlan ? `<span class="tgt" style="left:calc(${((s.hoursPlan / max) * 100).toFixed(1)}% - 1px)"></span>` : ''}</div>
        <div class="val ${over ? 'late-t' : ''}">${U.fmtNum(s.hours)}${s.hoursPlan ? ' / ' + U.fmtNum(s.hoursPlan) : ''} h</div></div>`;
    })
    .join('')}</div><div class="legend"><span><i style="width:2px;height:12px;background:var(--ink)"></i>ore previste</span></div>`;
}

function recent(st, area) {
  const list = Object.values(st.time)
    .filter((e) => area === 'all' || calc.entryArea(st, e) === area)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.c || 0) - (a.c || 0))
    .slice(0, 12);
  if (!list.length) return '<div class="empty small">Nessuna registrazione. Avvia il timer o registra le ore a mano.</div>';
  return `<div class="tbl-wrap" style="border:0"><table class="tbl"><tbody>${list
    .map((e) => {
      const p = st.projects[e.project] || st.projects[st.tasks[e.task]?.project];
      return `<tr data-time="${e.id}" data-open-t style="cursor:pointer"><td style="width:70px">${U.fmtDateShort(e.date)}</td><td><div>${esc(st.tasks[e.task]?.title || st.opps[e.opp]?.name || e.note || (p ? p.name : 'Lavoro'))}</div><div class="t-sub">${p ? esc(p.name) + ' · ' : ''}${e.bill ? 'fatturabile' : 'non fatturabile'}${e.dev ? ' · sviluppo' : ''}</div></td><td class="n">${fmtMin(e.min)}</td></tr>`;
    })
    .join('')}</tbody></table></div>`;
}
void store;
