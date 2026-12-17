import { z } from 'zod';
import { HttpError } from './supabase.js';

export const EXPENSE_CATEGORIES = ['Affitto negozio', 'Utenze', 'Personale', 'Trasporti', 'Commercialista', 'Software e servizi', 'Altro'];

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data nel formato AAAA-MM-GG').refine((d) => !Number.isNaN(Date.parse(d)), 'Data non valida');
const euro = z.number().finite().min(0).max(1_000_000).transform((n) => Math.round(n * 100) / 100);
const text = (max) => z.string().trim().min(1).max(max);
const notes = z.string().trim().max(500).optional().default('');

export const draftSchemas = {
  sale: z.object({ date: isoDate, product: text(200), amount: euro, cost: euro, notes }).strict(),
  purchase: z.object({ date: isoDate, product: text(200), amount: euro, notes }).strict(),
  expense: z.object({ date: isoDate, category: z.enum(EXPENSE_CATEGORIES), description: text(200), amount: euro }).strict(),
  inventory_add: z.object({ product: text(200), quantity: z.number().int().min(1).max(10_000), unit_cost: euro, expected_price: euro.optional().default(0) }).strict(),
};

export const KIND_LABEL = { sale: 'Vendita', purchase: 'Acquisto merce', expense: 'Spesa', inventory_add: 'Carico magazzino' };

export async function createPendingAction(db, { userId, conversationId, kind, payload }) {
  const parsed = draftSchemas[kind].parse(payload);
  const { data, error } = await db
    .from('assistant_actions')
    .insert({ user_id: userId, conversation_id: conversationId, kind, payload: parsed, status: 'pending' })
    .select('id,kind,payload,status,created_at')
    .single();
  if (error) throw new Error(`Impossibile preparare l'anteprima: ${error.message}`);
  return data;
}

function buildRow(kind, p, userId) {
  const tag = 'Registrato tramite Assistente Smart Phone House';
  switch (kind) {
    case 'sale':
      return ['movements', { type: 'sale', date: p.date, product: p.product, cost: p.cost, amount: p.amount, notes: p.notes ? `${p.notes} · ${tag}` : tag, user_id: userId }];
    case 'purchase':
      return ['movements', { type: 'purchase', date: p.date, product: p.product, cost: p.amount, amount: p.amount, notes: p.notes ? `${p.notes} · ${tag}` : tag, user_id: userId }];
    case 'expense':
      return ['expenses', { date: p.date, category: p.category, description: p.description, amount: p.amount, user_id: userId }];
    case 'inventory_add':
      return ['inventory', { product: p.product, quantity: p.quantity, unit_cost: p.unit_cost, expected_price: p.expected_price, user_id: userId }];
    default:
      throw new HttpError(400, 'Tipo di operazione non supportato.');
  }
}

/** Esegue un'operazione solo se ancora in attesa: il passaggio pending→processing impedisce doppi salvataggi. */
export async function confirmAction(db, { actionId, userId }) {
  const { data: claimed, error: claimError } = await db
    .from('assistant_actions')
    .update({ status: 'processing' })
    .eq('id', actionId)
    .eq('status', 'pending')
    .select('id,kind,payload')
    .maybeSingle();
  if (claimError) throw new Error(claimError.message);
  if (!claimed) throw new HttpError(409, 'Questa operazione è già stata gestita o non esiste più.');

  try {
    const payload = draftSchemas[claimed.kind].parse(claimed.payload);
    const [table, row] = buildRow(claimed.kind, payload, userId);
    const { data: inserted, error } = await db.from(table).insert(row).select('id').single();
    if (error) throw new Error(error.message);
    const { data: done } = await db
      .from('assistant_actions')
      .update({ status: 'confirmed', result_table: table, result_id: inserted.id, decided_at: new Date().toISOString(), error: null })
      .eq('id', actionId)
      .select('id,kind,payload,status,result_table,error,created_at,decided_at')
      .single();
    return done;
  } catch (err) {
    await db.from('assistant_actions').update({ status: 'pending', error: String(err.message || err).slice(0, 300) }).eq('id', actionId);
    throw new HttpError(422, `Salvataggio non riuscito: ${err.message || 'errore sconosciuto'}`);
  }
}

export async function cancelAction(db, { actionId }) {
  const { data, error } = await db
    .from('assistant_actions')
    .update({ status: 'cancelled', decided_at: new Date().toISOString() })
    .eq('id', actionId)
    .eq('status', 'pending')
    .select('id,kind,payload,status,result_table,error,created_at,decided_at')
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new HttpError(409, 'Questa operazione è già stata gestita o non esiste più.');
  return data;
}
