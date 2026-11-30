import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/integrations/supabase/client';
import AppLayout from '@/components/AppLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Move, RefreshCw } from 'lucide-react';
import { formatEuro } from '@/lib/format';
import { geocodeBatch, buildAddress, type GeoPrecision } from '@/lib/geocode';
import { parseItalianAddress } from '../../supabase/functions/_shared/italianAddress';

type EntityType = 'cliente' | 'lead' | 'preventivo' | 'ordine';
type Table = 'end_clients' | 'leads' | 'measurements';

const TYPE_META: Record<EntityType, { label: string; color: string }> = {
  cliente:    { label: 'Clienti',    color: '#10b981' },
  lead:       { label: 'Lead',       color: '#3b82f6' },
  preventivo: { label: 'Preventivi', color: '#f59e0b' },
  ordine:     { label: 'Ordini',     color: '#8b5cf6' },
};

const PRECISION_LABEL: Record<GeoPrecision, string> = {
  civico: 'Posizione esatta (civico)',
  via: 'Posizione sulla via (civico non trovato)',
  comune: 'Posizione APPROSSIMATIVA: centro del comune',
  manuale: 'Posizione corretta a mano',
  nessuna: 'Indirizzo non trovato',
};

interface MapEntity {
  id: string;            // id della riga
  table: Table;
  type: EntityType;
  title: string;
  address: string;
  city: string | null;
  lat: number | null;
  lng: number | null;
  precision: GeoPrecision | null;
  value: number;
  won?: boolean;
  converted?: boolean;
}

const key = (e: Pick<MapEntity, 'table' | 'id'>) => `${e.table}:${e.id}`;

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

// Pin con area di tocco 40px (dito) e punto visibile 18px. I punti approssimativi
// restano PIENI (ben visibili) ma con bordo bianco tratteggiato e un "~" al centro.
function pinIcon(color: string, precision: GeoPrecision | null, draggable: boolean) {
  const approx = precision === 'comune' || precision == null;
  const dotStyle = approx
    ? `background:${color};border:2px dashed #fff;opacity:.9;`
    : `background:${color};border:2px solid #fff;`;
  return L.divIcon({
    className: '',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    popupAnchor: [0, -10],
    html: `<div style="width:40px;height:40px;display:flex;align-items:center;justify-content:center;${draggable ? 'cursor:grab;' : ''}">
      <div style="${dotStyle}width:18px;height:18px;border-radius:50%;box-shadow:0 1px 4px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;color:#fff;font:700 11px/1 system-ui;${draggable ? 'outline:3px solid rgba(247,113,20,.5);' : ''}">${approx ? '~' : ''}</div></div>`,
  });
}

const isPreventivo = (s: string) => ['quoted', 'quote_accepted', 'quote_modifications'].includes(s);
const isOrdine = (s: string) => ['ordered', 'in_production', 'delivering', 'completed'].includes(s);

async function savePosition(e: Pick<MapEntity, 'table' | 'id'>, lat: number | null, lng: number | null, precision: GeoPrecision) {
  const patch = { lat, lng, geo_precision: precision, geocoded_at: new Date().toISOString() };
  // .from() con nome dinamico non è tipizzabile: smistiamo esplicitamente.
  const q = e.table === 'end_clients' ? supabase.from('end_clients').update(patch)
    : e.table === 'leads' ? supabase.from('leads').update(patch)
    : supabase.from('measurements').update(patch);
  const { error } = await q.eq('id', e.id);
  if (error) throw error;
}

