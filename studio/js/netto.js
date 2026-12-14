// Lettura dei dati economici P.IVA da Netto Pro (vault sincronizzato o file di backup).
// Il gestionale legge soltanto: non scrive mai nei dati di Netto.
import { norm, round2 } from './util.js';

export const NETTO_APP = 'sal-life-partita_iva';

// Riconosce sia il backup esportato da Netto sia il contenuto del vault
export function isNettoPayload(obj) {
  return !!obj && obj.app === 'sal-life' && obj.data && typeof obj.data === 'object';
}

export function extract(payload) {
  if (!isNettoPayload(payload)) throw new Error('File di Netto non riconosciuto');
  const d = payload.data;
  const accounts = new Map((d.accounts || []).map((a) => [a.id, a]));
  const cats = new Map((d.categories || []).map((c) => [c.id, c.name || c.label || c.id]));
  const items = [];

  for (const inv of d.invoices || []) {
    if (inv.demo) continue;
    const amount = round2(Math.abs(Number(inv.amount) || 0));
    if (!amount) continue;
    items.push({
      nid: 'inv-' + inv.id,
      kind: 'fattura',
      date: (inv.issueDate || inv.dueDate || '').slice(0, 10),
      amount,
      client: inv.client || '',
      number: inv.number || '',
      due: (inv.dueDate || '').slice(0, 10),
      paid: inv.status === 'incassata' ? (inv.paidDate || inv.dueDate || '').slice(0, 10) : '',
      label: `Fattura ${inv.number || ''} ${inv.client || ''}`.replace(/\s+/g, ' ').trim(),
    });
  }

  for (const t of d.transactions || []) {
    if (t.demo) continue;
    const acc = accounts.get(t.accountId);
    const scope = t.scope || acc?.scope;
    if (scope !== 'professionale') continue;
    const amount = round2(Math.abs(Number(t.amount) || 0));
    if (!amount || !t.date) continue;
    const catName = cats.get(t.categoryId) || t.categoryId || '';
    const text = `${t.merchant || ''} ${t.description || ''} ${catName}`;
    let kind = null;
    if (t.kind === 'entrata') kind = 'incasso';
    else if (t.kind === 'inarcassa') kind = 'fiscale';
    else if (t.kind === 'spesa') kind = t.categoryId === 'tasse' || /inarcassa|\bf24\b|agenzia (delle )?entrate|\binps\b/i.test(text) ? 'fiscale' : 'spesa';
    if (!kind) continue; // giroconti, rimborsi e collegamenti non sono ricavi né costi
    items.push({
      nid: 'tx-' + t.id,
      kind,
      date: t.date.slice(0, 10),
      amount,
      client: t.merchant || '',
      label: (t.merchant || t.description || catName || 'Movimento').trim(),
      desc: t.description || '',
      cat: kind === 'fiscale' ? (/inarcassa/i.test(text) ? 'Contributi Inarcassa' : 'Tasse e imposte') : catName,
      account: acc?.name || '',
    });
  }

  // Un incasso registrato da "Segna come incassata" eredita l'abbinamento della sua fattura
  const invByKey = new Map(items.filter((i) => i.kind === 'fattura').map((i) => [norm(`${i.number} ${i.client}`), i.nid]));
  for (const it of items) {
    if (it.kind !== 'incasso') continue;
    const m = /incasso fattura (.+)$/i.exec(it.desc || '');
    if (m && invByKey.has(norm(m[1]))) it.invoice = invByKey.get(norm(m[1]));
  }

  return {
    items,
    piva: d.settings?.piva || null,
    exportedAt: payload.exportedAt || null,
  };
}

// Abbinamento a progetto/area: scelta esplicita → fattura collegata → regola del cliente
export function assignment(item, st) {
  const link = st.links[item.nid];
  if (link) return { project: link.project || '', area: link.area || '', ignore: !!link.ignore, how: 'manuale' };
  if (item.invoice && st.links[item.invoice]) {
    const l = st.links[item.invoice];
    return { project: l.project || '', area: l.area || '', ignore: !!l.ignore, how: 'fattura' };
  }
  const rule = item.client ? st.settings.clientRules?.[norm(item.client)] : null;
  if (rule) return { project: rule.project || '', area: rule.area || '', ignore: false, how: 'regola' };
  return { project: '', area: '', ignore: false, how: '' };
}
