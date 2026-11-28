import { createClient, type SupabaseClient, type User } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;

/**
 * Identifica l'utente dal token di accesso (header Authorization), MAI da un
 * campo del body: il body lo controlla il browser e si può falsificare.
 * Restituisce anche un client Supabase che agisce CON I PERMESSI DELL'UTENTE
 * (RLS attiva), così una funzione non può leggere/scrivere dati di altri.
 */
export async function requireUser(req: Request): Promise<{ user: User; db: SupabaseClient } | null> {
  const authHeader = req.headers.get('Authorization') ?? '';
  const jwt = authHeader.replace(/^Bearer\s+/i, '');
  if (!jwt) return null;
  const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.auth.getUser(jwt);
  if (error || !data.user) return null;
  return { user: data.user, db };
}
