/* eslint-disable @typescript-eslint/no-explicit-any */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { requireUser } from '../_shared/auth.ts';
import { parseItalianAddress, sameTown, type ParsedAddress } from '../_shared/italianAddress.ts';

/**
 * Geocoding server-side con precisione DICHIARATA, anche IN BLOCCO.
 *
 * Richiesta:  { address, city? }                     → { lat, lng, precision }
 *        oppure { items: [{address, city?}], fresh? } → { results: [{lat,lng,precision}] }  (max 25)
 * precision = 'civico' | 'via' | 'comune' (centro del comune, da correggere) | 'nessuna'
 *
 * Velocità:
 *  1. cache condivisa (tabella geocode_cache): un indirizzo/comune già trovato è istantaneo;
 *  2. Photon (OSM, komoot) in parallelo — niente limite di 1 richiesta/s;
 *  3. Nominatim solo come riserva per le vie non trovate, con un tetto di tempo per blocco.
 * Google Geocoding ha la precedenza se è impostato il secret GOOGLE_GEOCODING_KEY.
 * Ogni risultato viene SCARTATO se cade in un comune diverso da quello richiesto.
 * `fresh: true` (pulsante "Ricalcola") ignora in cache i risultati poco precisi.
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const UA = 'MeasureMaster-PratelliRappresentanze/2.1 (geocoding portale)';
const GOOGLE_KEY = Deno.env.get('GOOGLE_GEOCODING_KEY');
const ITALY_BBOX = '6.6,35.4,18.6,47.1';
const MAX_ITEMS = 25;
const PHOTON_CONCURRENCY = 4;
const NOMINATIM_BUDGET_MS = 6_000;
const GOOD_TTL_DAYS = 365;
const POOR_TTL_DAYS = 14;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

type Precision = 'civico' | 'via' | 'comune' | 'nessuna';
interface Result { lat: number | null; lng: number | null; precision: Precision; provider?: string }
const NONE: Result = { lat: null, lng: null, precision: 'nessuna' };
const RANK: Record<Precision, number> = { civico: 3, via: 2, comune: 1, nessuna: 0 };
const better = (a: Result | null, b: Result | null) => (!a ? b : !b ? a : RANK[b.precision] > RANK[a.precision] ? b : a);

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const norm = (s?: string | null) => (s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const cacheKey = (a: ParsedAddress) => [a.street, a.houseNumber, a.postcode, a.town].map(norm).join('|');
const townKey = (a: ParsedAddress) => `||${norm(a.postcode)}|${norm(a.town)}`;

// ── Photon ──────────────────────────────────────────────────────────────────
interface PhotonFeature { geometry: { coordinates: [number, number] }; properties: Record<string, string> }
const PLACE_TYPES = new Set(['city', 'town', 'village', 'locality', 'district', 'hamlet']);

// Se Photon non risponde (es. blocca gli IP dei server cloud) lo si spegne per questa
// istanza e si passa subito a Nominatim, senza aspettare un timeout per ogni indirizzo.
let photonDown = false;
async function photon(q: string, extra: Record<string, string> = {}): Promise<PhotonFeature[]> {
  if (photonDown) return [];
  const qs = new URLSearchParams({ q, lang: 'default', limit: '6', bbox: ITALY_BBOX, ...extra }); // 'it' non è supportata: 'default' = nomi locali
  try {
    const res = await fetch(`https://photon.komoot.io/api/?${qs}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(5000) });
    if (!res.ok) {
      console.error(`[geocode] photon HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      if (res.status === 403 || res.status === 429 || res.status >= 500) photonDown = true;
      return [];
    }
    const d = await res.json();
    return (d.features ?? []).filter((f: PhotonFeature) => !f.properties.countrycode || f.properties.countrycode === 'IT');
  } catch (e) {
    console.error(`[geocode] photon errore: ${(e as Error).message}`);
    photonDown = true;
    return [];
  }
}

function photonTowns(p: Record<string, string>): string[] {
  const t = [p.city, p.district, p.locality];
  if (PLACE_TYPES.has(p.type)) t.push(p.name);
  return t.filter(Boolean);
}

async function viaPhoton(a: ParsedAddress): Promise<Result | null> {
  if (!a.street) return null;
  // Le virgole contano: "Via Roma 10, 56025 Pontedera" trova la via giusta, senza virgole no.
  const q = [[a.street, a.houseNumber].filter(Boolean).join(' '), [a.postcode, a.town].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const hits = await photon(q);
  const inTown = hits.filter(f => !a.town || photonTowns(f.properties).some(t => sameTown(t, a.town)));
  // preferisci il civico esatto, poi la via
  const sameStreet = (f: PhotonFeature) => !a.street || norm(f.properties.street ?? f.properties.name).includes(norm(a.street).split(' ').slice(-1)[0]);
  const house = inTown.find(f => f.properties.type === 'house' && f.properties.housenumber && sameStreet(f)
    && (!a.houseNumber || norm(f.properties.housenumber) === norm(a.houseNumber)));
  const street = inTown.find(f => (f.properties.type === 'street' || f.properties.street) && sameStreet(f));
  const hit = house ?? street;
  if (!hit) return null;
  const [lng, lat] = hit.geometry.coordinates;
  return { lat, lng, precision: house ? 'civico' : 'via', provider: 'photon' };
}

async function townCenter(a: ParsedAddress): Promise<Result | null> {
  if (!a.town) return null;
  const hits = await photon(a.town, { osm_tag: 'place' });
  const hit = hits.find(f => PLACE_TYPES.has(f.properties.type) && sameTown(f.properties.name, a.town))
    ?? hits.find(f => photonTowns(f.properties).some(t => sameTown(t, a.town)));
  if (hit) {
    const [lng, lat] = hit.geometry.coordinates;
    return { lat, lng, precision: 'comune', provider: 'photon' };
  }
  // riserva: Nominatim (ricerca strutturata per comune)
  const nom = await nominatim({ city: a.town, ...(a.postcode ? { postalcode: a.postcode } : {}) });
  const n = nom.find(h => TOWN_KEYS.some(k => sameTown(h.address?.[k], a.town))) ?? null;
  return n ? { lat: +n.lat, lng: +n.lon, precision: 'comune', provider: 'osm' } : null;
}

// ── Nominatim (riserva, 1 richiesta/s) ───────────────────────────────────────
interface NomHit { lat: string; lon: string; addresstype?: string; address?: Record<string, string> }
const HOUSE_TYPES = new Set(['house', 'building', 'residential', 'place', 'amenity', 'shop', 'office', 'craft']);
const TOWN_KEYS = ['city', 'town', 'village', 'municipality', 'hamlet', 'suburb'];
let lastNominatim = 0;
let nominatimChain: Promise<unknown> = Promise.resolve();

// Serializzate (anche se chiamate in parallelo) per rispettare 1 richiesta/s.
function nominatim(params: Record<string, string>): Promise<NomHit[]> {
  const run = nominatimChain.then(() => nominatimNow(params));
  nominatimChain = run.catch(() => undefined);
  return run;
}
async function nominatimNow(params: Record<string, string>): Promise<NomHit[]> {
  const wait = 1100 - (Date.now() - lastNominatim);
  if (wait > 0) await sleep(wait);
  lastNominatim = Date.now();
  const qs = new URLSearchParams({ format: 'jsonv2', limit: '5', addressdetails: '1', 'accept-language': 'it', countrycodes: 'it', ...params });
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${qs}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) { console.error(`[geocode] nominatim HTTP ${res.status}`); return []; }
    return await res.json();
  } catch (e) { console.error(`[geocode] nominatim errore: ${(e as Error).message}`); return []; }
}

async function viaNominatim(a: ParsedAddress): Promise<Result | null> {
  if (!a.street) return null;
  const base: Record<string, string> = {};
  if (a.postcode) base.postalcode = a.postcode;
  if (a.town) base.city = a.town;
  const hits = await nominatim({ ...base, street: [a.houseNumber, a.street].filter(Boolean).join(' ') });
  const hit = hits.find(h => !a.town || TOWN_KEYS.some(k => sameTown(h.address?.[k], a.town)));
  if (!hit) return null;
  const exact = !!hit.address?.house_number || HOUSE_TYPES.has(hit.addresstype ?? '');
  return { lat: +hit.lat, lng: +hit.lon, precision: exact && a.houseNumber ? 'civico' : 'via', provider: 'osm' };
}

// ── Google (opzionale) ───────────────────────────────────────────────────────
async function viaGoogle(a: ParsedAddress): Promise<Result | null> {
  if (!GOOGLE_KEY) return null;
  const q = [a.street && a.houseNumber ? `${a.street} ${a.houseNumber}` : a.street, a.postcode, a.town, a.province, 'Italia'].filter(Boolean).join(', ');
  const qs = new URLSearchParams({ address: q, region: 'it', language: 'it', components: 'country:IT', key: GOOGLE_KEY });
  try {
    const res = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${qs}`);
    if (!res.ok) return null;
    const results: any[] = (await res.json()).results ?? [];
    const r = results.find(x => !a.town || x.address_components.some((c: any) => c.types.includes('locality') && sameTown(c.long_name, a.town)));
    if (!r) return null;
    const precision: Precision = r.types.includes('street_address') || r.types.includes('premise') || r.geometry.location_type === 'ROOFTOP' ? 'civico'
      : r.types.includes('route') ? 'via' : 'comune';
    return { lat: r.geometry.location.lat, lng: r.geometry.location.lng, precision, provider: 'google' };
  } catch { return null; }
}

// ── Cache ────────────────────────────────────────────────────────────────────
async function readCache(keys: string[]): Promise<Map<string, Result & { updated_at: string }>> {
  const out = new Map();
  if (!keys.length) return out;
  const { data } = await admin.from('geocode_cache').select('*').in('key', [...new Set(keys)]);
  for (const r of data ?? []) {
    const ageDays = (Date.now() - new Date(r.updated_at).getTime()) / 86_400_000;
    const ttl = RANK[r.precision as Precision] >= 2 ? GOOD_TTL_DAYS : POOR_TTL_DAYS;
    if (ageDays <= ttl) out.set(r.key, r);
  }
  return out;
}

async function writeCache(rows: { key: string; r: Result }[]) {
  if (!rows.length) return;
  const uniq = new Map(rows.map(x => [x.key, x.r]));
  await admin.from('geocode_cache').upsert([...uniq].map(([key, r]) => ({
    key, lat: r.lat, lng: r.lng, precision: r.precision, provider: r.provider ?? null, updated_at: new Date().toISOString(),
  })));
}

async function pool<T, R>(items: T[], n: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

async function geocodeMany(items: { address: string; city?: string }[], fresh: boolean): Promise<Result[]> {
  const parsed = items.map(it => parseItalianAddress(it.address, it.city));
  const keys = parsed.map(cacheKey);
  const cache = await readCache([...keys, ...parsed.map(townKey)]);
  const results: (Result | null)[] = parsed.map((_, i) => {
    const c = cache.get(keys[i]);
    if (!c) return null;
    // "Ricalcola": riprova i poco precisi, ma non quelli già ritentati nelle ultime 24 ore
    // (un indirizzo inesistente non diventa trovabile in pochi minuti: inutile riaspettare).
    const recent = Date.now() - new Date(c.updated_at).getTime() < 86_400_000;
    if (fresh && RANK[c.precision as Precision] < 2 && !recent) return null;
    return { lat: c.lat, lng: c.lng, precision: c.precision as Precision, provider: 'cache' };
  });
  const todo = parsed.map((a, i) => ({ a, i })).filter(x => !results[x.i]);

  // 1) Google (se configurato) o Photon, in parallelo
  await pool(todo, PHOTON_CONCURRENCY, async ({ a, i }) => {
    results[i] = better(await viaGoogle(a), await viaPhoton(a));
  });

  // 2) Nominatim per le vie non trovate (sequenziale, con tetto di tempo)
  const deadline = Date.now() + NOMINATIM_BUDGET_MS;
  for (const { a, i } of todo) {
    if (results[i] || !a.street || Date.now() > deadline) continue;
    results[i] = await viaNominatim(a);
  }

  // 3) Centro del comune (cache per comune + Photon)
  const fresh_rows: { key: string; r: Result }[] = [];
  await pool(todo.filter(x => !results[x.i]), PHOTON_CONCURRENCY, async ({ a, i }) => {
    const tk = townKey(a);
    const c = cache.get(tk);
    const t = c ? { lat: c.lat, lng: c.lng, precision: 'comune' as Precision, provider: 'cache' } : await townCenter(a);
    if (t && !c && a.town) fresh_rows.push({ key: tk, r: t });
    results[i] = t ?? NONE;
  });

  for (const { i } of todo) fresh_rows.push({ key: keys[i], r: results[i]! });
  if (todo.length) {
    const count = (p: Precision) => todo.filter(x => results[x.i]?.precision === p).length;
    console.log(`[geocode] ${todo.length} da cercare (+${items.length - todo.length} da cache): civico ${count('civico')}, via ${count('via')}, comune ${count('comune')}, nessuna ${count('nessuna')}; photon ${photonDown ? 'NON disponibile' : 'ok'}`);
  }
  // Un "nessuna" con Photon giù può essere un errore temporaneo: non memorizzarlo.
  await writeCache(photonDown ? fresh_rows.filter(x => x.r.precision !== 'nessuna') : fresh_rows).catch(() => undefined);
  return results.map(r => r ?? NONE);
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const json = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', ...CORS } });
  try {
    if (!(await requireUser(req))) return json({ error: 'Non autorizzato' }, 401);
    const body = await req.json();
    const clean = (it: any) => ({
      address: typeof it?.address === 'string' ? it.address.trim().slice(0, 300) : '',
      city: typeof it?.city === 'string' && it.city.trim() ? it.city.trim().slice(0, 100) : undefined,
    });
    if (Array.isArray(body?.items)) {
      const items = body.items.slice(0, MAX_ITEMS).map(clean);
      const valid = items.map((it: any, i: number) => ({ it, i })).filter((x: any) => x.it.address);
      const res = await geocodeMany(valid.map((x: any) => x.it), !!body.fresh);
      const results: Result[] = items.map(() => NONE);
      valid.forEach((x: any, k: number) => { results[x.i] = res[k]; });
      return json({ results });
    }
    const one = clean(body);
    if (!one.address) return json({ error: 'address mancante' }, 400);
    const [r] = await geocodeMany([one], !!body?.fresh);
    return json(r);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
