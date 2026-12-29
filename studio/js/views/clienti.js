// Clienti, collaboratori e network: un piccolo CRM per le relazioni professionali.
import * as store from '../store.js';
import * as U from '../util.js';
import * as ui from '../ui.js';
import * as calc from '../calc.js';
import * as F from '../forms.js';

const { esc, AREAS, fmtEur0, fmtDate, fmtDateShort, today } = U;
const V = { type: '', q: '', sort: { key: 'name', dir: 'asc' } };
const typeName = (id) => U.statusName(U.CONTACT_TYPES, id) || '—';

export function render(root, ctx) {
  const { st, ledger } = ctx;
  const t = today();
  let list = Object.values(st.contacts);
  if (ctx.area !== 'all') list = list.filter((c) => (c.areas || []).includes(ctx.area) || calc.contactLinks(st, ledger, c).projects.some((p) => p.area === ctx.area));
  const counts = Object.fromEntries(U.CONTACT_TYPES.map((x) => [x.id, list.filter((c) => c.type === x.id).length]));
  if (V.type) list = list.filter((c) => c.type === V.type);
  if (V.q) {
    const q = U.norm(V.q);
    list = list.filter((c) => U.norm(`${c.name} ${c.ref} ${c.email} ${c.geo} ${c.notes} ${c.phone}`).includes(q));
  }
  const links = new Map(list.map((c) => [c.id, calc.contactLinks(st, ledger, c)]));
  const follow = Object.values(st.contacts)
    .filter((c) => c.nextFollow && c.nextFollow <= U.addDays(t, 7))
    .sort((a, b) => a.nextFollow.localeCompare(b.nextFollow));
  const known = new Set(Object.values(st.contacts).map((c) => U.norm(c.name)));
  const orphan = [...new Set([...Object.values(st.projects).map((p) => p.client), ...Object.values(st.opps).map((o) => o.ente)].filter((x) => x && !known.has(U.norm(x))))];
  const g = {
    name: (c) => c.name.toLowerCase(),
    type: (c) => typeName(c.type),
    geo: (c) => c.geo || '',
    projects: (c) => links.get(c.id).projects.length,
    value: (c) => links.get(c.id).incassato,
    last: (c) => c.lastContact || '',
    next: (c) => c.nextFollow || '9999',
  };
  const rows = ui.sortBy(list, V.sort.key, V.sort.dir, g);
  root.innerHTML = `
  ${
    follow.length
      ? `<div class="card" style="margin-bottom:14px"><h3>Follow-up da fare<span class="grow"></span><small>prossimi 7 giorni e in ritardo</small></h3><div class="tasks">${follow
          .map(
            (c) => `<button class="task" data-c="${c.id}" style="border:0;background:none;width:100%;text-align:left;cursor:pointer;grid-template-columns:70px minmax(0,1fr) auto"><span class="small ${c.nextFollow < t ? 'late-t' : 'muted'}">${esc(U.relDay(c.nextFollow))}</span><span class="tt"><span>${esc(c.name)}</span><span class="meta"><span>${esc(typeName(c.type))}${c.ref ? ' · ' + esc(c.ref) : ''}${c.lastContact ? ' · ultimo contatto ' + esc(fmtDateShort(c.lastContact)) : ''}</span></span></span><span class="btn sm" data-done="${c.id}">Fatto</span></button>`
          )
          .join('')}</div></div>`
      : ''
  }
  <div class="toolbar"><div class="chips"><button class="chip ${!V.type ? 'on' : ''}" data-type="">Tutti</button>${U.CONTACT_TYPES.filter((x) => counts[x.id] || V.type === x.id)
    .map((x) => `<button class="chip ${V.type === x.id ? 'on' : ''}" data-type="${x.id}">${esc(x.name)} <span class="faint">${counts[x.id]}</span></button>`)
    .join('')}</div>
    <div class="search" style="width:220px">${ui.icon('search')}<input class="ctl" placeholder="Cerca nome, referente, email" value="${esc(V.q)}" data-q></div><span class="grow"></span>
    ${orphan.length ? `<button class="btn" data-act="import" data-tip="${esc('Crea le schede per\n' + orphan.slice(0, 8).join('\n'))}">Crea ${orphan.length} schede dai progetti</button>` : ''}
    <button class="btn primary" data-act="new">${ui.icon('plus')}Contatto</button></div>
  ${
    rows.length
      ? `<div class="tbl-wrap"><table class="tbl stack-t"><thead><tr>${ui.th('Nome e organizzazione', 'name', V.sort)}${ui.th('Tipologia', 'type', V.sort, 'mhide')}${ui.th('Area geografica', 'geo', V.sort, 'mhide')}${ui.th('Progetti', 'projects', V.sort, 'n')}${ui.th('Incassato', 'value', V.sort, 'n mhide')}${ui.th('Ultimo contatto', 'last', V.sort, 'mhide')}${ui.th('Follow-up', 'next', V.sort)}</tr></thead><tbody>${rows
          .map((c) => {
            const l = links.get(c.id);
            return `<tr data-open data-c="${c.id}"><td><div class="t-main">${esc(c.name)}</div><div class="t-sub">${esc([c.ref, c.email || c.phone].filter(Boolean).join(' · '))}</div></td><td class="mhide">${esc(typeName(c.type))}</td><td class="mhide">${esc(c.geo || '')}</td><td class="n">${l.projects.length || ''}${l.opps.length ? `<span class="faint"> +${l.opps.length} opp.</span>` : ''}</td><td class="n mhide">${l.incassato ? fmtEur0(l.incassato) : ''}</td><td class="mhide">${c.lastContact ? fmtDateShort(c.lastContact) : '<span class="faint">—</span>'}</td><td class="${c.nextFollow && c.nextFollow < t ? 'late-t' : ''}">${c.nextFollow ? fmtDateShort(c.nextFollow) : '<span class="faint">—</span>'}</td></tr>`;
          })
          .join('')}</tbody></table></div>`
      : `<div class="card empty"><b>${Object.keys(st.contacts).length ? 'Nessun contatto con questi filtri' : 'Il tuo patrimonio di relazioni parte da qui'}</b>${Object.keys(st.contacts).length ? '' : 'Aggiungi clienti, enti, imprese, professionisti e partner. Puoi anche creare le schede dai clienti dei progetti già inseriti.'}</div>`
  }`;
  root.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', () => ((V.type = b.dataset.type), ctx.rerender())));
  root.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', (e) => (e.target.closest('[data-done]') ? null : openContact(b.dataset.c))));
  root.querySelectorAll('[data-done]').forEach((b) => b.addEventListener('click', (e) => (e.stopPropagation(), logContact(b.dataset.done))));
  root.querySelectorAll('th[data-sort]').forEach((th) => th.addEventListener('click', () => (ui.toggleSort(V.sort, th.dataset.sort), ctx.rerender())));
  root.querySelector('[data-act=new]').onclick = () => newContact();
  root.querySelector('[data-act=import]')?.addEventListener('click', () => {
    for (const name of orphan) {
      const p = Object.values(st.projects).find((x) => U.norm(x.client) === U.norm(name));
      const o = Object.values(st.opps).find((x) => U.norm(x.ente) === U.norm(name));
      const guess = /comune|regione|provincia|ministero|asl|universit|ospedale|aou/i.test(name) ? 'ente' : /srl|spa|s\.r\.l|impresa|costruzioni/i.test(name) ? 'impresa' : /associaz/i.test(name) ? 'associazione' : /fondazione/i.test(name) ? 'culturale' : p ? 'privato' : 'potenziale';
      store.put('contacts', { name, type: guess, areas: [p?.area || o?.area].filter(Boolean), log: [] });
    }
    ui.toast(`Create ${orphan.length} schede: controlla la tipologia`);
  });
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
}

