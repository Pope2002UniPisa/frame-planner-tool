/**
 * agent-action — esegue un'azione proposta da Silvia DOPO la conferma dell'utente.
 *
 * - Utente dal token, client con i SUOI permessi (RLS): niente chiave di servizio.
 * - Solo gli strumenti di scrittura definiti in _shared/silviaTools.ts.
 * - Ogni tentativo (riuscito o no) viene registrato in agent_actions.
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { requireUser } from "../_shared/auth.ts";
import { executeWrite, toolKind } from "../_shared/silviaTools.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Compatibilità con app installate ancora sulla versione precedente della chat.
function legacy(type: string, d: Record<string, unknown>): { name: string; input: Record<string, unknown> } {
  if (type === 'create_appointment') return { name: 'crea_appuntamento', input: { titolo: d.title, data: d.date, ora: d.time, tipo: d.type, luogo: d.location } };
  if (type === 'update_status') return { name: 'aggiorna_stato_misurazione', input: { id_misurazione: d.measurementId, nuovo_stato: d.newStatus } };
  if (type === 'send_notification') return { name: 'crea_promemoria', input: { titolo: d.title, testo: d.body } };
  return { name: type, input: d };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  const json = (body: object, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  const auth = await requireUser(req);
  if (!auth) return json({ error: 'Non autorizzato' }, 401);
  const { db, user } = auth;

  let name = '', input: Record<string, unknown> = {};
  try {
    const { action } = await req.json() as { action?: { type: string; data?: Record<string, unknown> } };
    if (!action?.type) return json({ error: 'action obbligatoria' }, 400);
    ({ name, input } = legacy(action.type, action.data ?? {}));
    if (toolKind(name) !== 'write') return json({ error: 'Azione non consentita' }, 400);

    const message = await executeWrite(db, user.id, name, input);
    await db.from('agent_actions').insert({ user_id: user.id, source: 'chat', tool: name, input, status: 'ok', result: message });
    return json({ ok: true, message: `✅ ${message}` });
  } catch (err) {
    const msg = (err as { message?: string })?.message ?? String(err);
    if (name) await db.from('agent_actions').insert({ user_id: user.id, source: 'chat', tool: name, input, status: 'errore', result: msg });
    console.error('[agent-action]', msg);
    return json({ error: msg }, 400);
  }
});
