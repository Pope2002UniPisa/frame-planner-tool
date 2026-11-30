/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Strumenti di Silvia: UNICA fonte per definizioni, letture ed esecuzioni.
 *
 * Regole di sicurezza:
 *  - tutto gira col client Supabase DELL'UTENTE (RLS): Silvia può vedere e
 *    toccare solo ciò che l'utente stesso può vedere e toccare;
 *  - gli strumenti di LETTURA li esegue subito la chat;
 *  - gli strumenti di SCRITTURA non vengono mai eseguiti dal modello: la chat
 *    restituisce una proposta, l'utente preme "Conferma" e solo allora
 *    l'edge function agent-action la esegue (e la registra in agent_actions).
 */
// deno-lint-ignore-file no-explicit-any
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

type Json = Record<string, unknown>;
export type ToolKind = 'read' | 'write' | 'ui';

export interface ToolDef {
  name: string;
  kind: ToolKind;
  description: string;
  parameters: { type: 'object'; properties: Json; required?: string[]; additionalProperties: false };
}

const MEASUREMENT_STATUSES = ['bozza', 'submitted', 'quoted', 'quote_accepted', 'quote_modifications', 'ordered', 'in_production', 'delivering', 'completed'];
const LEAD_STATUSES = ['nuovo', 'contattato', 'preventivo_inviato', 'in_trattativa', 'vinto', 'perso'];
const LEAD_SOURCES = ['showroom', 'telefono', 'passaparola', 'sito', 'altro'];
const APPT_TYPES = ['consegna', 'chiamata', 'pagamento', 'sopralluogo', 'altro'];
const PAY_METHODS = ['bonifico', 'contanti', 'assegno', 'carta', 'paypal', 'altro'];
const TOURS = ['lead', 'dashboard', 'clienti', 'mappa', 'tempi', 'contabilita', 'preventivo'];

const obj = (properties: Json, required: string[] = []) =>
  ({ type: 'object' as const, properties, required, additionalProperties: false as const });
const str = (description: string, extra: Json = {}) => ({ type: 'string', description, ...extra });
const num = (description: string) => ({ type: 'number', description });

