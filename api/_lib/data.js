import { HttpError, isMissingTable } from './supabase.js';

export const MONTHLY_GOAL_DEFAULT = 6000;
const TIME_ZONE = 'Europe/Rome';
const PAGE = 1000;
const MAX_ROWS = 10000;

const round = (n) => Math.round(Number(n || 0) * 100) / 100;
const num = (n) => Number(n || 0);

export function todayRome() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function monthBounds(month) {
  const ym = month || todayRome().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) throw new HttpError(400, 'Mese non valido (usa AAAA-MM).');
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { month: ym, from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}`, daysInMonth: last };
}

function previousMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

async function fetchAll(buildQuery) {
  const rows = [];
  for (let start = 0; start < MAX_ROWS; start += PAGE) {
    const { data, error } = await buildQuery().range(start, start + PAGE - 1);
    if (error) throw new Error(`Lettura Supabase non riuscita: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

export function getMovements(db, { from, to, type } = {}) {
  return fetchAll(() => {
    let q = db.from('movements').select('id,type,date,product,cost,amount,notes,created_at');
    if (from) q = q.gte('date', from);
    if (to) q = q.lte('date', to);
    if (type) q = q.eq('type', type);
    return q.order('date', { ascending: false }).order('created_at', { ascending: false });
  });
}

export function getExpenses(db, { from, to } = {}) {
  return fetchAll(() => {
    let q = db.from('expenses').select('id,date,category,description,amount,created_at');
    if (from) q = q.gte('date', from);
    if (to) q = q.lte('date', to);
    return q.order('date', { ascending: false }).order('created_at', { ascending: false });
  });
}

export function getInventory(db) {
  return fetchAll(() => db.from('inventory').select('id,product,quantity,unit_cost,expected_price,created_at').order('created_at', { ascending: false }));
}

function summarize(movements, expenses) {
  const sales = movements.filter((m) => m.type === 'sale');
  const purchases = movements.filter((m) => m.type === 'purchase');
  const salesTotal = sales.reduce((s, x) => s + num(x.amount), 0);
  const costOfSales = sales.reduce((s, x) => s + num(x.cost), 0);
  const grossMargin = salesTotal - costOfSales;
  const expensesTotal = expenses.reduce((s, x) => s + num(x.amount), 0);
  const byCategory = {};
  for (const e of expenses) byCategory[e.category || 'Altro'] = round((byCategory[e.category || 'Altro'] || 0) + num(e.amount));
  return {
    vendite: { numero: sales.length, totale_incassato: round(salesTotal), costo_merce_venduta: round(costOfSales), scontrino_medio: sales.length ? round(salesTotal / sales.length) : 0 },
    margine_lordo: round(grossMargin),
    margine_percentuale: salesTotal ? round((grossMargin / salesTotal) * 100) : 0,
    acquisti: { numero: purchases.length, totale: round(purchases.reduce((s, x) => s + num(x.amount), 0)) },
    spese: { numero: expenses.length, totale: round(expensesTotal), per_categoria: byCategory },
    risultato_gestionale_indicativo: round(grossMargin - expensesTotal),
    migliori_vendite_per_margine: sales
      .map((x) => ({ data: x.date, prodotto: x.product, incasso: round(x.amount), costo: round(x.cost), margine: round(num(x.amount) - num(x.cost)) }))
      .sort((a, b) => b.margine - a.margine)
      .slice(0, 5),
  };
}

export async function periodSummary(db, { from, to }) {
  const [movements, expenses] = await Promise.all([getMovements(db, { from, to }), getExpenses(db, { from, to })]);
  return { periodo: { dal: from, al: to }, ...summarize(movements, expenses), nota: 'Margine e risultato sono dati gestionali indicativi, non utile netto o risultato fiscale.' };
}

export async function monthSummary(db, month) {
  const b = monthBounds(month);
  const prev = monthBounds(previousMonth(b.month));
  const [current, previous] = await Promise.all([periodSummary(db, b), periodSummary(db, prev)]);
  const today = todayRome();
  const isCurrent = today.slice(0, 7) === b.month;
  const elapsedDays = isCurrent ? Number(today.slice(8, 10)) : b.daysInMonth;
  const projection = isCurrent && elapsedDays > 0
    ? { giorni_trascorsi: elapsedDays, giorni_nel_mese: b.daysInMonth, proiezione_margine_lordo_fine_mese: round((current.margine_lordo / elapsedDays) * b.daysInMonth), proiezione_risultato_fine_mese: round((current.risultato_gestionale_indicativo / elapsedDays) * b.daysInMonth), metodo: 'media giornaliera finora × giorni del mese' }
    : null;
  return {
    mese: b.month,
    ...current,
    proiezione: projection,
    confronto_mese_precedente: {
      mese: prev.month,
      vendite_totale: previous.vendite.totale_incassato,
      margine_lordo: previous.margine_lordo,
      spese_totale: previous.spese.totale,
      risultato_gestionale_indicativo: previous.risultato_gestionale_indicativo,
    },
  };
}

