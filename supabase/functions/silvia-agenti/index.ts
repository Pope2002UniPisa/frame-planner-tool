/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * silvia-agenti — agenti programmati (ogni mattina, da GitHub Actions come send-reminders).
 *
 * Per ogni rivenditore, secondo le sue preferenze (agent_settings, default attivi):
 *  1. Riepilogo del mattino → notifica in-app (+ email se richiesto):
 *     appuntamenti di oggi, lead da richiamare, incassi in sospeso.
 *  2. Follow-up lead: i lead aperti fermi da N giorni senza promemoria ricevono
 *     un promemoria di richiamo per oggi (+ nota nello storico del lead).
 *  3. Solleciti incassi: ordini con residuo da più di N giorni finiscono nel
 *     riepilogo (NON si scrive ai clienti finali in automatico).
 * Ogni azione è registrata in agent_actions (source='scheduler').
 * Idempotente nella giornata: se il riepilogo di oggi esiste già, salta.
 *
 * Sicurezza: Authorization: Bearer <CRON_SECRET>. Usa la chiave di servizio
 * (gira senza utente), ma ogni query è filtrata esplicitamente per rivenditore.
 */
// deno-lint-ignore-file no-explicit-any
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET');
const BREVO_API_KEY = Deno.env.get('BREVO_API_KEY');
const FROM_EMAIL = Deno.env.get('NOTIFY_FROM_EMAIL') ?? '2002lavoro@gmail.com';

const OPEN_LEAD = ['nuovo', 'contattato', 'preventivo_inviato', 'in_trattativa'];
const ORDER = ['ordered', 'in_production', 'delivering', 'completed'];

