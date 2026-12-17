import { z } from 'zod';
import { requireAdmin, readJson, json, errorResponse, HttpError } from '../_lib/supabase.js';
import { confirmAction, cancelAction } from '../_lib/actions.js';

const bodySchema = z.object({
  actionId: z.string().uuid(),
  decision: z.enum(['confirm', 'cancel']),
}).strict();

export async function POST(request) {
  try {
    const { db, user } = await requireAdmin(request);
    const parsed = bodySchema.safeParse(await readJson(request));
    if (!parsed.success) throw new HttpError(400, 'Richiesta non valida.');
    const { actionId, decision } = parsed.data;
    const action = decision === 'confirm'
      ? await confirmAction(db, { actionId, userId: user.id })
      : await cancelAction(db, { actionId });
    return json({ action });
  } catch (err) {
    return errorResponse(err);
  }
}
