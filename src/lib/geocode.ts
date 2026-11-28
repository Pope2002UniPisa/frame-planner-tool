import { supabase } from '@/integrations/supabase/client';

export type GeoPrecision = 'civico' | 'via' | 'comune' | 'manuale' | 'nessuna';
export interface GeoResult { lat: number; lng: number; precision: GeoPrecision }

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

// Compone una stringa indirizzo dai campi disponibili (address + city).
export function buildAddress(parts: { address?: string | null; city?: string | null }): string {
  return [parts.address, parts.city].filter(Boolean).join(', ').trim();
}
