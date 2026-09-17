import { supabase } from '@/integrations/supabase/client';

// Bucket privato dei file di cantiere (documenti, polizze, rilievi, foto).
// Privato → si accede solo via signed URL a scadenza.
const BUCKET = 'cantiere-docs';
const SIGNED_TTL_SECONDS = 60 * 60; // 1 ora
const CACHE_TTL_MS = (SIGNED_TTL_SECONDS - 5 * 60) * 1000;

const signedCache = new Map<string, { url: string; expiresAt: number }>();

function safeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80);
}

/**
 * Carica un file nel bucket cantiere-docs sotto <cantiereId>/<subfolder>/<uuid>-<nome>.
 * Restituisce il path storage (da salvare in DB), oppure lancia in caso di errore.
 */
export async function uploadCantiereFile(cantiereId: string, subfolder: string, file: File): Promise<string> {
  const path = `${cantiereId}/${subfolder}/${crypto.randomUUID()}-${safeName(file.name)}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file);
  if (error) throw error;
  return path;
}

/** Signed URL a scadenza per un path del bucket cantiere-docs (con cache in memoria). */
export async function signCantiereFile(path: string): Promise<string | null> {
  if (!path) return null;
  const cached = signedCache.get(path);
  if (cached && cached.expiresAt > Date.now()) return cached.url;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGNED_TTL_SECONDS);
  if (error || !data) return null;
  signedCache.set(path, { url: data.signedUrl, expiresAt: Date.now() + CACHE_TTL_MS });
  return data.signedUrl;
}

/** Rimuove un file dal bucket (best-effort). */
export async function removeCantiereFile(path: string): Promise<void> {
  if (!path) return;
  await supabase.storage.from(BUCKET).remove([path]);
}