export const TOOLS: ToolDef[] = [
  // ── Letture ────────────────────────────────────────────────────────────
  { name: 'cerca_misurazioni', kind: 'read',
    description: 'Cerca misurazioni/preventivi/ordini per nome cliente o indirizzo e/o stato. Restituisce id, cliente, stato, prezzo, consegna.',
    parameters: obj({ testo: str('Parte del nome cliente o indirizzo (opzionale)'), stato: str('Codice stato (opzionale)', { enum: MEASUREMENT_STATUSES }), limite: num('Max risultati (default 10)') }) },
  { name: 'cerca_lead', kind: 'read',
    description: 'Cerca lead del CRM per nome/telefono/comune e/o stato. Include il promemoria di richiamo (next_action_at).',
    parameters: obj({ testo: str('Parte di nome, telefono o comune (opzionale)'), stato: str('Stato lead (opzionale)', { enum: LEAD_STATUSES }), da_richiamare: { type: 'boolean', description: 'Solo lead con richiamo scaduto o di oggi' } }) },
  { name: 'cerca_clienti', kind: 'read',
    description: 'Cerca clienti finali in anagrafica per nome o comune.',
    parameters: obj({ testo: str('Parte del nome o del comune') }, ['testo']) },
  { name: 'agenda', kind: 'read',
    description: 'Appuntamenti in un intervallo di date (YYYY-MM-DD). Senza date: i prossimi 7 giorni.',
    parameters: obj({ da: str('Data inizio YYYY-MM-DD'), a: str('Data fine YYYY-MM-DD') }) },
  { name: 'pagamenti_in_sospeso', kind: 'read',
    description: 'Ordini con importo ancora da incassare (acconti/saldi mancanti), con residuo.',
    parameters: obj({}) },
  // ── Scritture (sempre con conferma dell'utente) ─────────────────────────
  { name: 'crea_appuntamento', kind: 'write',
    description: 'Propone un nuovo appuntamento in calendario. Richiede conferma.',
    parameters: obj({ titolo: str('Titolo breve'), data: str('YYYY-MM-DD'), ora: str('HH:MM (opzionale)'), tipo: str('Tipo', { enum: APPT_TYPES }), luogo: str('Indirizzo (opzionale)'), note: str('Descrizione (opzionale)') }, ['titolo', 'data', 'tipo']) },
  { name: 'aggiorna_stato_misurazione', kind: 'write',
    description: 'Propone il cambio di stato di una misurazione (id preso da cerca_misurazioni). Richiede conferma.',
    parameters: obj({ id_misurazione: str('UUID esatto della misurazione'), nuovo_stato: str('Nuovo stato', { enum: MEASUREMENT_STATUSES }) }, ['id_misurazione', 'nuovo_stato']) },
  { name: 'crea_lead', kind: 'write',
    description: 'Propone un nuovo lead nel CRM. Richiede conferma.',
    parameters: obj({ nome: str('Nome e cognome o ragione sociale'), telefono: str('Telefono'), email: str('Email'), indirizzo: str('Via e civico'), comune: str('Comune'), fonte: str('Fonte', { enum: LEAD_SOURCES }), valore_stimato: num('Valore stimato in euro'), richiamo: str('Data/ora richiamo ISO (opzionale)'), note: str('Note') }, ['nome']) },
  { name: 'aggiorna_lead', kind: 'write',
    description: 'Propone di aggiornare un lead (id da cerca_lead): stato, data di richiamo e/o una nota attività. Richiede conferma.',
    parameters: obj({ id_lead: str('UUID esatto del lead'), stato: str('Nuovo stato', { enum: LEAD_STATUSES }), richiamo: str('Nuova data/ora richiamo ISO'), nota: str('Nota da aggiungere allo storico'), tipo_nota: str('Tipo di attività', { enum: ['nota', 'chiamata', 'email'] }) }, ['id_lead']) },
  { name: 'registra_pagamento', kind: 'write',
    description: 'Propone la registrazione di un incasso su un ordine (id da cerca_misurazioni o pagamenti_in_sospeso). Richiede conferma.',
    parameters: obj({ id_misurazione: str('UUID esatto dell\'ordine'), importo: num('Importo in euro'), metodo: str('Metodo', { enum: PAY_METHODS }), riferimento: str('CRO/causale (opzionale)'), data: str('Data incasso YYYY-MM-DD (default oggi)') }, ['id_misurazione', 'importo', 'metodo']) },
  { name: 'crea_promemoria', kind: 'write',
    description: 'Propone un promemoria (notifica in-app) per l\'utente stesso. Richiede conferma.',
    parameters: obj({ titolo: str('Titolo'), testo: str('Testo') }, ['titolo']) },
  // ── Interfaccia ────────────────────────────────────────────────────────
  { name: 'avvia_guida', kind: 'ui',
    description: 'Avvia la guida interattiva di una sezione del portale. Usala quando l\'utente chiede come funziona/come si usa una sezione.',
    parameters: obj({ guida: str('Sezione', { enum: TOURS }) }, ['guida']) },
];

export const toolKind = (name: string): ToolKind | null => TOOLS.find(t => t.name === name)?.kind ?? null;

