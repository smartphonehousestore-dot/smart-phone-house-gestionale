import { createClient } from '@supabase/supabase-js';

// Valori pubblici (gli stessi di config.js): la chiave "publishable" è pensata per il client
// e non concede accesso ai dati senza una sessione valida, grazie alle policy RLS.
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://okuaxugeucdgwuieiglb.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_jK1ptChv5jvLpMvDqevmpQ_yc8MVmyO';
const ADMIN_EMAIL = 'smartphonehousestore@gmail.com';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export function errorResponse(err) {
  if (err instanceof HttpError) return json({ error: err.message }, err.status);
  console.error('[assistant] errore interno:', err);
  return json({ error: 'Errore interno del server. Riprova tra poco.' }, 500);
}

/**
 * Verifica il token di sessione Supabase dell'amministratore e restituisce un client
 * che agisce con i suoi permessi: ogni lettura/scrittura passa dalle policy RLS.
 */
export async function requireAdmin(request) {
  const header = request.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new HttpError(401, 'Sessione mancante: accedi al gestionale.');

  const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) throw new HttpError(401, 'Sessione scaduta: accedi di nuovo.');
  if ((data.user.email || '').toLowerCase() !== ADMIN_EMAIL) throw new HttpError(403, 'Account non autorizzato.');

  return { db, user: data.user };
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, 'Richiesta non valida.');
  }
}

export function isMissingTable(error) {
  return Boolean(error) && (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|could not find the table/i.test(error.message || ''));
}
