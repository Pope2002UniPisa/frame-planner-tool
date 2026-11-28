import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { requireUser } from '../_shared/auth.ts';
import { parseItalianAddress, sameTown } from '../_shared/italianAddress.ts';

/**
 * Geocoding server-side con precisione DICHIARATA.
 *
 * Risposta: { lat, lng, precision } con precision =
 *   'civico'  → punto sul numero civico
 *   'via'     → punto sulla via (civico non trovato)
 *   'comune'  → centro del comune (indirizzo non trovato): da correggere a mano
 *   'nessuna' → niente di utilizzabile
 *
 * Fornitori:
 *  - Google Geocoding se è impostato il secret GOOGLE_GEOCODING_KEY (il più
 *    preciso sui civici italiani, a pagamento oltre la quota gratuita);
 *  - altrimenti Nominatim/OpenStreetMap (gratuito, max 1 richiesta/s).
 * Ogni risultato viene SCARTATO se cade in un comune diverso da quello
 * richiesto (es. "Via Rosica, Pontedera" che finisce a Vicenza).
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const UA = 'MeasureMaster-PratelliRappresentanze/2.0 (geocoding portale)';
const GOOGLE_KEY = Deno.env.get('GOOGLE_GEOCODING_KEY');
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

type Precision = 'civico' | 'via' | 'comune' | 'nessuna';
interface Result { lat: number | null; lng: number | null; precision: Precision; provider?: string }

interface NomHit {
  lat: string; lon: string; addresstype?: string; category?: string;
  address?: Record<string, string>;
}

const HOUSE_TYPES = new Set(['house', 'building', 'residential', 'place', 'amenity', 'shop', 'office', 'craft']);
const TOWN_KEYS = ['city', 'town', 'village', 'municipality', 'hamlet', 'suburb', 'county'];

function townOf(a?: Record<string, string>): string[] {
  return a ? TOWN_KEYS.map(k => a[k]).filter(Boolean) : [];
}

let lastNominatim = 0;
async function nominatim(params: Record<string, string>): Promise<NomHit[]> {
  // Policy Nominatim: max 1 richiesta al secondo.
  const wait = 1100 - (Date.now() - lastNominatim);
  if (wait > 0) await sleep(wait);
  lastNominatim = Date.now();
  const qs = new URLSearchParams({
    format: 'jsonv2', limit: '5', addressdetails: '1', 'accept-language': 'it', countrycodes: 'it', ...params,
  });
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${qs}`, { headers: { 'User-Agent': UA } });
  if (!res.ok) return [];
  return await res.json();
}

function pickInTown(hits: NomHit[], town: string | null): NomHit | null {
  if (!hits.length) return null;
  if (!town) return hits[0];
  return hits.find(h => townOf(h.address).some(t => sameTown(t, town))) ?? null;
}

async function viaNominatim(address: string, city?: string): Promise<Result> {
  const a = parseItalianAddress(address, city);
  const town = a.town;
  const base: Record<string, string> = {};
  if (a.postcode) base.postalcode = a.postcode;
  if (town) base.city = town;

  // 1) Civico (ricerca strutturata: "<civico> <via>")
  if (a.street && a.houseNumber) {
    const hit = pickInTown(await nominatim({ ...base, street: `${a.houseNumber} ${a.street}` }), town);
    if (hit) {
      const exact = !!hit.address?.house_number || HOUSE_TYPES.has(hit.addresstype ?? '');
      return { lat: +hit.lat, lng: +hit.lon, precision: exact ? 'civico' : 'via', provider: 'osm' };
    }
  }
  // 2) Solo la via
  if (a.street) {
    const hit = pickInTown(await nominatim({ ...base, street: a.street }), town);
    if (hit) return { lat: +hit.lat, lng: +hit.lon, precision: 'via', provider: 'osm' };
    // testo libero come ultima prova sulla via (nomi scritti in modo diverso)
    const hit2 = pickInTown(await nominatim({ q: [a.street, a.houseNumber, town].filter(Boolean).join(' ') }), town);
    if (hit2) return { lat: +hit2.lat, lng: +hit2.lon, precision: hit2.address?.house_number ? 'civico' : 'via', provider: 'osm' };
  }
  // 3) Centro del comune
  if (town) {
    const hits = await nominatim({ city: town, ...(a.postcode ? { postalcode: a.postcode } : {}) });
    const hit = pickInTown(hits, town);
    if (hit) return { lat: +hit.lat, lng: +hit.lon, precision: 'comune', provider: 'osm' };
  }
  return { lat: null, lng: null, precision: 'nessuna' };
}

async function viaGoogle(address: string, city?: string): Promise<Result | null> {
  if (!GOOGLE_KEY) return null;
  const a = parseItalianAddress(address, city);
  const q = [a.street && a.houseNumber ? `${a.street} ${a.houseNumber}` : a.street, a.postcode, a.town, a.province, 'Italia']
    .filter(Boolean).join(', ');
  const qs = new URLSearchParams({ address: q, region: 'it', language: 'it', components: 'country:IT', key: GOOGLE_KEY });
  const res = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${qs}`);
  if (!res.ok) return null;
  const data = await res.json();
  type GR = { geometry: { location: { lat: number; lng: number }; location_type: string }; types: string[]; address_components: { long_name: string; types: string[] }[] };
  const results: GR[] = data.results ?? [];
  const r = results.find(x => !a.town || x.address_components.some(c => c.types.includes('locality') && sameTown(c.long_name, a.town)))
    ?? (a.town ? null : results[0]);
  if (!r) return null;
  const precision: Precision =
    r.types.includes('street_address') || r.types.includes('premise') || r.geometry.location_type === 'ROOFTOP' ? 'civico'
    : r.types.includes('route') ? 'via' : 'comune';
  return { lat: r.geometry.location.lat, lng: r.geometry.location.lng, precision, provider: 'google' };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const json = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', ...CORS } });
  try {
    if (!(await requireUser(req))) return json({ error: 'Non autorizzato' }, 401);
    const { address, city } = await req.json();
    if (!address || typeof address !== 'string') return json({ error: 'address mancante' }, 400);
    const c = typeof city === 'string' && city.trim() ? city.trim() : undefined;
    const g = await viaGoogle(address, c).catch(() => null);
    if (g && g.precision !== 'comune') return json(g);
    const o = await viaNominatim(address, c);
    // se Google ha trovato solo il comune e OSM ha fatto meglio, vince OSM
    return json(g && o.precision === 'nessuna' ? g : o);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