const like = (s: string) => `%${s.replace(/[%_,()]/g, ' ').trim()}%`;
const today = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Rome' })).toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// ── Esecuzione LETTURE ─────────────────────────────────────────────────────
export async function runReadTool(db: SupabaseClient, userId: string, name: string, a: any): Promise<unknown> {
  switch (name) {
    case 'cerca_misurazioni': {
      let q = db.from('measurements').select('id, client_name, client_address, status, product_type, estimated_price, amount_paid, payment_status, estimated_delivery_date, created_at')
        .eq('user_id', userId).order('created_at', { ascending: false }).limit(Math.min(Number(a?.limite) || 10, 25));
      if (a?.stato) q = q.eq('status', a.stato);
      if (a?.testo) q = q.or(`client_name.ilike.${like(a.testo)},client_address.ilike.${like(a.testo)}`);
      const { data, error } = await q; if (error) throw error; return data;
    }
    case 'cerca_lead': {
      let q = db.from('leads').select('id, name, phone, email, city, status, source, estimated_value, next_action_at, notes, created_at')
        .eq('dealer_id', userId).order('created_at', { ascending: false }).limit(15);
      if (a?.stato) q = q.eq('status', a.stato);
      if (a?.testo) q = q.or(`name.ilike.${like(a.testo)},phone.ilike.${like(a.testo)},city.ilike.${like(a.testo)}`);
      if (a?.da_richiamare) q = q.lte('next_action_at', addDays(today(), 1)).not('status', 'in', '(vinto,perso)');
      const { data, error } = await q; if (error) throw error; return data;
    }
    case 'cerca_clienti': {
      const { data, error } = await db.from('end_clients').select('id, name, address, city, phone, email')
        .eq('dealer_id', userId).or(`name.ilike.${like(a.testo)},city.ilike.${like(a.testo)}`).limit(15);
      if (error) throw error; return data;
    }
    case 'agenda': {
      const da = a?.da || today(); const fino = a?.a || addDays(da, 7);
      const { data, error } = await db.from('appointments').select('id, title, date, time, type, location, description')
        .eq('user_id', userId).gte('date', da).lte('date', fino).order('date').order('time');
      if (error) throw error; return data;
    }
    case 'pagamenti_in_sospeso': {
      const { data, error } = await db.from('measurements').select('id, client_name, status, estimated_price, amount_paid, payment_code, created_at')
        .eq('user_id', userId).in('status', ['ordered', 'in_production', 'delivering', 'completed']).limit(50);
      if (error) throw error;
      return (data ?? []).map((m: any) => ({ ...m, residuo: Math.max(0, Number(m.estimated_price || 0) - Number(m.amount_paid || 0)) }))
        .filter((m: any) => m.residuo > 0).sort((x: any, y: any) => y.residuo - x.residuo);
    }
  }
  throw new Error(`Strumento sconosciuto: ${name}`);
}

// ── Descrizione leggibile della proposta (mostrata sul pulsante di conferma) ──
export async function describeWrite(db: SupabaseClient, name: string, a: any): Promise<string> {
  const eur = (n: unknown) => `€${Number(n).toLocaleString('it-IT', { minimumFractionDigits: 2 })}`;
  const dataIt = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  switch (name) {
    case 'crea_appuntamento': return `Crea "${a.titolo}" — ${dataIt(a.data)}${a.ora ? ` ore ${a.ora}` : ''}${a.luogo ? `, ${a.luogo}` : ''}`;
    case 'aggiorna_stato_misurazione': {
      const { data } = await db.from('measurements').select('client_name').eq('id', a.id_misurazione).maybeSingle();
      return `Stato di "${data?.client_name ?? 'misurazione'}" → ${a.nuovo_stato}`;
    }
    case 'crea_lead': return `Nuovo lead "${a.nome}"${a.comune ? ` (${a.comune})` : ''}`;
    case 'aggiorna_lead': {
      const { data } = await db.from('leads').select('name').eq('id', a.id_lead).maybeSingle();
      const parts = [a.stato && `stato → ${a.stato}`, a.richiamo && `richiamo ${new Date(a.richiamo).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}`, a.nota && 'nota'].filter(Boolean);
      return `Aggiorna lead "${data?.name ?? ''}": ${parts.join(', ') || 'nessuna modifica'}`;
    }
    case 'registra_pagamento': {
      const { data } = await db.from('measurements').select('client_name').eq('id', a.id_misurazione).maybeSingle();
      return `Registra incasso ${eur(a.importo)} (${a.metodo}) su "${data?.client_name ?? 'ordine'}"`;
    }
    case 'crea_promemoria': return `Promemoria: ${a.titolo}`;
  }
  return name;
}