export function newContact(defaults = {}) {
  ui.modal({
    title: 'Nuovo contatto',
    ok: 'Crea',
    body: `<div class="fgrid">${ui.fText('name', 'Nome o organizzazione', defaults.name, { req: true, af: true, full: true })}${ui.fSelect('type', 'Tipologia', defaults.type || 'privato', U.CONTACT_TYPES.map((x) => [x.id, x.name]))}${ui.fText('ref', 'Referente', '')}${ui.fText('phone', 'Telefono', '', { type: 'tel' })}${ui.fText('email', 'Email', '', { type: 'email' })}${ui.fDate('nextFollow', 'Prossimo follow-up', '')}${ui.fText('geo', 'Area geografica', '', { ph: 'Es. Napoli, Campania' })}</div>`,
    onOk: (f) => {
      const v = ui.readForm(f);
      if (!v.name) throw new Error('Scrivi il nome');
      const c = store.put('contacts', { ...v, areas: defaults.areas || [], log: [] });
      setTimeout(() => openContact(c.id), 50);
    },
  });
}

// Registra un contatto avvenuto: aggiorna "ultimo contatto" e propone il prossimo follow-up
export function logContact(id) {
  const c = store.get('contacts', id);
  if (!c) return;
  ui.modal({
    title: `Contatto con ${c.name}`,
    ok: 'Registra',
    body: `<div class="fgrid">${ui.fDate('d', 'Data', today())}${ui.fSelect('k', 'Tipo', 'telefonata', U.CHANNELS)}${ui.fTextarea('t', 'Com’è andata', '', { rows: 3 })}
      ${ui.fSelect('next', 'Prossimo follow-up', '14', [
        ['', 'Nessuno'],
        ['7', 'Tra una settimana'],
        ['14', 'Tra due settimane'],
        ['30', 'Tra un mese'],
        ['90', 'Tra tre mesi'],
      ])}</div>`,
    onOk: (f) => {
      const v = ui.readForm(f);
      const log = [...(c.log || []), { id: U.uid(), d: v.d || today(), k: v.k, t: v.t }];
      store.patch('contacts', id, { log, lastContact: v.d || today(), nextFollow: v.next ? U.addDays(v.d || today(), Number(v.next)) : '' });
      ui.toast('Contatto registrato');
    },
  });
}

