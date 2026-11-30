import { supabase } from '@/integrations/supabase/client';

export type GeoPrecision = 'civico' | 'via' | 'comune' | 'manuale' | 'nessuna';
export interface GeoResult { lat: number; lng: number; precision: GeoPrecision }
export interface BatchGeoResult { lat: number | null; lng: number | null; precision: GeoPrecision }

// Chiama l'Edge Function geocode-address (server-side) e ritorna la posizione con la
// sua PRECISIONE dichiarata (civico / via / centro comune). null = non trovato.
// Passare `city` separatamente migliora la precisione (ricerca strutturata).
export async function geocodeAddress(address: string, city?: string | null): Promise<GeoResult | null> {
  if (!address || !address.trim()) return null;
  try {
    const { data, error } = await supabase.functions.invoke('geocode-address', {
      body: { address: address.trim(), city: city || undefined },
    });
    if (error) return null;
    const d = data as { lat: number | null; lng: number | null; precision?: GeoPrecision };
    if (d?.lat == null || d?.lng == null) return null;
    return { lat: d.lat, lng: d.lng, precision: d.precision ?? 'via' };
  } catch {
    return null;
  }
}

// Versione IN BLOCCO (max 25 per chiamata): una sola richiesta per molti indirizzi.
// `fresh` = "Ricalcola": il server ignora in cache i risultati poco precisi.
// Un risultato per elemento: null = errore di rete (riprovare più tardi);
// precision 'nessuna' con lat/lng null = indirizzo davvero non trovato.
export async function geocodeBatch(
  items: { address: string; city?: string | null }[],
  opts: { fresh?: boolean } = {},
): Promise<(BatchGeoResult | null)[]> {
  if (items.length === 0) return [];
  try {
    const { data, error } = await supabase.functions.invoke('geocode-address', {
      body: { items: items.map(i => ({ address: i.address.trim(), city: i.city || undefined })), fresh: !!opts.fresh },
    });
    if (error) return items.map(() => null);
    const results = (data as { results?: { lat: number | null; lng: number | null; precision: GeoPrecision }[] })?.results ?? [];
    return items.map((_, i) => results[i] ?? null);
  } catch {
    return items.map(() => null);
  }
}

// Compone una stringa indirizzo dai campi disponibili (address + city).
export function buildAddress(parts: { address?: string | null; city?: string | null }): string {
  return [parts.address, parts.city].filter(Boolean).join(', ').trim();
}
