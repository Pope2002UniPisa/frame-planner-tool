/**
 * Memoria delle letture Supabase ("stale-while-revalidate") a livello di fetch.
 *
 * Perché qui e non pagina per pagina: quasi tutte le pagine caricano i dati con
 * useEffect + supabase.from(...), quindi a ogni apertura rifacevano il giro
 * Italia → Irlanda (0,4–0,7 s a richiesta). Agganciando la memoria al fetch del
 * client Supabase, TUTTE le pagine diventano istantanee alla seconda apertura.
 *
 * Regole (pensate per non mostrare mai dati "sbagliati" dopo una propria azione):
 *  - si memorizzano solo le LETTURE (GET) su /rest/v1, con risposta 200;
 *  - la chiave include URL + utente (Authorization) + Accept/Prefer/Range:
 *    utenti diversi non condividono mai dati;
 *  - QUALSIASI scrittura (POST/PATCH/PUT/DELETE su rest, functions, storage)
 *    svuota tutta la memoria: dopo un salvataggio si rilegge tutto dal server;
 *  - entro MAX_AGE la copia in memoria esce subito; se ha più di REVALIDATE_AFTER
 *    si riscarica in sottofondo per la prossima apertura;
 *  - oltre MAX_AGE si va in rete come prima;
 *  - tabelle aggiornate in tempo reale (notifiche) sono escluse;
 *  - rete assente + copia presente → si usa la copia (anche se vecchia).
 */

const MAX_AGE_MS = 10 * 60 * 1000;
const REVALIDATE_AFTER_MS = 15 * 1000;
const MAX_ENTRIES = 300;
const EXCLUDED_TABLES = new Set(['notifications']);

interface Entry {
  body: string;
  status: number;
  statusText: string;
  headers: [string, string][];
  storedAt: number;
}

const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<Entry>>();
/** Incrementata a ogni scrittura: una rilettura partita prima non sovrascrive la memoria svuotata. */
let generation = 0;

function headerValue(init: RequestInit | undefined, input: RequestInfo | URL, name: string): string {
  const h = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  return h.get(name) ?? '';
}

function methodOf(input: RequestInfo | URL, init?: RequestInit): string {
  return (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
}

function urlOf(input: RequestInfo | URL): URL {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return new URL(raw, typeof location !== 'undefined' ? location.href : 'http://localhost');
}

function tableOf(url: URL): string | null {
  const m = url.pathname.match(/\/rest\/v1\/([^/?]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

function isCacheableRead(method: string, url: URL): boolean {
  if (method !== 'GET') return false;
  const table = tableOf(url);
  if (!table || table === 'rpc') return false;
  return !EXCLUDED_TABLES.has(table);
}

function isWrite(method: string, url: URL): boolean {
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return false;
  return /\/(rest|functions|storage)\/v1\//.test(url.pathname);
}

function toResponse(e: Entry): Response {
  return new Response(e.body, { status: e.status, statusText: e.statusText, headers: e.headers });
}

function remember(key: string, e: Entry) {
  cache.delete(key);
  cache.set(key, e);
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export function clearSupabaseCache() {
  generation++;
  cache.clear();
  inflight.clear();
}

export function createSwrFetch(baseFetch: typeof fetch = (input, init) => fetch(input, init)): typeof fetch {
  async function load(key: string, input: RequestInfo | URL, init?: RequestInit): Promise<Entry> {
    const gen = generation;
    const res = await baseFetch(input, init);
    const e: Entry = {
      body: await res.text(),
      status: res.status,
      statusText: res.statusText,
      headers: [...res.headers.entries()],
      storedAt: Date.now(),
    };
    // Si memorizzano solo i 200; gli errori passano al chiamante senza restare in memoria.
    if (res.status === 200 && gen === generation) remember(key, e);
    return e;
  }

  function loadOnce(key: string, input: RequestInfo | URL, init?: RequestInit) {
    let p = inflight.get(key);
    if (!p) {
      p = load(key, input, init).finally(() => inflight.delete(key));
      inflight.set(key, p);
    }
    return p;
  }

  return async function swrFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const method = methodOf(input, init);
    const url = urlOf(input);

    if (isWrite(method, url)) {
      clearSupabaseCache();
      return baseFetch(input, init);
    }
    if (!isCacheableRead(method, url)) return baseFetch(input, init);

    const key = [
      url.href,
      headerValue(init, input, 'authorization'),
      headerValue(init, input, 'accept'),
      headerValue(init, input, 'prefer'),
      headerValue(init, input, 'range'),
    ].join('|');

    const hit = cache.get(key);
    const age = hit ? Date.now() - hit.storedAt : Infinity;

    if (hit && age < MAX_AGE_MS) {
      if (age > REVALIDATE_AFTER_MS) {
        // Aggiorna in sottofondo: gli errori di rete qui non devono emergere.
        loadOnce(key, input, init).catch(() => undefined);
      }
      return toResponse(hit);
    }

    try {
      return toResponse(await loadOnce(key, input, init));
    } catch (err) {
      if (hit) return toResponse(hit); // offline: meglio la copia vecchia che niente
      throw err;
    }
  };
}