const romeToday = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Rome' })).toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();
const eur = (n: number) => `€${n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const DEFAULTS = { briefing_enabled: true, briefing_email: false, lead_followup_enabled: true, lead_followup_days: 7, payment_reminder_enabled: true, payment_reminder_days: 14 };

async function runForDealer(db: any, userId: string, settings: typeof DEFAULTS, email: string | null, today: string) {
  const log = (tool: string, input: unknown, status: 'ok' | 'errore' | 'saltato', result: string) =>
    db.from('agent_actions').insert({ user_id: userId, source: 'scheduler', tool, input, status, result });

  // Idempotenza: un solo giro al giorno per rivenditore.
  const { data: already } = await db.from('agent_actions').select('id')
    .eq('user_id', userId).eq('source', 'scheduler').eq('tool', 'riepilogo_mattino').gte('created_at', `${today}T00:00:00+00:00`).limit(1);
  if (already?.length) return { skipped: true };

  // 2) Follow-up lead fermi
  const followed: { name: string }[] = [];
  if (settings.lead_followup_enabled) {
    const { data: stale } = await db.from('leads').select('id, name')
      .eq('dealer_id', userId).in('status', OPEN_LEAD).is('next_action_at', null)
      .lt('updated_at', daysAgo(settings.lead_followup_days)).limit(20);
    for (const l of stale ?? []) {
      const at = `${today}T08:00:00Z`; // mattina in Italia (9:00 inverno / 10:00 estate)
      const { error } = await db.from('leads').update({ next_action_at: at }).eq('id', l.id).eq('dealer_id', userId);
      if (!error) {
        await db.from('lead_activities').insert({ lead_id: l.id, dealer_id: userId, created_by: null, type: 'nota', note: `Promemoria automatico: nessun contatto da ${settings.lead_followup_days} giorni` });
        followed.push(l);
      }
      await log('followup_lead', { id_lead: l.id }, error ? 'errore' : 'ok', error ? error.message : `Richiamo impostato per oggi: ${l.name}`);
    }
  }

  // Dati del riepilogo
  const [{ data: appts }, { data: toCall }, { data: orders }] = await Promise.all([
    db.from('appointments').select('title, time, location, type').eq('user_id', userId).eq('date', today).order('time'),
    db.from('leads').select('name, phone, status').eq('dealer_id', userId).in('status', OPEN_LEAD).lte('next_action_at', `${today}T21:59:59Z`).limit(15),
    settings.payment_reminder_enabled
      ? db.from('measurements').select('client_name, estimated_price, amount_paid, created_at').eq('user_id', userId).in('status', ORDER).lt('created_at', daysAgo(settings.payment_reminder_days)).limit(50)
      : Promise.resolve({ data: [] }),
  ]);
  const unpaid = (orders ?? []).map((m: any) => ({ name: m.client_name, due: Math.max(0, Number(m.estimated_price || 0) - Number(m.amount_paid || 0)) })).filter((m: any) => m.due > 0);

  if (!settings.briefing_enabled) return { followed: followed.length };
  if (!appts?.length && !toCall?.length && !unpaid.length) {
    await log('riepilogo_mattino', {}, 'saltato', 'Niente da segnalare oggi');
    return { followed: followed.length, empty: true };
  }

  const lines: string[] = [];
  if (appts?.length) lines.push(`📅 ${appts.length} appuntament${appts.length === 1 ? 'o' : 'i'} oggi: ${appts.map((a: any) => `${a.time ? a.time + ' ' : ''}${a.title}`).join('; ')}`);
  if (toCall?.length) lines.push(`📞 ${toCall.length} lead da richiamare: ${toCall.map((l: any) => l.name).join(', ')}`);
  if (unpaid.length) lines.push(`💶 ${unpaid.length} ordin${unpaid.length === 1 ? 'e' : 'i'} con incasso in sospeso da oltre ${settings.payment_reminder_days} giorni (totale ${eur(unpaid.reduce((s: number, m: any) => s + m.due, 0))})`);
  const body = lines.join('\n');

  await db.from('notifications').insert({ user_id: userId, type: 'info', title: 'Il tuo riepilogo di oggi', body, metadata: { agent: 'riepilogo_mattino', date: today } });
  await log('riepilogo_mattino', { appuntamenti: appts?.length ?? 0, lead: toCall?.length ?? 0, incassi: unpaid.length }, 'ok', body);

  if (settings.briefing_email && email && BREVO_API_KEY) {
    const html = `<div style="font-family:system-ui,sans-serif;max-width:560px"><h2 style="color:#F77114">Buongiorno! Ecco il tuo riepilogo</h2>${lines.map(l => `<p>${esc(l)}</p>`).join('')}<p><a href="https://frame-planner-tool.vercel.app/dashboard">Apri Measure Master</a></p><p style="font-size:11px;color:#999">Puoi disattivare questa email dalle impostazioni degli agenti nel tuo profilo.</p></div>`;
    await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', headers: { 'api-key': BREVO_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sender: { email: FROM_EMAIL, name: 'Silvia — Measure Master' }, to: [{ email }], subject: `Riepilogo di oggi — ${lines.length} cose da sapere`, htmlContent: html }),
    }).catch(() => undefined);
  }
  return { followed: followed.length, briefing: true };
}

serve(async (req) => {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });
  if (!CRON_SECRET || req.headers.get('Authorization') !== `Bearer ${CRON_SECRET}`) return json({ error: 'Non autorizzato' }, 401);

  const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const today = romeToday();
  const [{ data: profiles }, { data: settingsRows }] = await Promise.all([
    db.from('profiles').select('user_id'),
    db.from('agent_settings').select('*'),
  ]);
  const settingsBy = new Map((settingsRows ?? []).map((s: any) => [s.user_id, s]));

  const report: Record<string, unknown> = {};
  for (const p of profiles ?? []) {
    try {
      const s = { ...DEFAULTS, ...(settingsBy.get(p.user_id) ?? {}) };
      let email: string | null = null;
      if (s.briefing_email) {
        const { data } = await db.auth.admin.getUserById(p.user_id);
        email = data.user?.email ?? null;
      }
      report[p.user_id] = await runForDealer(db, p.user_id, s, email, today);
    } catch (e) {
      report[p.user_id] = { error: (e as Error).message };
    }
  }
  return json({ ok: true, date: today, dealers: Object.keys(report).length, report });
});
