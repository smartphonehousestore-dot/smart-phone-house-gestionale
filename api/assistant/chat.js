import { z } from 'zod';
import { requireAdmin, readJson, json, errorResponse, HttpError, isMissingTable } from '../_lib/supabase.js';
import { runAssistant } from '../_lib/agent.js';
import { KIND_LABEL } from '../_lib/actions.js';

const bodySchema = z.object({
  conversationId: z.string().uuid().nullish(),
  message: z.string().trim().min(1, 'Scrivi un messaggio.').max(2000, 'Messaggio troppo lungo (max 2000 caratteri).'),
}).strict();

const HISTORY_LIMIT = 30;

function describeActions(actions) {
  if (!actions.length) return '';
  const status = { pending: 'in attesa di conferma', processing: 'in salvataggio', confirmed: 'CONFERMATA E SALVATA', cancelled: 'ANNULLATA', failed: 'non riuscita' };
  return '\n\n[Anteprime preparate in questo messaggio: ' + actions.map((a) => `${KIND_LABEL[a.kind]} ${JSON.stringify(a.payload)} → ${status[a.status] || a.status}`).join('; ') + ']';
}

async function ensureConversation(db, userId, conversationId, firstMessage) {
  if (conversationId) {
    const { data, error } = await db.from('assistant_conversations').select('id').eq('id', conversationId).maybeSingle();
    if (error) throw error;
    if (!data) throw new HttpError(404, 'Conversazione non trovata.');
    return data.id;
  }
  const title = firstMessage.replace(/\s+/g, ' ').slice(0, 70);
  const { data, error } = await db.from('assistant_conversations').insert({ user_id: userId, title }).select('id').single();
  if (error) throw error;
  return data.id;
}

async function loadHistory(db, conversationId) {
  const [{ data: messages, error }, { data: actions, error: aError }] = await Promise.all([
    db.from('assistant_messages').select('id,role,content,created_at').eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(HISTORY_LIMIT),
    db.from('assistant_actions').select('message_id,kind,payload,status').eq('conversation_id', conversationId),
  ]);
  if (error) throw error;
  if (aError) throw aError;
  const byMessage = new Map();
  for (const a of actions || []) {
    if (!a.message_id) continue;
    byMessage.set(a.message_id, [...(byMessage.get(a.message_id) || []), a]);
  }
  return (messages || [])
    .reverse()
    .map((m) => ({ role: m.role, content: m.role === 'assistant' ? m.content + describeActions(byMessage.get(m.id) || []) : m.content }));
}

export async function POST(request) {
  try {
    const { db, user } = await requireAdmin(request);
    const parsed = bodySchema.safeParse(await readJson(request));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message || 'Richiesta non valida.');
    const { message } = parsed.data;

    let conversationId;
    try {
      conversationId = await ensureConversation(db, user.id, parsed.data.conversationId, message);
    } catch (err) {
      if (isMissingTable(err)) throw new HttpError(503, 'Tabelle dell’assistente non ancora create su Supabase: esegui supabase/assistant.sql nel SQL Editor.');
      throw err;
    }

    const { error: userMsgError } = await db.from('assistant_messages').insert({ conversation_id: conversationId, user_id: user.id, role: 'user', content: message });
    if (userMsgError) throw userMsgError;

    const history = await loadHistory(db, conversationId);
    let reply;
    try {
      reply = await runAssistant({ db, userId: user.id, conversationId, history });
    } catch (err) {
      console.error('[assistant] errore AI Gateway:', err?.message);
      const notActive = err?.statusCode === 403 || /customer_verification_required|credit card/i.test(String(err?.message));
      throw new HttpError(503, notActive
        ? 'Servizio AI non ancora attivo: abilita il Vercel AI Gateway del team (Vercel › AI Gateway) e riprova.'
        : 'Assistente AI momentaneamente non disponibile. Nessun dato è stato modificato: riprova tra poco.');
    }
    const { text, drafts } = reply;

    const { data: saved, error: botError } = await db
      .from('assistant_messages')
      .insert({ conversation_id: conversationId, user_id: user.id, role: 'assistant', content: text })
      .select('id,role,content,created_at')
      .single();
    if (botError) throw botError;

    if (drafts.length) {
      await db.from('assistant_actions').update({ message_id: saved.id }).in('id', drafts.map((d) => d.id));
    }
    await db.from('assistant_conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversationId);

    return json({ conversationId, message: { ...saved, actions: drafts } });
  } catch (err) {
    return errorResponse(err);
  }
}