function rowMatchesMonth(row, ym) {
  const [y, m] = ym.split('-').map(Number);
  for (const key of ['month', 'period', 'target_month', 'mese', 'periodo', 'month_start', 'start_date', 'date']) {
    const v = row[key];
    if (typeof v === 'string' && v.slice(0, 7) === ym) return true;
    if (typeof v === 'number' && 'year' in row && Number(row.year) === y && v === m) return true;
  }
  if ('year' in row && 'month' in row && Number(row.year) === y && Number(row.month) === m) return true;
  return false;
}

export async function monthlyGoal(db, month) {
  const b = monthBounds(month);
  const summary = await monthSummary(db, b.month);
  let target = null;
  let sourceNote;

  const { data, error } = await db.from('monthly_targets').select('*').limit(200);
  if (error && !isMissingTable(error)) {
    sourceNote = `Tabella monthly_targets non leggibile: ${error.message}`;
  } else if (error) {
    sourceNote = 'Tabella monthly_targets non ancora presente su Supabase.';
  } else {
    const row = (data || []).find((r) => rowMatchesMonth(r, b.month));
    if (row) {
      target = { obiettivo: round(row.target_amount), raggiunto: round(row.achieved_amount), fonte: 'tabella monthly_targets' };
    } else {
      sourceNote = `Nessuna riga in monthly_targets per ${b.month}.`;
    }
  }

  const goal = target?.obiettivo || MONTHLY_GOAL_DEFAULT;
  const achieved = target ? target.raggiunto : null;
  const today = todayRome();
  const isCurrent = today.slice(0, 7) === b.month;
  const daysLeft = isCurrent ? b.daysInMonth - Number(today.slice(8, 10)) + 1 : 0;
  const reference = achieved ?? summary.risultato_gestionale_indicativo;
  const remaining = round(Math.max(goal - reference, 0));

  return {
    mese: b.month,
    obiettivo_utile: goal,
    obiettivo_fonte: target ? 'monthly_targets.target_amount' : `valore predefinito del gestionale (${MONTHLY_GOAL_DEFAULT} €)`,
    raggiunto_da_tabella: achieved,
    calcolato_dai_movimenti: {
      margine_lordo: summary.margine_lordo,
      spese: summary.spese.totale,
      risultato_gestionale_indicativo: summary.risultato_gestionale_indicativo,
    },
    valore_usato_per_avanzamento: achieved !== null ? 'raggiunto_da_tabella' : 'calcolato_dai_movimenti.risultato_gestionale_indicativo',
    percentuale_raggiunta: goal ? round((reference / goal) * 100) : 0,
    mancante: remaining,
    giorni_rimanenti_incluso_oggi: daysLeft,
    necessario_al_giorno: daysLeft > 0 ? round(remaining / daysLeft) : null,
    proiezione: summary.proiezione,
    nota: sourceNote || null,
  };
}

export async function inventorySummary(db, search) {
  let items = await getInventory(db);
  if (search) {
    const s = search.toLowerCase();
    items = items.filter((i) => (i.product || '').toLowerCase().includes(s));
  }
  const available = items.filter((i) => num(i.quantity) > 0);
  const costValue = available.reduce((s, i) => s + num(i.quantity) * num(i.unit_cost), 0);
  const expectedValue = available.reduce((s, i) => s + num(i.quantity) * num(i.expected_price), 0);
  return {
    articoli_registrati: items.length,
    articoli_disponibili: available.length,
    pezzi_totali: available.reduce((s, i) => s + num(i.quantity), 0),
    valore_a_costo: round(costValue),
    valore_prezzo_previsto: round(expectedValue),
    margine_potenziale: round(expectedValue - costValue),
    articoli: items.slice(0, 60).map((i) => ({
      prodotto: i.product,
      quantita: num(i.quantity),
      costo_unitario: round(i.unit_cost),
      prezzo_previsto: round(i.expected_price),
      margine_potenziale_unitario: num(i.expected_price) > 0 ? round(num(i.expected_price) - num(i.unit_cost)) : null,
      caricato_il: (i.created_at || '').slice(0, 10),
    })),
    troncato: items.length > 60,
  };
}
