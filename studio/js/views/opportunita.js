// Opportunità, bandi e acquisizione commesse: pipeline commerciale e trasformazione in progetto.
import * as store from '../store.js';
import * as U from '../util.js';
import * as ui from '../ui.js';
import * as calc from '../calc.js';
import * as F from '../forms.js';

const { esc, AREAS, fmtEur0, fmtDate, fmtDateShort, today } = U;
const V = { view: localStorage.getItem('studio-oview') || 'pipeline', show: 'aperte', q: '', sort: { key: 'due', dir: 'asc' } };
const stageName = (id) => U.statusName(U.OPP_STAGES, id);
const kindName = (id) => U.statusName(U.OPP_KINDS, id) || '—';
const weighted = (o) => ((Number(o.amount) || 0) * (Number(o.prob) || 0)) / 100;

export function render(root, ctx) {
  const { st } = ctx;
  const t = today();
  const s = calc.oppStats(st, ctx.area);
  let list = Object.values(st.opps).filter((o) => ctx.area === 'all' || o.area === ctx.area);
  if (V.show === 'aperte') list = list.filter((o) => U.OPP_OPEN.includes(o.stage));
  else if (V.show === 'chiuse') list = list.filter((o) => !U.OPP_OPEN.includes(o.stage));
  if (V.q) {
    const q = U.norm(V.q);
    list = list.filter((o) => U.norm(`${o.name} ${o.ente} ${o.notes} ${o.nextAction}`).includes(q));
  }
  const devMin = U.sum(Object.values(st.time).filter((e) => e.opp && calc.inRange(e.date, ctx.range)), (e) => e.min);
  root.innerHTML = `
  <div class="kpis" style="margin-bottom:14px">
    <div class="kpi"><span>Opportunità aperte</span><b>${s.active.length}</b><small>${s.overdue.length ? s.overdue.length + ' con scadenza passata' : 'in pipeline'}</small></div>
    <div class="kpi" data-tip="Valore potenziale\\nSomma dei tuoi compensi possibili sulle opportunità aperte"><span>Valore potenziale</span><b>${fmtEur0(s.potenziale)}</b><small>solo la tua parte</small></div>
    <div class="kpi" data-tip="Valore ponderato\\nCompenso possibile × probabilità di acquisizione"><span>Valore ponderato</span><b>${fmtEur0(s.ponderato)}</b><small>quanto ti aspetti davvero</small></div>
    <div class="kpi"><span>Acquisite quest'anno</span><b>${fmtEur0(s.wonYearValue)}</b><small>${s.wonYear.length} incarichi</small></div>
    <div class="kpi" data-tip="Tasso di successo\\nAcquisite su chiuse (acquisite + non acquisite), ultimi 12 mesi"><span>Tasso di successo</span><b>${s.winRate === null ? '—' : s.winRate + '%'}</b><small>ultimi 12 mesi</small></div>
    <div class="kpi"><span>Tempo investito</span><b>${U.fmtNum(devMin / 60)} h</b><small>sulle opportunità · ${esc(ctx.periodName.toLowerCase())}</small></div>
  </div>
  ${
    s.dueSoon.length || s.overdue.length
      ? `<div class="card" style="margin-bottom:14px"><h3>Scadenze di bandi e proposte<span class="grow"></span><small>prossimi 30 giorni</small></h3><div class="tasks">${[...s.overdue, ...s.dueSoon]
          .map(
            (o) => `<button class="task" data-o="${o.id}" style="border:0;background:none;width:100%;text-align:left;cursor:pointer;grid-template-columns:76px minmax(0,1fr) auto"><span class="small ${o.due < t ? 'late-t' : U.daysBetween(t, o.due) <= 7 ? 'soon-t' : 'muted'}">${esc(o.due < t ? 'scaduta' : U.relDay(o.due))}</span><span class="tt"><span>${esc(o.name)}</span><span class="meta">${o.area ? ui.areaTag(o.area) : ''}<span>${esc(stageName(o.stage))}</span>${o.nextAction ? `<span>→ ${esc(o.nextAction)}</span>` : '<span class="soon-t">nessuna prossima azione</span>'}</span></span><span class="num small">${fmtEur0(o.amount)}</span></button>`
          )
          .join('')}</div></div>`
      : ''
  }
  <div class="toolbar"><div class="seg" role="tablist">${[
    ['pipeline', 'Pipeline', 'kanban'],
    ['tabella', 'Tabella', 'table'],
  ]
    .map(([k, l, i]) => `<button data-view="${k}" class="${V.view === k ? 'on' : ''}" role="tab" aria-selected="${V.view === k}">${ui.icon(i)} ${l}</button>`)
    .join('')}</div>
    ${V.view === 'tabella' ? `<div class="seg">${[['aperte', 'Aperte'], ['chiuse', 'Chiuse'], ['tutte', 'Tutte']].map(([k, l]) => `<button data-show="${k}" class="${V.show === k ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}
    <div class="search" style="width:220px">${ui.icon('search')}<input class="ctl" placeholder="Cerca opportunità o ente" value="${esc(V.q)}" data-q></div><span class="grow"></span>
    <button class="btn" data-act="atlas">Importa da ATLAS</button><button class="btn primary" data-act="new">${ui.icon('plus')}Opportunità</button></div>
  <div data-body></div>`;
  const body = root.querySelector('[data-body]');
  if (!Object.keys(st.opps).length) body.innerHTML = `<div class="card empty"><b>Sviluppa il business, non solo gli incarichi</b>Registra bandi, gare, affidamenti, richieste di preventivo, finanziamenti, partenariati e idee progettuali. Quando ne acquisisci una, diventa un progetto con un tocco.</div>`;
  else if (V.view === 'tabella') body.innerHTML = table(list, st);
  else body.innerHTML = pipeline(ctx);
  bind(root, ctx);
}

function pipeline(ctx) {
  const t = today();
  const all = Object.values(ctx.st.opps).filter((o) => (ctx.area === 'all' || o.area === ctx.area) && (!V.q || U.norm(`${o.name} ${o.ente}`).includes(U.norm(V.q))));
  const from90 = U.addDays(t, -90);
  return `<div class="kanban" style="grid-auto-columns:minmax(230px,1fr)">${U.OPP_STAGES.map((sg) => {
    let items = all.filter((o) => o.stage === sg.id);
    if (!U.OPP_OPEN.includes(sg.id)) items = items.filter((o) => (o.closed || '') >= from90);
    items.sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
    const tot = U.sum(items, (o) => o.amount);
    return `<div class="col" data-col="${sg.id}"><h4><span>${esc(sg.short)}</span><span class="c">${items.length}${tot ? ' · ' + fmtEur0(tot) : ''}</span></h4>${items
      .map(
        (o) => `<div class="kcard" draggable="true" data-drag="${o.id}" data-o="${o.id}"><div class="kt">${esc(o.name)}</div>
          <div class="km"><span>${esc(kindName(o.kind))}</span>${o.area ? `<i class="dot ${o.area}" title="${esc(AREAS[o.area].name)}"></i>` : ''}</div>
          ${o.ente ? `<div class="small muted">${esc(o.ente)}</div>` : ''}
          ${o.nextAction && U.OPP_OPEN.includes(o.stage) ? `<div class="small">→ ${esc(o.nextAction)}</div>` : ''}
          <div class="km"><span class="${o.due && o.due < t && U.OPP_OPEN.includes(o.stage) ? 'late-t' : ''}">${o.due ? 'scad. ' + fmtDateShort(o.due) : ''}</span><span class="num">${o.amount ? fmtEur0(o.amount) : ''}${U.OPP_OPEN.includes(o.stage) && o.prob ? ` · ${o.prob}%` : ''}</span></div></div>`
      )
      .join('')}</div>`;
  }).join('')}</div><p class="small faint">Trascina una scheda per cambiare fase. Le colonne chiuse mostrano gli ultimi 90 giorni; tutte le altre sono in Tabella.</p>`;
}

function table(list, st) {
  if (!list.length) return '<div class="card empty">Nessuna opportunità con questi filtri.</div>';
  const g = { name: (o) => o.name.toLowerCase(), kind: (o) => kindName(o.kind), stage: (o) => U.OPP_STAGES.findIndex((x) => x.id === o.stage), due: (o) => o.due || '9999', amount: (o) => Number(o.amount) || 0, prob: (o) => Number(o.prob) || 0, w: (o) => weighted(o) };
  const rows = ui.sortBy(list, V.sort.key, V.sort.dir, g);
  return `<div class="tbl-wrap"><table class="tbl stack-t"><thead><tr>${ui.th('Opportunità', 'name', V.sort)}${ui.th('Tipo', 'kind', V.sort, 'mhide')}${ui.th('Fase', 'stage', V.sort)}${ui.th('Scadenza', 'due', V.sort)}${ui.th('Importo', 'amount', V.sort, 'n')}${ui.th('Prob.', 'prob', V.sort, 'n mhide')}${ui.th('Ponderato', 'w', V.sort, 'n mhide')}</tr></thead><tbody>${rows
    .map(
      (o) => `<tr data-open data-o="${o.id}"><td><div class="t-main">${o.area ? `<i class="dot ${o.area}"></i> ` : ''}${esc(o.name)}</div><div class="t-sub">${esc([o.ente, o.nextAction ? '→ ' + o.nextAction : ''].filter(Boolean).join(' · '))}</div></td><td class="mhide">${esc(kindName(o.kind))}</td><td><span class="pill ${o.stage === 'acquisita' ? 'ok' : o.stage === 'persa' ? '' : ''}">${esc(U.OPP_STAGES.find((x) => x.id === o.stage)?.short || '')}</span>${o.project && st.projects[o.project] ? ' <span class="faint small">→ progetto</span>' : ''}</td><td class="${o.due && o.due < today() && U.OPP_OPEN.includes(o.stage) ? 'late-t' : ''}">${o.due ? fmtDateShort(o.due) : '<span class="faint">—</span>'}</td><td class="n">${o.amount ? fmtEur0(o.amount) : '—'}</td><td class="n mhide">${o.prob ?? 0}%</td><td class="n mhide">${fmtEur0(weighted(o))}</td></tr>`
    )
    .join('')}</tbody><tfoot><tr><td>${rows.length} opportunità</td><td class="mhide"></td><td></td><td></td><td class="n">${fmtEur0(U.sum(rows, (o) => o.amount))}</td><td class="mhide"></td><td class="n mhide">${fmtEur0(U.sum(rows, weighted))}</td></tr></tfoot></table></div>`;
}

function bind(root, ctx) {
  root.querySelectorAll('[data-view]').forEach((b) =>
    b.addEventListener('click', () => {
      V.view = b.dataset.view;
      try {
        localStorage.setItem('studio-oview', V.view);
      } catch {}
      ctx.rerender();
    })
  );
  root.querySelectorAll('[data-show]').forEach((b) => b.addEventListener('click', () => ((V.show = b.dataset.show), ctx.rerender())));
  root.querySelectorAll('th[data-sort]').forEach((th) => th.addEventListener('click', () => (ui.toggleSort(V.sort, th.dataset.sort), ctx.rerender())));
  root.querySelectorAll('[data-o]').forEach((b) => b.addEventListener('click', () => openOpp(b.dataset.o)));
  root.querySelector('[data-act=atlas]').onclick = atlasImport;
  root.querySelector('[data-act=new]').onclick = () => newOpp();
  const q = root.querySelector('[data-q]');
  q.addEventListener(
    'input',
    U.debounce(() => {
      V.q = q.value;
      ctx.rerender();
      const n = root.querySelector('[data-q]');
      n.focus();
      n.setSelectionRange(n.value.length, n.value.length);
    }, 200)
  );
  let dragId = null;
  root.querySelectorAll('[data-drag]').forEach((c) =>
    c.addEventListener('dragstart', (e) => {
      dragId = c.dataset.drag;
      e.dataTransfer.setData('text/plain', dragId);
    })
  );
  root.querySelectorAll('[data-col]').forEach((col) => {
    col.addEventListener('dragover', (e) => (e.preventDefault(), col.classList.add('drop')));
    col.addEventListener('dragleave', () => col.classList.remove('drop'));
    col.addEventListener('drop', (e) => {
      e.preventDefault();
      col.classList.remove('drop');
      const id = e.dataTransfer.getData('text/plain') || dragId;
      if (id) setStage(id, col.dataset.col);
    });
  });
}

export function setStage(id, stage, extra = {}) {
  const o = store.get('opps', id);
  if (!o || o.stage === stage) return;
  const def = U.OPP_STAGES.find((x) => x.id === stage);
  const patch = { stage, prob: def.prob, log: [...(o.log || []), { id: U.uid(), d: today(), t: `${stageName(o.stage)} → ${def.name}` }], ...extra };
  if (stage === 'acquisita' || stage === 'persa') patch.closed = today();
  else patch.closed = '';
  store.patch('opps', id, patch);
  if (stage === 'acquisita' && !o.project) ui.toast('Acquisita! Trasformala in progetto', { action: 'Trasforma', onAction: () => toProject(id), ms: 7000 });
}

export function newOpp(defaults = {}) {
  const contacts = Object.values(store.state().contacts).sort((a, b) => a.name.localeCompare(b.name, 'it'));
  ui.modal({
    title: 'Nuova opportunità',
    ok: 'Crea',
    body: `<div class="fgrid">${ui.fText('name', 'Nome', defaults.name, { req: true, af: true, full: true, ph: 'Es. Bando rigenerazione piazza del mercato' })}
      ${ui.fSelect('kind', 'Tipo', defaults.kind || 'bando', U.OPP_KINDS.map((x) => [x.id, x.name]))}${ui.fArea('area', 'Area', defaults.area || '')}
      ${ui.fText('ente', 'Ente o cliente', defaults.ente, { list: 'opp-ente' })}${ui.fEur('amount', 'Importo potenziale del tuo incarico', defaults.amount)}
      ${ui.fDate('due', 'Scadenza', defaults.due, { hint: 'Es. termine di presentazione del bando' })}${ui.fText('nextAction', 'Prossima azione', defaults.nextAction || '', { ph: 'Il prossimo passo concreto' })}</div>
      ${defaults.atlasSource ? '<p style="overflow-wrap:anywhere;grid-column:1/-1">Bozza ATLAS · Verifica area, tipo, scadenza e compenso prima di creare. Fonte · <a target="_blank" rel="noopener noreferrer" href="'+esc(defaults.atlasSource)+'">'+esc(defaults.atlasSource)+'</a></p>' : ''}<datalist id="opp-ente">${contacts.map((c) => `<option value="${esc(c.name)}">`).join('')}</datalist>`,
    onOk: (f) => {
      const v = ui.readForm(f);
      if (!v.name) throw new Error("Dai un nome all'opportunità");
      const c = contacts.find((x) => U.norm(x.name) === U.norm(v.ente));
      const o = store.put('opps', { ...v, contact: defaults.contact || c?.id || '', stage: 'individuata', prob: 10, links: defaults.atlasSource ? [{id:U.uid(),label:'Fonte ATLAS',url:defaults.atlasSource}] : [], log: [{ id: U.uid(), d: today(), t: 'Opportunità individuata' }] });
      setTimeout(() => openOpp(o.id), 50);
    },
  });
}

export function toProject(id) {
  const o = store.get('opps', id);
  if (!o) return;
  if (o.project && store.get('projects', o.project)) return F.ctx().openProject(o.project, 'panoramica');
  const p = store.put('projects', {
    name: o.name,
    area: o.area || '',
    client: o.ente || '',
    contact: o.contact || '',
    fee: o.amount || '',
    budget: o.budget || '',
    start: today(),
    due: '',
    status: 'da_avviare',
    progress: 0,
    nextAction: o.nextAction || '',
    desc: [kindName(o.kind), o.notes].filter(Boolean).join('\n'),
    links: (o.links || []).map((l) => ({ ...l, id: U.uid() })),
    opp: o.id,
    log: [{ id: U.uid(), d: today(), k: 'note', t: `Nato dall'opportunità “${o.name}”` }],
  });
  const patch = { project: p.id };
  if (o.stage !== 'acquisita') Object.assign(patch, { stage: 'acquisita', prob: 100, closed: today(), log: [...(o.log || []), { id: U.uid(), d: today(), t: `${stageName(o.stage)} → Acquisita` }] });
  store.patch('opps', id, patch);
  ui.closeDrawer();
  ui.toast('Progetto creato dall’opportunità');
  setTimeout(() => F.ctx().openProject(p.id, 'panoramica'), 60);
}

export function openOpp(id) {
  if (!store.get('opps', id)) return;
  ui.openDrawer((el, d) => {
    const draw = () => {
      const o = store.get('opps', id);
      if (!o) return ui.closeDrawer();
      const st = store.state();
      const contacts = Object.values(st.contacts).sort((a, b) => a.name.localeCompare(b.name, 'it'));
      const dev = Object.values(st.time).filter((e) => e.opp === id);
      const open = U.OPP_OPEN.includes(o.stage);
      el.innerHTML = `<div class="dh">${o.area ? `<i class="dot ${o.area}"></i>` : ui.icon('target')}<input class="title-in" value="${esc(o.name)}" aria-label="Nome dell'opportunità" data-name><span class="saved" data-saved></span>
        <button class="btn icon ghost" data-act="del" aria-label="Elimina">${ui.icon('trash')}</button><button class="btn icon ghost" data-act="close" aria-label="Chiudi">${ui.icon('x')}</button></div>
        <div class="db">
          <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:12px" role="group" aria-label="Fase">${U.OPP_STAGES.map((sg) => `<button class="chip ${o.stage === sg.id ? 'on' : ''}" data-stage="${sg.id}" style="height:28px;font-size:12.5px">${esc(sg.short)}</button>`).join('')}</div>
          <div class="mstats"><div class="mstat"><span>Importo potenziale</span><b>${fmtEur0(o.amount)}</b><small>${o.budget ? 'budget complessivo ' + fmtEur0(o.budget) : 'solo la tua parte'}</small></div><div class="mstat"><span>Valore ponderato</span><b>${fmtEur0(weighted(o))}</b><small>probabilità ${o.prob ?? 0}%</small></div><div class="mstat"><span>Tempo investito</span><b>${U.fmtNum(U.sum(dev, (e) => e.min) / 60)} h</b><small>${dev.length} registrazioni</small></div></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">${
            o.project && st.projects[o.project] ? `<button class="btn sm primary" data-act="proj">${ui.icon('folder')}Apri il progetto</button>` : `<button class="btn sm ${o.stage === 'acquisita' ? 'primary' : ''}" data-act="toproj">${ui.icon('folder')}Trasforma in progetto</button>`
          }<button class="btn sm" data-act="timer">${ui.icon('play')}Avvia timer</button><button class="btn sm" data-act="task">${ui.icon('check')}Attività</button></div>
          <form class="fgrid" data-form>
            ${ui.fSelect('kind', 'Tipo', o.kind, U.OPP_KINDS.map((x) => [x.id, x.name]))}${ui.fArea('area', 'Area', o.area)}
            ${ui.fText('ente', 'Ente o cliente', o.ente, { list: 'opp-ente2' })}${ui.fSelect('contact', 'Scheda contatto', o.contact, [['', '—'], ...contacts.map((c) => [c.id, c.name])])}
            ${ui.fEur('amount', 'Importo potenziale del tuo incarico', o.amount)}${ui.fEur('budget', 'Importo complessivo (bando o progetto)', o.budget, { hint: 'Solo informativo' })}
            <label class="field"><span>Probabilità di acquisizione: <b data-pv>${o.prob ?? 0}%</b></span><input type="range" name="prob" data-t="num" min="0" max="100" step="5" value="${o.prob ?? 0}" style="accent-color:var(--ink)"></label>
            ${ui.fDate('due', 'Scadenza', o.due)}
            ${ui.fDate('expected', 'Avvio o incasso previsto', o.expected, { hint: 'Serve per la previsione delle entrate' })}${ui.fDate('nextDate', 'Data prossima azione', o.nextDate)}
            ${ui.fText('nextAction', 'Prossima azione', o.nextAction, { full: true })}
            ${!open && o.stage === 'persa' ? ui.fText('lostReason', 'Perché non è andata', o.lostReason, { full: true }) : ''}
            ${ui.fTextarea('notes', 'Note', o.notes, { rows: 4 })}
          </form>
          <datalist id="opp-ente2">${contacts.map((c) => `<option value="${esc(c.name)}">`).join('')}</datalist>
          <div class="section-title">Documentazione</div>
          <div class="links-list">${(o.links || []).map((l) => `<div class="lrow">${ui.icon('link')}${U.safeUrl(l.url) ? `<a href="${esc(U.safeUrl(l.url))}" target="_blank" rel="noopener">${esc(l.label || l.url)}</a>` : `<span style="flex:1">${esc(l.label)}</span>`}<button class="btn sm icon ghost" data-dellink="${esc(l.id)}" aria-label="Rimuovi">${ui.icon('x')}</button></div>`).join('')}</div>
          <form class="qadd" data-addlink style="margin-top:8px"><select class="ctl" name="kind" style="width:150px">${['Bando', 'Disciplinare', 'Modulistica', 'Proposta', 'Preventivo', 'Cartella Drive', 'Pagina Notion', 'Altro'].map((k) => `<option>${k}</option>`).join('')}</select><input class="ctl" name="url" placeholder="Incolla il link" inputmode="url"><button class="btn">Aggiungi</button></form>
          <div class="section-title">Cronologia</div>
          <div class="log">${(o.log || [])
            .slice()
            .reverse()
            .map((x) => `<div class="le"><small>${fmtDate(x.d)}</small>${esc(x.t)}</div>`)
            .join('')}</div>
        </div>`;
      el.querySelector('[data-act=close]').onclick = ui.closeDrawer;
      el.querySelectorAll('[data-stage]').forEach((b) =>
        b.addEventListener('click', async () => {
          if (b.dataset.stage === 'persa') {
            ui.modal({
              title: 'Segnare come non acquisita?',
              ok: 'Conferma',
              body: ui.fText('r', 'Perché non è andata (facoltativo)', '', { af: true, full: true, ph: 'Es. ribasso troppo alto, requisiti mancanti' }),
              onOk: (f) => setStage(id, 'persa', { lostReason: f.r.value.trim() }),
            });
          } else setStage(id, b.dataset.stage);
        })
      );
      const form = el.querySelector('[data-form]');
      ui.autosave(
        form,
        (v) => {
          const c = contacts.find((x) => x.id === v.contact);
          if (!v.contact) {
            const m = contacts.find((x) => U.norm(x.name) === U.norm(v.ente));
            if (m) v.contact = m.id;
          } else if (c && !v.ente) v.ente = c.name;
          d.silent = true;
          store.patch('opps', id, v);
        },
        el.querySelector('[data-saved]')
      );
      const rng = form.querySelector('[name=prob]');
      rng.addEventListener('input', () => (el.querySelector('[data-pv]').textContent = rng.value + '%'));
      el.querySelector('[data-act=toproj]')?.addEventListener('click', async () => {
        if (o.stage !== 'acquisita' && !(await ui.confirmDialog({ title: 'Trasformare in progetto?', text: "L'opportunità verrà segnata come acquisita e nascerà un progetto con nome, area, cliente, compenso e documenti già compilati.", ok: 'Trasforma', danger: false }))) return;
        toProject(id);
      });
      el.querySelector('[data-act=proj]')?.addEventListener('click', () => F.ctx().openProject(o.project, 'panoramica'));
      el.querySelector('[data-act=timer]').onclick = () => F.startTimer({ opp: id, area: o.area, dev: true, bill: false, note: o.name });
      el.querySelector('[data-act=task]').onclick = () => F.openTask(null, { title: o.nextAction || '', due: o.nextDate || o.due || '', area: o.area, notes: 'Opportunità: ' + o.name });
      el.querySelector('[data-addlink]').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const url = f.url.value.trim();
        if (!url) return;
        store.patch('opps', id, { links: [...(store.get('opps', id).links || []), { id: U.uid(), label: f.kind.value, url: /^https?:\/\//i.test(url) ? url : 'https://' + url }] });
      });
      el.querySelectorAll('[data-dellink]').forEach((b) => b.addEventListener('click', () => store.patch('opps', id, { links: (store.get('opps', id).links || []).filter((l) => l.id !== b.dataset.dellink) })));
      el.querySelector('[data-act=del]').onclick = async () => {
        if (await ui.confirmDialog({ title: `Eliminare “${o.name}”?`, text: "Il progetto eventualmente creato resta. L'operazione non si può annullare.", ok: 'Elimina' })) {
          ui.closeDrawer();
          store.remove('opps', id);
        }
      };
      const nm = el.querySelector('[data-name]');
      nm.addEventListener(
        'input',
        U.debounce(() => {
          if (!nm.value.trim()) return;
          d.silent = true;
          store.patch('opps', id, { name: nm.value.trim() });
        }, 450)
      );
    };
    draw();
    const off = store.onChange(() => {
      if (d.silent) return void (d.silent = false);
      if (el.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
      draw();
    });
    d.cleanup.push(off);
  });
}
void AREAS;



function atlasPreview(text, existing) {
  if(text.length > 16000) throw Error('File troppo grande');
  const p=JSON.parse(text);
  if(p?.schema!=='atlas.regia.1') throw Error('Formato ATLAS non riconosciuto');
  const get=(k,max=240)=>{
    const value=p[k]??'';
    if(typeof value!=='string'||value.length>max||/[<>\u0000-\u001f]/.test(value)) throw Error('Campo non valido · '+k);
    return value.trim();
  };
  const name=get('name'), ente=get('ente'), nextAction=get('nextAction',500);
  if(!name||!ente||!nextAction) throw Error('Indica nome, ente e prossima azione');
  const u=new URL(get('source',1500));
  if(u.protocol!=='https:'||u.username||u.password) throw Error('Serve una fonte HTTPS senza credenziali');
  const due=get('due',10);
  if(due&&(!/^\d{4}-\d{2}-\d{2}$/.test(due)||!Number.isFinite(Date.parse(due))||new Date(due).toISOString().slice(0,10)!==due)) throw Error('Scadenza non valida');
  const norm=s=>String(s||'').trim().toLowerCase().replace(/\s+/g,' ');
  const duplicate=existing.some(o=>(norm(o.name)===norm(name)&&norm(o.ente)===norm(ente))||(o.links||[]).some(l=>l.url===u.href));
  return {name,ente,nextAction,due,atlasSource:u.href,duplicate};
}
export function atlasImport(){
  const input=document.createElement('input');
  input.type='file'; input.accept='.json,application/json';
  input.onchange=async()=>{
    const file=input.files[0]; if(!file)return;
    try{
      if(file.size>32000)throw Error('File troppo grande');
      const p=atlasPreview(await file.text(),store.list('opps'));
      if(p.duplicate&&!confirm('Possibile doppione per nome e ente o per fonte. Aprire comunque la bozza?'))return;
      newOpp(p);
    }catch(e){alert('Proposta non aperta. '+e.message)}
  };
  input.click();
}