let tab = 'scheda';
let lastOpened = '';
export function openContact(id) {
  if (!store.get('contacts', id)) return;
  if (id !== lastOpened) tab = 'scheda'; // un altro contatto si apre sempre dalla scheda
  lastOpened = id;
  ui.openDrawer((el, d) => {
    d.ctx = () => F.ctx();
    const draw = () => {
      const c = store.get('contacts', id);
      if (!c) return ui.closeDrawer();
      const ctx = d.ctx();
      const l = calc.contactLinks(ctx.st, ctx.ledger, c);
      el.innerHTML = `<div class="dh">${ui.icon('users')}<input class="title-in" value="${esc(c.name)}" aria-label="Nome" data-name><span class="saved" data-saved></span>
        <button class="btn icon ghost" data-act="del" aria-label="Elimina contatto">${ui.icon('trash')}</button><button class="btn icon ghost" data-act="close" aria-label="Chiudi">${ui.icon('x')}</button></div>
        <div class="tabs" role="tablist">${[
          ['scheda', 'Scheda'],
          ['relazione', `Progetti e opportunità (${l.projects.length + l.opps.length})`],
          ['storia', `Cronologia (${(c.log || []).length})`],
        ]
          .map(([k, lb]) => `<button role="tab" data-tab="${k}" class="${tab === k ? 'on' : ''}" aria-selected="${tab === k}">${lb}</button>`)
          .join('')}</div><div class="db" data-body></div>`;
      const b = el.querySelector('[data-body]');
      const stats = `<div class="mstats"><div class="mstat"><span>Ultimo contatto</span><b>${c.lastContact ? fmtDateShort(c.lastContact) : '—'}</b></div><div class="mstat"><span>Prossimo follow-up</span><b class="${c.nextFollow && c.nextFollow < today() ? 'late-t' : ''}">${c.nextFollow ? fmtDateShort(c.nextFollow) : '—'}</b></div><div class="mstat"><span>Incassato</span><b>${fmtEur0(l.incassato)}</b><small>${l.crediti ? 'da incassare ' + fmtEur0(l.crediti) : ''}</small></div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px"><button class="btn primary sm" data-act="log">${ui.icon('ok')}Registra un contatto</button>${c.phone ? `<a class="btn sm" href="tel:${esc(c.phone.replace(/\s/g, ''))}">Chiama ${esc(c.phone)}</a>` : ''}${c.email ? `<a class="btn sm" href="mailto:${esc(c.email)}">Scrivi a ${esc(c.email)}</a>` : ''}${U.safeUrl(c.web) ? `<a class="btn sm" href="${esc(U.safeUrl(c.web))}" target="_blank" rel="noopener">Sito</a>` : ''}</div>`;
      if (tab === 'scheda') {
        const isPerson = (x) => (x.kind || (['privato', 'candidato', 'professionista'].includes(x.type) ? 'persona' : 'organizzazione')) === 'persona';
        const orgs = Object.values(ctx.st.contacts).filter((x) => x.id !== id && !isPerson(x) && !x.demo).sort((a, b2) => a.name.localeCompare(b2.name, 'it'));
        const people = Object.values(ctx.st.contacts).filter((x) => x.org === id);
        b.innerHTML = `${stats}<form class="fgrid" data-form>${ui.fSelect('type', 'Tipologia', c.type, U.CONTACT_TYPES.map((x) => [x.id, x.name]))}${ui.fSelect('kind', 'È una', isPerson(c) ? 'persona' : 'organizzazione', U.CONTACT_KINDS.map((x) => [x.id, x.name]))}
          ${isPerson(c) ? ui.fSelect('org', 'Lavora per', c.org || '', [['', '—'], ...orgs.map((x) => [x.id, x.name])]) : ''}${ui.fText('ref', 'Referente', c.ref)}${ui.fText('phone', 'Telefono', c.phone, { type: 'tel' })}${ui.fText('email', 'Email', c.email, { type: 'email' })}${ui.fText('web', 'Sito web', c.web, { ph: 'https://' })}${ui.fText('linkedin', 'LinkedIn', c.linkedin, { ph: 'https://www.linkedin.com/in/…' })}${ui.fText('vat', 'P.IVA o codice fiscale', c.vat)}${ui.fText('geo', 'Area geografica', c.geo)}${ui.fText('tags', 'Etichette', (c.tags || []).join(', '), { ph: 'Separate da virgola' })}${ui.fDate('lastContact', 'Ultimo contatto', c.lastContact)}${ui.fDate('nextFollow', 'Prossimo follow-up', c.nextFollow)}
          <div class="field full"><span>Aree di attività</span><div style="display:flex;gap:16px;flex-wrap:wrap">${U.AREA_IDS.map((a) => `<label class="check"><input type="checkbox" name="area_${a}" data-t="bool" ${(c.areas || []).includes(a) ? 'checked' : ''}><i class="dot ${a}"></i><span>${esc(AREAS[a].name)}</span></label>`).join('')}</div></div>
          ${ui.fTextarea('notes', 'Note', c.notes, { rows: 4 })}</form>${people.length ? `<div class="section-title">Persone di ${esc(c.name)}</div><div class="tasks">${people.map((x) => `<button class="task" data-person="${x.id}" style="border:0;background:none;width:100%;text-align:left;cursor:pointer;grid-template-columns:16px minmax(0,1fr)">${ui.icon('users', 'faint')}<span class="tt"><span>${esc(x.name)}</span><span class="meta"><span>${esc([x.ref, x.email || x.phone].filter(Boolean).join(' · '))}</span></span></span></button>`).join('')}</div>` : ''}${c.src === 'atlas' ? '<p class="small faint">Creato da una proposta di ATLAS.</p>' : ''}`;
        ui.autosave(
          b.querySelector('[data-form]'),
          (v) => {
            const areas = U.AREA_IDS.filter((a) => v['area_' + a]);
            for (const a of U.AREA_IDS) delete v['area_' + a];
            const tags = String(v.tags || '').split(',').map((x) => x.trim()).filter(Boolean);
            const kindChanged = v.kind !== (isPerson(store.get('contacts', id)) ? 'persona' : 'organizzazione');
            d.silent = true;
            store.patch('contacts', id, { ...v, tags, areas });
            if (kindChanged) setTimeout(draw, 0);
          },
          el.querySelector('[data-saved]')
        );
      } else if (tab === 'relazione') {
        b.innerHTML = `${stats}<div class="section-title">Progetti</div>${
          l.projects.length
            ? `<div class="tasks">${l.projects.map((p) => `<button class="task" data-p="${p.id}" style="border:0;background:none;width:100%;text-align:left;cursor:pointer;grid-template-columns:16px minmax(0,1fr) auto"><i class="dot ${p.area}"></i><span class="tt"><span>${esc(p.name)}</span><span class="meta"><span>${esc(U.statusName(U.PROJECT_STATUS, p.status))}</span></span></span><span class="num small">${fmtEur0(p.fee)}</span></button>`).join('')}</div>`
            : '<div class="empty small">Nessun progetto. I progetti si collegano quando il cliente ha lo stesso nome.</div>'
        }
          <div class="section-title">Opportunità</div>${
            l.opps.length
              ? `<div class="tasks">${l.opps.map((o) => `<button class="task" data-o="${o.id}" style="border:0;background:none;width:100%;text-align:left;cursor:pointer;grid-template-columns:16px minmax(0,1fr) auto"><i class="dot ${o.area || ''}"></i><span class="tt"><span>${esc(o.name)}</span><span class="meta"><span>${esc(U.statusName(U.OPP_STAGES, o.stage))}</span></span></span><span class="num small">${fmtEur0(o.amount)}</span></button>`).join('')}</div>`
              : '<div class="empty small">Nessuna opportunità.</div>'
          }
          <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn sm" data-act="newopp">${ui.icon('plus')}Opportunità con ${esc(c.name)}</button></div>`;
      } else {
        const log = (c.log || []).slice().sort((a, b2) => b2.d.localeCompare(a.d));
        b.innerHTML = `${stats}${log.length ? `<div class="log">${log.map((x) => `<div class="le note"><small>${fmtDate(x.d)} · ${esc(U.CHANNELS.find(([k]) => k === x.k)?.[1] || x.k)}${x.src === 'atlas' ? ' · da ATLAS' : ''}${x.opp && ctx.st.opps[x.opp] ? ' · ' + esc(ctx.st.opps[x.opp].name) : ''} · <button class="btn sm ghost" style="height:auto;padding:0 4px" data-dellog="${esc(x.id)}">elimina</button></small>${esc(x.t || '').replace(/\n/g, '<br>') || '<span class="faint">senza note</span>'}</div>`).join('')}</div>` : '<div class="empty small">Nessun contatto registrato. Usa “Registra un contatto”.</div>'}`;
      }
      el.querySelectorAll('[data-tab]').forEach((x) => x.addEventListener('click', () => ((tab = x.dataset.tab), draw())));
      el.querySelector('[data-act=close]').onclick = ui.closeDrawer;
      el.querySelector('[data-act=log]')?.addEventListener('click', () => logContact(id));
      el.querySelector('[data-act=newopp]')?.addEventListener('click', () => F.ctx().newOpp({ contact: id, ente: c.name, area: (c.areas || [])[0] || '' }));
      el.querySelectorAll('[data-person]').forEach((x) => x.addEventListener('click', () => openContact(x.dataset.person)));
      el.querySelectorAll('[data-p]').forEach((x) => x.addEventListener('click', () => F.ctx().openProject(x.dataset.p, 'panoramica')));
      el.querySelectorAll('[data-o]').forEach((x) => x.addEventListener('click', () => F.ctx().openOpp(x.dataset.o)));
      el.querySelectorAll('[data-dellog]').forEach((x) =>
        x.addEventListener('click', () => store.patch('contacts', id, { log: (store.get('contacts', id).log || []).filter((z) => z.id !== x.dataset.dellog) }))
      );
      el.querySelector('[data-act=del]').onclick = async () => {
        if (await ui.confirmDialog({ title: `Eliminare ${c.name}?`, text: 'Progetti e opportunità collegati restano.', ok: 'Elimina' })) {
          ui.closeDrawer();
          store.remove('contacts', id);
        }
      };
      const nm = el.querySelector('[data-name]');
      nm.addEventListener(
        'input',
        U.debounce(() => {
          if (!nm.value.trim()) return;
          d.silent = true;
          store.patch('contacts', id, { name: nm.value.trim() });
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
