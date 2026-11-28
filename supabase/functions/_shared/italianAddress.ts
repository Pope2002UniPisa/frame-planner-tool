/**
 * Scompone un indirizzo italiano scritto "come capita" in parti utili al
 * geocoding strutturato. Codice puro (nessuna API Deno/browser): è usato
 * dall'edge function geocode-address e testato con vitest.
 *
 * Esempi gestiti:
 *   "Via Roma 1, Pontedera"                    → via Roma, civico 1, Pontedera
 *   "Via Roma, 1 - 56025 Pontedera (PI)"       → + CAP 56025, provincia PI
 *   "Piazza Garibaldi 3/A, Ponsacco PI"        → civico 3/A, provincia PI
 *   "Via Francesco de Sanctis, 8"  + city=Pistoia
 */
export interface ParsedAddress {
  street: string | null;      // "Via Roma"
  houseNumber: string | null; // "1", "3/A", "12 bis"
  postcode: string | null;    // "56025"
  town: string | null;        // "Pontedera"
  province: string | null;    // "PI"
}

const CAP_RE = /\b(\d{5})\b/;
const PROV_RE = /(?:\(\s*([A-Za-z]{2})\s*\)|\s([A-Z]{2}))\s*$/;
const NUM_RE = /(?:^|\s|,)(?:n\.?\s*|nr\.?\s*|civ\.?\s*)?(\d{1,4}(?:\s*[/-]?\s*[A-Za-z]{1,3}\b|\s+bis\b|\s+ter\b)?)\s*$/i;
const STREET_HINT = /^(via|viale|v\.le|piazza|p\.zza|piazzale|corso|c\.so|largo|vicolo|strada|localit[aà]|loc\.|frazione|fraz\.|borgo|lungarno|lungomare|contrada|salita|traversa|str\.)\b/i;

const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s,;-]+|[\s,;-]+$/g, '').trim();

export function parseItalianAddress(address: string, city?: string | null): ParsedAddress {
  let rest = ` ${address ?? ''} `.replace(/[\n\r]+/g, ', ');
  rest = rest.replace(/\b(italia|italy)\b\.?/gi, '');

  let postcode: string | null = null;
  const cap = rest.match(CAP_RE);
  if (cap) { postcode = cap[1]; rest = rest.replace(cap[0], ' '); }

  let province: string | null = null;
  const trimmed = clean(rest);
  const prov = trimmed.match(PROV_RE);
  if (prov) {
    province = (prov[1] ?? prov[2]).toUpperCase();
    rest = trimmed.slice(0, prov.index);
  }

  // Segmenti separati da virgola / trattino lungo
  const segs = rest.split(/,|\s[-–]\s/).map(clean).filter(Boolean);

  let town: string | null = city ? clean(city) : null;
  if (town) {
    // se il comune è ripetuto in fondo all'indirizzo lo togliamo
    const last = segs[segs.length - 1];
    if (last && last.toLowerCase() === town.toLowerCase()) segs.pop();
  } else if (segs.length > 1) {
    // ultimo segmento che NON è un numero né una via = comune
    const last = segs[segs.length - 1];
    if (!/^\d/.test(last) && !STREET_HINT.test(last)) { town = last; segs.pop(); }
  }

  let street: string | null = null;
  let houseNumber: string | null = null;
  // Il civico può stare nel segmento della via ("Via Roma 1") o in quello dopo ("Via Roma, 1")
  const joined = segs.join(' ');
  const num = joined.match(NUM_RE);
  if (num) {
    houseNumber = num[1]
      .replace(/\s*[/-]\s*/, '/')
      .replace(/\s+/g, ' ')
      .toUpperCase()
      .replace(/ (BIS|TER)$/, (_m, x: string) => ` ${x.toLowerCase()}`);
    street = clean(joined.slice(0, num.index));
  } else {
    street = clean(joined) || null;
  }
  if (street === '') street = null;

  return { street, houseNumber, postcode, town, province };
}

/** Confronto "morbido" dei nomi di comune (accenti, maiuscole, apostrofi). */
export function sameTown(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const n = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
  const x = n(a), y = n(b);
  return x === y || x.includes(y) || y.includes(x);
}
