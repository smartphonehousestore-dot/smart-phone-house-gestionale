import { z } from 'zod';
import { requireAdmin, json, errorResponse, HttpError, isMissingTable } from '../_lib/supabase.js';

const idSchema = z.string().uuid();

function tablesMissing() {
  return new HttpError(503, 'Tabelle dell’assistente non ancora create su Supabase: esegui supabase/assistant.sql nel SQL Editor.');
}

export async function GET(request) {
  try {
    const { db } = await requireAdmin(request);
    const id = new URL(request.url).searchParams.get('id');

    if (!id) {
      const { data, error } = await db.from('assistant_conversations').select('id,title,created_at,updated_at').order('updated_at', { ascending: false }).limit(50);
      if (isMissingTable(error)) throw tablesMissing();
      if (error) throw error;
      return json({ conversations: data || [] });
    }

    if (!idSchema.safeParse(id).success) throw new HttpError(400, 'Conversazione non valida.');
    const [conv, msgs, acts] = await Promise.all([
      db.from('assistant_conversations').select('id,title,created_at,updated_at').eq('id', id).maybeSingle(),
      db.from('assistant_messages').select('id,role,content,created_at').eq('conversation_id', id).order('created_at', { ascending: true }).limit(500),
      db.from('assistant_actions').select('id,message_id,kind,payload,status,result_table,error,created_at,decided_at').eq('conversation_id', id).order('created_at', { ascending: true }),
    ]);
    for (const r of [conv, msgs, acts]) {
      if (isMissingTable(r.error)) throw tablesMissing();
      if (r.error) throw r.error;
    }
    if (!conv.data) throw new HttpError(404, 'Conversazione non trovata.');

    const byMessage = new Map();
    for (const a of acts.data || []) byMessage.set(a.message_id, [...(byMessage.get(a.message_id) || []), a]);
    const messages = (msgs.data || []).map((m) => ({ ...m, actions: byMessage.get(m.id) || [] }));
    return json({ conversation: conv.data, messages });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(request) {
  try {
    const { db } = await requireAdmin(request);
    const id = new URL(request.url).searchParams.get('id');
    if (!idSchema.safeParse(id).success) throw new HttpError(400, 'Conversazione non valida.');
    const { data, error } = await db.from('assistant_conversations').delete().eq('id', id).select('id');
    if (error) throw error;
    if (!data?.length) throw new HttpError(404, 'Conversazione non trovata.');
    return json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