// ── Esecuzione SCRITTURE (solo da agent-action, dopo conferma) ─────────────
export async function executeWrite(db: SupabaseClient, userId: string, name: string, a: any): Promise<string> {
  const must = (cond: unknown, msg: string) => { if (!cond) throw new Error(msg); };
  switch (name) {
    case 'crea_appuntamento': {
      must(a?.titolo && /^\d{4}-\d{2}-\d{2}$/.test(a?.data ?? ''), 'Titolo o data non validi');
      const type = APPT_TYPES.includes(a.tipo) ? a.tipo : 'altro';
      const color = ({ consegna: '#f59e0b', chiamata: '#10b981', pagamento: '#ef4444', sopralluogo: '#3b82f6', altro: '#8b5cf6' } as Record<string, string>)[type];
      const { error } = await db.from('appointments').insert({ user_id: userId, title: a.titolo, date: a.data, time: a.ora ?? null, type, location: a.luogo ?? null, description: a.note ?? null, color });
      if (error) throw error;
      return `Appuntamento "${a.titolo}" creato`;
    }
    case 'aggiorna_stato_misurazione': {
      must(MEASUREMENT_STATUSES.includes(a?.nuovo_stato), 'Stato non valido');
      const { data, error } = await db.from('measurements').update({ status: a.nuovo_stato }).eq('id', a.id_misurazione).eq('user_id', userId).select('id');
      if (error) throw error; must(data?.length, 'Misurazione non trovata');
      return 'Stato aggiornato';
    }
    case 'crea_lead': {
      must(a?.nome, 'Nome mancante');
      const { error } = await db.from('leads').insert({
        dealer_id: userId, name: a.nome, phone: a.telefono ?? null, email: a.email ?? null, address: a.indirizzo ?? null, city: a.comune ?? null,
        source: LEAD_SOURCES.includes(a.fonte) ? a.fonte : 'altro', status: 'nuovo', estimated_value: a.valore_stimato ?? null,
        next_action_at: a.richiamo ?? null, notes: a.note ?? null,
      });
      if (error) throw error;
      return `Lead "${a.nome}" creato`;
    }
    case 'aggiorna_lead': {
      const patch: Json = {};
      if (a?.stato) { must(LEAD_STATUSES.includes(a.stato), 'Stato lead non valido'); patch.status = a.stato; }
      if (a?.richiamo) patch.next_action_at = a.richiamo;
      if (Object.keys(patch).length) {
        const { data, error } = await db.from('leads').update(patch).eq('id', a.id_lead).eq('dealer_id', userId).select('id');
        if (error) throw error; must(data?.length, 'Lead non trovato');
      }
      const acts: Json[] = [];
      if (a?.stato) acts.push({ lead_id: a.id_lead, dealer_id: userId, created_by: userId, type: 'cambio_stato', note: `Stato → ${a.stato} (Silvia)` });
      if (a?.nota) acts.push({ lead_id: a.id_lead, dealer_id: userId, created_by: userId, type: ['nota', 'chiamata', 'email'].includes(a.tipo_nota) ? a.tipo_nota : 'nota', note: a.nota });
      if (acts.length) { const { error } = await db.from('lead_activities').insert(acts); if (error) throw error; }
      return 'Lead aggiornato';
    }
    case 'registra_pagamento': {
      const amount = Number(a?.importo);
      must(amount > 0 && amount < 1e7, 'Importo non valido');
      const { data: m, error: e1 } = await db.from('measurements').select('id, estimated_price').eq('id', a.id_misurazione).eq('user_id', userId).maybeSingle();
      if (e1) throw e1; must(m, 'Ordine non trovato');
      const { error } = await db.from('payments').insert({
        measurement_id: m!.id, user_id: userId, amount, payment_method: PAY_METHODS.includes(a.metodo) ? a.metodo : 'altro',
        reference_number: a.riferimento ?? null, payment_date: a.data ?? today(), notes: 'Registrato tramite Silvia',
      });
      if (error) throw error;
      const { data: pays } = await db.from('payments').select('amount').eq('measurement_id', m!.id);
      const tot = (pays ?? []).reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
      await db.from('measurements').update({ amount_paid: tot, payment_status: tot >= Number(m!.estimated_price || 0) ? 'pagato' : 'parziale' }).eq('id', m!.id);
      return `Incasso di €${amount.toFixed(2)} registrato`;
    }
    case 'crea_promemoria': {
      const { error } = await db.from('notifications').insert({ user_id: userId, type: 'info', title: a.titolo, body: a.testo ?? '' });
      if (error) throw error;
      return 'Promemoria creato';
    }
  }
  throw new Error(`Azione non consentita: ${name}`);
}