export default function TerritorialMap() {
  const { user } = useAuth();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const clusterRef = useRef<L.MarkerClusterGroup | null>(null);
  const fittedRef = useRef(false);

  const [entities, setEntities] = useState<MapEntity[]>([]);
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState<Record<EntityType, boolean>>({ cliente: true, lead: true, preventivo: true, ordine: true });
  const [queue, setQueue] = useState<MapEntity[]>([]);
  const [fresh, setFresh] = useState(false);
  const [done, setDone] = useState(0);
  const [editMode, setEditMode] = useState(false);

  // ── Carica clienti, lead, misurazioni ──
  useEffect(() => {
    if (!user) return;
    (async () => {
      const [clients, leads, measurements] = await Promise.all([
        supabase.from('end_clients').select('id,name,address,city,lat,lng,geo_precision').eq('dealer_id', user.id),
        supabase.from('leads').select('id,name,address,city,lat,lng,geo_precision,status,estimated_value,converted_client_id').eq('dealer_id', user.id),
        supabase.from('measurements').select('id,client_name,client_address,status,estimated_price,lat,lng,geo_precision').eq('user_id', user.id),
      ]);
      const list: MapEntity[] = [];
      for (const c of clients.data ?? []) {
        list.push({ id: c.id, table: 'end_clients', type: 'cliente', title: c.name, address: buildAddress(c), city: c.city, lat: c.lat, lng: c.lng, precision: c.geo_precision as GeoPrecision | null, value: 0 });
      }
      for (const l of leads.data ?? []) {
        list.push({ id: l.id, table: 'leads', type: 'lead', title: l.name, address: buildAddress(l), city: l.city, lat: l.lat, lng: l.lng, precision: l.geo_precision as GeoPrecision | null, value: Number(l.estimated_value ?? 0), won: l.status === 'vinto', converted: !!l.converted_client_id });
      }
      for (const m of measurements.data ?? []) {
        const status = m.status ?? '';
        if (!isPreventivo(status) && !isOrdine(status)) continue;
        const address = m.client_address ?? '';
        list.push({ id: m.id, table: 'measurements', type: isOrdine(status) ? 'ordine' : 'preventivo', title: m.client_name || 'Misurazione', address, city: parseItalianAddress(address).town, lat: m.lat, lng: m.lng, precision: m.geo_precision as GeoPrecision | null, value: Number(m.estimated_price ?? 0) });
      }
      setEntities(list);
      setLoading(false);
      // In automatico SOLO gli indirizzi mai calcolati (prima si ritentavano
      // a ogni apertura anche quelli già falliti → "Geocoding…" infinito).
      setQueue(list.filter(e => e.address && e.lat == null && e.precision == null));
    })();
  }, [user]);

  // ── Coda di geocoding: blocchi da 10 indirizzi per chiamata (il server usa cache
  //    condivisa + ricerche in parallelo), risultati salvati e mostrati blocco per blocco ──
  useEffect(() => {
    if (queue.length === 0) return;
    let cancelled = false;
    const CHUNK = 10;
    (async () => {
      for (let i = 0; i < queue.length; i += CHUNK) {
        if (cancelled) return;
        const chunk = queue.slice(i, i + CHUNK);
        const res = await geocodeBatch(chunk.map(e => ({ address: e.address, city: e.city })), { fresh });
        if (cancelled) return;
        // null = errore di rete (riprova la prossima volta); "nessuna" non cancella MAI una
        // posizione già presente (es. il centro del comune trovato in precedenza).
        const updates = chunk.map((e, k) => ({ e, r: res[k] }))
          .filter(u => u.r && !(u.r.precision === 'nessuna' && u.e.lat != null));
        await Promise.all(updates.map(({ e, r }) => savePosition(e, r!.lat, r!.lng, r!.precision).catch(() => undefined)));
        const byKey = new Map(updates.map(({ e, r }) => [key(e), r!]));
        setEntities(prev => prev.map(x => {
          const r = byKey.get(key(x));
          return r ? { ...x, lat: r.lat, lng: r.lng, precision: r.precision } : x;
        }));
        setDone(d => d + chunk.length);
      }
      if (!cancelled) { setQueue([]); setDone(0); setFresh(false); }
    })();
    return () => { cancelled = true; };
  }, [queue, fresh]);

  const recalc = () => {
    // Ricalcola solo ciò che non è affidabile; mai le correzioni manuali né i civici esatti.
    const todo = entities.filter(e => e.address && e.precision !== 'manuale' && e.precision !== 'civico');
    if (todo.length === 0) { toast.info('Tutte le posizioni sono già precise'); return; }
    setDone(0);
    setFresh(true);
    setQueue(todo);
  };

  // ── Init mappa (una volta) ──
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      zoomControl: true,
      tapTolerance: 20,          // tocchi imprecisi col dito contano comunque come tap
      bounceAtZoomLimits: false,
      zoomSnap: 0.5,
    }).setView([43.7, 10.6], 9);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
      maxZoom: 19,
      keepBuffer: 4,             // tiene caricate più tile attorno: meno "buchi" trascinando
      crossOrigin: 'anonymous',
    }).addTo(map);
    const cluster = L.markerClusterGroup({
      showCoverageOnHover: false,
      spiderfyOnMaxZoom: true,   // pin sovrapposti: al tocco si aprono a ventaglio
      maxClusterRadius: 40,
      chunkedLoading: true,
    });
    map.addLayer(cluster);
    clusterRef.current = cluster;
    mapRef.current = map;
    // la mappa sta in una scheda che può cambiare dimensione (menu, rotazione)
    const ro = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    ro.observe(containerRef.current);
    return () => { ro.disconnect(); map.remove(); mapRef.current = null; clusterRef.current = null; };
  }, []);

  const onDragEnd = useCallback(async (e: MapEntity, marker: L.Marker) => {
    const { lat, lng } = marker.getLatLng();
    try {
      await savePosition(e, lat, lng, 'manuale');
      setEntities(prev => prev.map(x => key(x) === key(e) ? { ...x, lat, lng, precision: 'manuale' } : x));
      toast.success(`Posizione di "${e.title}" salvata`);
    } catch (err) {
      toast.error('Posizione non salvata: ' + (err as Error).message);
    }
  }, []);

  const visible = useMemo(
    () => entities.filter(e => enabled[e.type] && e.lat != null && e.lng != null && !(e.type === 'lead' && e.converted)),
    [entities, enabled],
  );

  // ── Disegna i pin ──
  useEffect(() => {
    const cluster = clusterRef.current, map = mapRef.current;
    if (!cluster || !map) return;
    cluster.clearLayers();
    const markers = visible.map(e => {
      const m = L.marker([e.lat!, e.lng!], { icon: pinIcon(TYPE_META[e.type].color, e.precision, editMode), draggable: editMode, keyboard: false });
      const prec = e.precision ? PRECISION_LABEL[e.precision] : 'Precisione non verificata: usa "Ricalcola"';
      const warn = e.precision === 'comune' || e.precision == null;
      m.bindPopup(
        `<div style="min-width:180px"><strong>${esc(e.title)}</strong><br>` +
        `<span style="color:#888">${TYPE_META[e.type].label}</span>` +
        (e.address ? `<br>📍 ${esc(e.address)}` : '') +
        (e.value > 0 ? `<br>${formatEuro(e.value)}` : '') +
        `<br><span style="font-size:11px;color:${warn ? '#d97706' : '#16a34a'}">${prec}</span>` +
        (warn ? `<br><span style="font-size:11px;color:#888">Attiva "Sposta pin" e trascinalo nel punto giusto.</span>` : '') +
        `</div>`,
      );
      if (editMode) m.on('dragend', () => onDragEnd(e, m));
      return m;
    });
    cluster.addLayers(markers);
    // Inquadra UNA volta (o quando cambiano i filtri), mai mentre arrivano le
    // posizioni: prima la mappa saltava sotto il dito a ogni indirizzo trovato.
    if (!fittedRef.current && markers.length > 0 && !loading) {
      map.fitBounds(L.latLngBounds(visible.map(e => [e.lat!, e.lng!] as [number, number])), { padding: [40, 40], maxZoom: 13 });
      fittedRef.current = true;
    }
  }, [visible, editMode, loading, onDragEnd]);

  const toggleType = (t: EntityType, v: boolean) => {
    fittedRef.current = false; // ricentra sui filtri scelti
    setEnabled(prev => ({ ...prev, [t]: v }));
  };

  // ── Conversione per zona (comune) ──
  const zones = useMemo(() => {
    const byCity = new Map<string, { leads: number; won: number; transato: number }>();
    for (const e of entities) {
      const city = (e.city || '—').trim() || '—';
      const z = byCity.get(city) ?? { leads: 0, won: 0, transato: 0 };
      if (e.type === 'lead') { z.leads += 1; if (e.won) z.won += 1; }
      if (e.type === 'ordine') z.transato += e.value;
      byCity.set(city, z);
    }
    return [...byCity.entries()]
      .map(([city, z]) => ({ city, ...z, conv: z.leads > 0 ? Math.round((z.won / z.leads) * 100) : null }))
      .filter(z => z.city !== '—' || z.transato > 0 || z.leads > 0)
      .sort((a, b) => b.transato - a.transato);
  }, [entities]);

  const approxCount = entities.filter(e => e.lat != null && (e.precision === 'comune' || e.precision == null)).length;
  const missingCount = entities.filter(e => e.address && e.lat == null && queue.every(q => key(q) !== key(e))).length;
  const working = queue.length > 0;

  return (
    <AppLayout>
      <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-xl font-bold font-heading text-foreground">Mappa territoriale</h1>
            <p className="text-sm text-muted-foreground">Clienti, lead e ordini geolocalizzati — conversione per zona.</p>
          </div>
          <div className="flex items-center gap-x-4 gap-y-2 flex-wrap" data-tour="map-controls">
            {(Object.keys(TYPE_META) as EntityType[]).map(t => (
              <label key={t} className="flex items-center gap-1.5 text-sm cursor-pointer py-1">
                <Checkbox checked={enabled[t]} onCheckedChange={v => toggleType(t, !!v)} />
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: TYPE_META[t].color }} />
                {TYPE_META[t].label}
              </label>
            ))}
            <Button variant={editMode ? 'default' : 'outline'} size="sm" className="gap-1.5" onClick={() => setEditMode(m => !m)}>
              <Move className="h-4 w-4" /> {editMode ? 'Fine spostamento' : 'Sposta pin'}
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={recalc} disabled={working}>
              <RefreshCw className={`h-4 w-4 ${working ? 'animate-spin' : ''}`} /> Ricalcola posizioni
            </Button>
          </div>
        </div>

        {(approxCount > 0 || missingCount > 0) && !working && (
          <p className="text-xs text-muted-foreground">
            {approxCount > 0 && <>⚠️ {approxCount} {approxCount === 1 ? 'posizione è approssimativa' : 'posizioni sono approssimative'} (pin con "~"). </>}
            {missingCount > 0 && <>{missingCount} {missingCount === 1 ? 'indirizzo non trovato' : 'indirizzi non trovati'}: verifica che via e comune siano scritti correttamente. </>}
            Puoi correggerle con "Sposta pin".
          </p>
        )}

        <Card>
          <CardContent className="p-0">
            <div className="relative" data-tour="map-canvas">
              <div ref={containerRef} className="w-full rounded-lg overflow-hidden h-[62vh] min-h-[360px] max-h-[640px]" />
              {working && (
                <div className="absolute bottom-2 left-2 z-[500] rounded bg-background/90 px-2.5 py-1 text-xs text-foreground backdrop-blur shadow">
                  Calcolo posizioni… {done}/{queue.length}
                </div>
              )}
              {editMode && (
                <div className="absolute top-2 left-1/2 -translate-x-1/2 z-[500] rounded bg-accent px-3 py-1 text-xs font-medium text-accent-foreground shadow">
                  Trascina un pin nel punto giusto: la posizione viene salvata
                </div>
              )}
              {loading && (
                <div className="absolute top-2 left-1/2 -translate-x-1/2 z-[500] rounded-full bg-background/90 px-3 py-1 text-xs text-muted-foreground shadow backdrop-blur">
                  Caricamento dati…
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card data-tour="map-zones">
          <CardHeader><CardTitle className="font-heading text-base">Conversione per zona</CardTitle></CardHeader>
          <CardContent className="overflow-x-auto">
            {zones.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nessun dato per zona.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Comune</TableHead>
                    <TableHead className="text-right">Lead</TableHead>
                    <TableHead className="text-right">Vinti</TableHead>
                    <TableHead className="text-right">Conversione</TableHead>
                    <TableHead className="text-right">Transato</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {zones.map(z => (
                    <TableRow key={z.city}>
                      <TableCell className="font-medium">{z.city}</TableCell>
                      <TableCell className="text-right">{z.leads}</TableCell>
                      <TableCell className="text-right">{z.won}</TableCell>
                      <TableCell className="text-right">{z.conv != null ? `${z.conv}%` : '—'}</TableCell>
                      <TableCell className="text-right font-semibold text-accent">{z.transato > 0 ? formatEuro(z.transato) : '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
