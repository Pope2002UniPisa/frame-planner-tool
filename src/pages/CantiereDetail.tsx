import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/lib/auth';
import { useAdminCheck } from '@/hooks/useAdminCheck';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import AppLayout from '@/components/AppLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ArrowLeft, Plus, Trash2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { formatEuro } from '@/lib/format';
import { uploadCantiereFile, signCantiereFile, removeCantiereFile } from '@/lib/cantiereStorage';
import { geocodeAddress, buildAddress } from '@/lib/geocode';
import { fetchMeteo, weatherLabel, type Meteo } from '@/lib/meteo';

type Cantiere = Database['public']['Tables']['cantieri']['Row'];
/* eslint-disable @typescript-eslint/no-explicit-any */
const sb = supabase as any; // client generico per le tabelle figlie (CRUD uniforme)

const STATUS = [
  { value: 'pianificato', label: 'Pianificato' }, { value: 'in_corso', label: 'In corso' },
  { value: 'sospeso', label: 'Sospeso' }, { value: 'completato', label: 'Completato' },
];
const RUOLI = ['elettricista','idraulico','geometra','ingegnere','architetto','muratore','serramentista','altro'].map(v => ({ value: v, label: v }));
const DOC_TIPI = ['permesso','contratto','pratica','rischio_idrogeologico','vincolo','regolarita','catasto','altro'].map(v => ({ value: v, label: v.replace('_',' ') }));
const LAVORO_STATI = ['da_fare','in_corso','completato','annullato'].map(v => ({ value: v, label: v.replace('_',' ') }));
const PRODOTTO_STATI = ['previsto','ordinato','consegnato','installato'].map(v => ({ value: v, label: v }));
const RILIEVO_TIPI = ['roomplan','lidar','fotogrammetria','laser_scanner','manuale'].map(v => ({ value: v, label: v.replace('_',' ') }));
const COSTO_CAT = ['materiali','manodopera','professionisti','oneri','trasporto','altro'].map(v => ({ value: v, label: v }));

export default function CantiereDetail() {
  const { id } = useParams<{ id: string }>();
  const { user, loading } = useAuth();
  const { isAdmin, loading: adminLoading } = useAdminCheck();
  const navigate = useNavigate();

  const [c, setC] = useState<Cantiere | null>(null);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setBusy(true);
    const { data } = await supabase.from('cantieri').select('*').eq('id', id).single();
    setC((data as Cantiere) ?? null);
    setBusy(false);
  }, [id]);

  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  const patch = (p: Partial<Cantiere>) => setC(prev => prev ? { ...prev, ...p } : prev);

  const saveAnagrafica = async () => {
    if (!c) return;
    setSaving(true);
    const { error } = await supabase.from('cantieri').update({
      title: c.title, client_name: c.client_name, address: c.address, comune: c.comune, provincia: c.provincia,
      catasto_foglio: c.catasto_foglio, catasto_particella: c.catasto_particella, catasto_subalterno: c.catasto_subalterno,
      catasto_link: c.catasto_link, status: c.status, data_inizio: c.data_inizio, data_fine_prevista: c.data_fine_prevista,
      ricavo_previsto: c.ricavo_previsto, note: c.note, lat: c.lat, lon: c.lon,
    }).eq('id', c.id);
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success('Cantiere aggiornato');
  };

  if (loading || adminLoading) return <LoadingSpinner />;
  if (!user) return <Navigate to="/auth" replace />;
  if (!isAdmin) return <Navigate to="/dashboard" replace />;
  if (busy) return <AppLayout><div className="p-8 max-w-4xl mx-auto"><div className="h-40 animate-pulse rounded-xl bg-muted" /></div></AppLayout>;
  if (!c) return <AppLayout><div className="p-8 max-w-4xl mx-auto text-center text-muted-foreground">Cantiere non trovato.</div></AppLayout>;

  return (
    <AppLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto">
        <div className="flex items-center gap-3 mb-5">
          <Button variant="ghost" size="sm" className="gap-1.5 -ml-2 text-muted-foreground" onClick={() => navigate('/cantieri')}>
            <ArrowLeft className="h-4 w-4" /> Cantieri
          </Button>
          <h1 className="text-2xl leading-none truncate">{c.title}</h1>
        </div>

        <Tabs defaultValue="anagrafica">
          <TabsList className="flex flex-wrap h-auto">
            <TabsTrigger value="anagrafica">Anagrafica &amp; Catasto</TabsTrigger>
            <TabsTrigger value="costi">Costi &amp; Margine</TabsTrigger>
            <TabsTrigger value="professionisti">Professionisti</TabsTrigger>
            <TabsTrigger value="lavori">Calendario lavori</TabsTrigger>
            <TabsTrigger value="documenti">Documenti</TabsTrigger>
            <TabsTrigger value="verifiche">Regolarità</TabsTrigger>
            <TabsTrigger value="assicurazioni">Assicurazioni</TabsTrigger>
            <TabsTrigger value="prodotti">Prodotti</TabsTrigger>
            <TabsTrigger value="rilievi">Rilievi 3D</TabsTrigger>
            <TabsTrigger value="foto">Foto</TabsTrigger>
          </TabsList>

          {/* Anagrafica & Catasto */}
          <TabsContent value="anagrafica" className="mt-4">
            <MeteoWidget c={c} onLatLon={(lat, lon) => patch({ lat, lon })} />
            <Card><CardContent className="p-5 space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Titolo"><Input value={c.title ?? ''} onChange={e => patch({ title: e.target.value })} /></Field>
                <Field label="Committente"><Input value={c.client_name ?? ''} onChange={e => patch({ client_name: e.target.value })} /></Field>
                <Field label="Indirizzo"><Input value={c.address ?? ''} onChange={e => patch({ address: e.target.value })} /></Field>
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2"><Field label="Comune"><Input value={c.comune ?? ''} onChange={e => patch({ comune: e.target.value })} /></Field></div>
                  <Field label="Prov."><Input value={c.provincia ?? ''} maxLength={2} onChange={e => patch({ provincia: e.target.value })} /></Field>
                </div>
                <Field label="Stato">
                  <Select value={c.status} onValueChange={v => patch({ status: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{STATUS.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Inizio"><Input type="date" value={c.data_inizio ?? ''} onChange={e => patch({ data_inizio: e.target.value || null })} /></Field>
                  <Field label="Fine prevista"><Input type="date" value={c.data_fine_prevista ?? ''} onChange={e => patch({ data_fine_prevista: e.target.value || null })} /></Field>
                </div>
              </div>

              <div className="pt-2">
                <p className="label-luxury mb-2">Dati catastali</p>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Foglio"><Input value={c.catasto_foglio ?? ''} onChange={e => patch({ catasto_foglio: e.target.value })} /></Field>
                  <Field label="Particella"><Input value={c.catasto_particella ?? ''} onChange={e => patch({ catasto_particella: e.target.value })} /></Field>
                  <Field label="Subalterno"><Input value={c.catasto_subalterno ?? ''} onChange={e => patch({ catasto_subalterno: e.target.value })} /></Field>
                </div>
                <div className="mt-2"><Field label="Link atti ufficiali (visura/atto)"><Input value={c.catasto_link ?? ''} onChange={e => patch({ catasto_link: e.target.value })} placeholder="https://…" /></Field></div>
              </div>

              <Field label="Ricavo previsto (€) — per il margine">
                <Input type="number" value={c.ricavo_previsto ?? ''} onChange={e => patch({ ricavo_previsto: e.target.value === '' ? null : Number(e.target.value) })} />
              </Field>
              <Field label="Note"><Textarea value={c.note ?? ''} rows={2} onChange={e => patch({ note: e.target.value })} /></Field>

              <Button onClick={saveAnagrafica} disabled={saving} className="gap-1.5"><Save className="h-4 w-4" /> {saving ? 'Salvataggio…' : 'Salva'}</Button>
            </CardContent></Card>
          </TabsContent>

          {/* Costi & Margine */}
          <TabsContent value="costi" className="mt-4"><CostiSection cantiereId={c.id} ricavo={c.ricavo_previsto} /></TabsContent>

          {/* Verifiche regolarità */}
          <TabsContent value="verifiche" className="mt-4"><VerificheSection cantiereId={c.id} /></TabsContent>

          {/* Sezioni figlie generiche */}
          <TabsContent value="professionisti" className="mt-4">
            <ChildSection cantiereId={c.id} table="cantiere_professionisti" title="professionista"
              fields={[
                { key: 'nome', label: 'Nome', required: true },
                { key: 'ruolo', label: 'Ruolo', type: 'select', options: RUOLI },
                { key: 'telefono', label: 'Telefono' }, { key: 'email', label: 'Email' },
                { key: 'note', label: 'Note', type: 'textarea' },
              ]}
              primary="nome" secondary={r => r.ruolo} />
          </TabsContent>

          <TabsContent value="lavori" className="mt-4">
            <ChildSection cantiereId={c.id} table="cantiere_lavori" title="lavoro" orderBy="data_inizio"
              fields={[
                { key: 'titolo', label: 'Titolo', required: true },
                { key: 'data_inizio', label: 'Inizio', type: 'date' }, { key: 'data_fine', label: 'Fine', type: 'date' },
                { key: 'stato', label: 'Stato', type: 'select', options: LAVORO_STATI, default: 'da_fare' },
                { key: 'descrizione', label: 'Descrizione', type: 'textarea' },
              ]}
              primary="titolo" secondary={r => [r.data_inizio, r.stato].filter(Boolean).join(' · ')} />
          </TabsContent>

          <TabsContent value="documenti" className="mt-4">
            <ChildSection cantiereId={c.id} table="cantiere_documenti" title="documento"
              fields={[
                { key: 'nome', label: 'Nome', required: true },
                { key: 'tipo', label: 'Tipo', type: 'select', options: DOC_TIPI, default: 'altro' },
                { key: 'link', label: 'Link esterno', placeholder: 'https://…' },
                { key: 'file_path', label: 'File (upload)', type: 'file' },
                { key: 'scadenza', label: 'Scadenza', type: 'date' },
                { key: 'note', label: 'Note', type: 'textarea' },
              ]}
              primary="nome" secondary={r => [r.tipo, r.scadenza && `scad. ${r.scadenza}`].filter(Boolean).join(' · ')} />
          </TabsContent>

          <TabsContent value="assicurazioni" className="mt-4">
            <ChildSection cantiereId={c.id} table="cantiere_assicurazioni" title="polizza"
              fields={[
                { key: 'compagnia', label: 'Compagnia' }, { key: 'numero_polizza', label: 'N° polizza' },
                { key: 'tipo', label: 'Tipo' }, { key: 'massimale', label: 'Massimale (€)', type: 'number' },
                { key: 'data_scadenza', label: 'Scadenza', type: 'date' },
                { key: 'file_path', label: 'File polizza (upload)', type: 'file' },
                { key: 'note', label: 'Note', type: 'textarea' },
              ]}
              primary="compagnia" secondary={r => [r.numero_polizza, r.data_scadenza && `scad. ${r.data_scadenza}`].filter(Boolean).join(' · ')} />
          </TabsContent>

          <TabsContent value="prodotti" className="mt-4">
            <ChildSection cantiereId={c.id} table="cantiere_prodotti" title="prodotto"
              fields={[
                { key: 'descrizione', label: 'Descrizione', required: true },
                { key: 'quantita', label: 'Q.tà', type: 'number', default: 1 }, { key: 'unita', label: 'Unità', default: 'pz' },
                { key: 'stato', label: 'Stato', type: 'select', options: PRODOTTO_STATI, default: 'previsto' },
                { key: 'note', label: 'Note', type: 'textarea' },
              ]}
              primary="descrizione" secondary={r => [r.quantita && `${r.quantita} ${r.unita ?? ''}`, r.stato].filter(Boolean).join(' · ')} />
          </TabsContent>

          <TabsContent value="rilievi" className="mt-4">
            <p className="text-xs text-muted-foreground mb-3">Rilievi con <strong>scanner professionali</strong> (es. Leica BLK). Carica qui il file scan / nuvola di punti; la visualizzazione/quotatura via viewer CAD (APS) arriverà con l'account Autodesk.</p>
            <ChildSection cantiereId={c.id} table="cantiere_rilievi" title="rilievo"
              fields={[
                { key: 'tipo', label: 'Tipo', type: 'select', options: RILIEVO_TIPI, default: 'manuale' },
                { key: 'strumento', label: 'Strumento', placeholder: 'es. Leica BLK360, scanner laser' },
                { key: 'file_path', label: 'File scan/nuvola punti (upload)', type: 'file' },
                { key: 'planimetria_path', label: 'Link esterno (opz)', placeholder: 'https://…' },
                { key: 'note', label: 'Note', type: 'textarea' },
              ]}
              primary="tipo" secondary={r => r.strumento} />
          </TabsContent>

          <TabsContent value="foto" className="mt-4"><FotoSection cantiereId={c.id} clientId={c.client_id} /></TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="space-y-1.5"><Label className="label-luxury">{label}</Label>{children}</div>;
}

// ─── Meteo del cantiere (geocode indirizzo → Open-Meteo) ─────────────────────
function MeteoWidget({ c, onLatLon }: { c: Cantiere; onLatLon: (lat: number, lon: number) => void }) {
  const [meteo, setMeteo] = useState<Meteo | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const run = useCallback(async () => {
    setLoading(true); setMsg(null);
    let lat = c.lat; let lon = c.lon;
    if (lat == null || lon == null) {
      const addr = buildAddress({ address: c.address, city: c.comune });
      if (!addr) { setMsg('Aggiungi indirizzo o comune (e salva) per vedere il meteo.'); setLoading(false); return; }
      const g = await geocodeAddress(c.address || c.comune || '', c.comune);
      if (!g) { setMsg('Posizione non trovata dall\'indirizzo.'); setLoading(false); return; }
      lat = g.lat; lon = g.lng;
      await supabase.from('cantieri').update({ lat, lon }).eq('id', c.id);
      onLatLon(lat, lon);
    }
    const m = await fetchMeteo(lat!, lon!);
    setMeteo(m);
    if (!m) setMsg('Meteo non disponibile.');
    setLoading(false);
  }, [c.id, c.lat, c.lon, c.address, c.comune, onLatLon]);

  useEffect(() => { run(); }, [run]);

  return (
    <Card className="mb-4"><CardContent className="p-4">
      {loading ? (
        <p className="text-xs text-muted-foreground">Meteo…</p>
      ) : meteo ? (
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-2.5">
            <span className="text-3xl leading-none">{weatherLabel(meteo.now.code).emoji}</span>
            <div>
              <p className="text-xl font-semibold leading-none tabular-nums">{Math.round(meteo.now.temp)}°</p>
              <p className="text-xs text-muted-foreground mt-0.5">{weatherLabel(meteo.now.code).label} · vento {Math.round(meteo.now.wind)} km/h</p>
            </div>
          </div>
          <div className="flex gap-4 ml-auto">
            {meteo.days.map(d => (
              <div key={d.date} className="text-center">
                <p className="text-[10px] text-muted-foreground uppercase">{new Date(d.date).toLocaleDateString('it-IT', { weekday: 'short' })}</p>
                <p className="text-base leading-none my-0.5">{weatherLabel(d.code).emoji}</p>
                <p className="text-[11px] tabular-nums"><span className="font-medium">{Math.round(d.tmax)}°</span> <span className="text-muted-foreground">{Math.round(d.tmin)}°</span></p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{msg ?? 'Meteo non disponibile.'}</p>
          <Button variant="outline" size="sm" onClick={run}>Riprova</Button>
        </div>
      )}
    </CardContent></Card>
  );
}

// ─── Costi & Margine ─────────────────────────────────────────────────────────
function CostiSection({ cantiereId, ricavo }: { cantiereId: string; ricavo: number | null }) {
  const [rows, setRows] = useState<any[]>([]);
  const [voce, setVoce] = useState(''); const [categoria, setCategoria] = useState('materiali'); const [importo, setImporto] = useState('');
  const load = useCallback(async () => {
    const { data } = await sb.from('cantiere_costi').select('*').eq('cantiere_id', cantiereId).order('created_at', { ascending: false });
    setRows(data ?? []);
  }, [cantiereId]);
  useEffect(() => { load(); }, [load]);
  const total = useMemo(() => rows.reduce((s, r) => s + (Number(r.importo) || 0), 0), [rows]);
  const margine = (Number(ricavo) || 0) - total;
  const add = async () => {
    if (!voce.trim()) { toast.error('Voce obbligatoria'); return; }
    const { error } = await sb.from('cantiere_costi').insert({ cantiere_id: cantiereId, voce: voce.trim(), categoria, importo: Number(importo) || 0 });
    if (error) { toast.error(error.message); return; }
    setVoce(''); setImporto(''); load();
  };
  const del = async (rid: string) => { await sb.from('cantiere_costi').delete().eq('id', rid); load(); };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Card><CardContent className="p-4"><p className="label-luxury">Ricavo previsto</p><p className="text-lg font-semibold mt-1">{formatEuro(Number(ricavo) || 0)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="label-luxury">Costi totali</p><p className="text-lg font-semibold mt-1">{formatEuro(total)}</p></CardContent></Card>
        <Card className="border-accent/30"><CardContent className="p-4"><p className="label-luxury">Margine</p><p className={`text-lg font-semibold mt-1 ${margine < 0 ? 'text-destructive' : 'text-accent'}`}>{formatEuro(margine)}</p></CardContent></Card>
      </div>
      <Card><CardContent className="p-4 space-y-3">
        <div className="grid grid-cols-12 gap-2 items-end">
          <div className="col-span-5"><Field label="Voce di costo"><Input value={voce} onChange={e => setVoce(e.target.value)} /></Field></div>
          <div className="col-span-4"><Field label="Categoria"><Select value={categoria} onValueChange={setCategoria}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{COSTO_CAT.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent></Select></Field></div>
          <div className="col-span-2"><Field label="Importo €"><Input type="number" value={importo} onChange={e => setImporto(e.target.value)} /></Field></div>
          <div className="col-span-1"><Button size="icon" onClick={add}><Plus className="h-4 w-4" /></Button></div>
        </div>
        {rows.map(r => (
          <div key={r.id} className="flex items-center justify-between text-sm border-t border-border pt-2">
            <span>{r.voce} <span className="text-muted-foreground text-xs">· {r.categoria}</span></span>
            <span className="flex items-center gap-3"><span className="tabular-nums">{formatEuro(Number(r.importo) || 0)}</span>
              <button onClick={() => del(r.id)} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button></span>
          </div>
        ))}
        {rows.length === 0 && <p className="text-xs text-muted-foreground">Nessun costo registrato.</p>}
      </CardContent></Card>
    </div>
  );
}

// ─── Verifiche regolarità (checklist) ────────────────────────────────────────
function VerificheSection({ cantiereId }: { cantiereId: string }) {
  const [rows, setRows] = useState<any[]>([]);
  const [voce, setVoce] = useState('');
  const load = useCallback(async () => {
    const { data } = await sb.from('cantiere_verifiche').select('*').eq('cantiere_id', cantiereId).order('created_at');
    setRows(data ?? []);
  }, [cantiereId]);
  useEffect(() => { load(); }, [load]);
  const add = async () => {
    if (!voce.trim()) return;
    const { error } = await sb.from('cantiere_verifiche').insert({ cantiere_id: cantiereId, voce: voce.trim() });
    if (error) { toast.error(error.message); return; }
    setVoce(''); load();
  };
  const setEsito = async (rid: string, esito: string) => { await sb.from('cantiere_verifiche').update({ esito }).eq('id', rid); load(); };
  const del = async (rid: string) => { await sb.from('cantiere_verifiche').delete().eq('id', rid); load(); };
  const ESITI = [{ value: 'da_verificare', label: 'Da verificare' }, { value: 'ok', label: 'OK' }, { value: 'ko', label: 'KO' }, { value: 'na', label: 'N/A' }];
  return (
    <Card><CardContent className="p-4 space-y-3">
      <p className="text-xs text-muted-foreground">Regolarità da chiarire <strong>prima</strong> di iniziare il cantiere.</p>
      <div className="flex gap-2">
        <Input value={voce} onChange={e => setVoce(e.target.value)} placeholder="Es. Titolo edilizio, Conformità catastale…" onKeyDown={e => e.key === 'Enter' && add()} />
        <Button size="icon" onClick={add}><Plus className="h-4 w-4" /></Button>
      </div>
      {rows.map(r => (
        <div key={r.id} className="flex items-center justify-between gap-2 border-t border-border pt-2">
          <span className="text-sm">{r.voce}</span>
          <span className="flex items-center gap-2">
            <Select value={r.esito} onValueChange={v => setEsito(r.id, v)}>
              <SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger>
              <SelectContent>{ESITI.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
            </Select>
            <button onClick={() => del(r.id)} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
          </span>
        </div>
      ))}
      {rows.length === 0 && <p className="text-xs text-muted-foreground">Nessuna verifica.</p>}
    </CardContent></Card>
  );
}

// ─── Sezione figlia generica (list + add + delete) ───────────────────────────
type FieldDef = { key: string; label: string; type?: 'text' | 'number' | 'date' | 'select' | 'textarea' | 'file'; options?: { value: string; label: string }[]; required?: boolean; placeholder?: string; default?: string | number };
function ChildSection({ cantiereId, table, title, fields, primary, secondary, orderBy }:
  { cantiereId: string; table: string; title: string; fields: FieldDef[]; primary: string; secondary?: (r: any) => string; orderBy?: string }) {
  const [rows, setRows] = useState<any[]>([]);
  const initial = useMemo(() => Object.fromEntries(fields.map(f => [f.key, f.default ?? ''])), [fields]);
  const [form, setForm] = useState<Record<string, any>>(initial);
  const [adding, setAdding] = useState(false);
  const load = useCallback(async () => {
    const q = sb.from(table).select('*').eq('cantiere_id', cantiereId);
    const { data } = await (orderBy ? q.order(orderBy, { ascending: true }) : q.order('created_at', { ascending: false }));
    setRows(data ?? []);
  }, [table, cantiereId, orderBy]);
  useEffect(() => { load(); }, [load]);
  const add = async () => {
    for (const f of fields) if (f.required && !String(form[f.key] ?? '').trim()) { toast.error(`${f.label} obbligatorio`); return; }
    const payload: Record<string, any> = { cantiere_id: cantiereId };
    for (const f of fields) {
      const v = form[f.key];
      if (v === '' || v === undefined) continue;
      payload[f.key] = f.type === 'number' ? Number(v) : v;
    }
    const { error } = await sb.from(table).insert(payload);
    if (error) { toast.error(error.message); return; }
    setForm(initial); setAdding(false); load();
  };
  const del = async (rid: string) => { await sb.from(table).delete().eq('id', rid); load(); };
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setAdding(a => !a)}><Plus className="h-4 w-4" /> Aggiungi {title}</Button>
      </div>
      {adding && (
        <Card><CardContent className="p-4 grid sm:grid-cols-2 gap-3">
          {fields.map(f => (
            <div key={f.key} className={`space-y-1.5 ${f.type === 'textarea' ? 'sm:col-span-2' : ''}`}>
              <Label className="label-luxury">{f.label}{f.required ? ' *' : ''}</Label>
              {f.type === 'select' ? (
                <Select value={String(form[f.key] ?? '')} onValueChange={v => setForm(s => ({ ...s, [f.key]: v }))}>
                  <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                  <SelectContent>{(f.options ?? []).map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                </Select>
              ) : f.type === 'textarea' ? (
                <Textarea rows={2} value={form[f.key] ?? ''} onChange={e => setForm(s => ({ ...s, [f.key]: e.target.value }))} />
              ) : f.type === 'file' ? (
                <FileField cantiereId={cantiereId} subfolder={table} value={form[f.key]} onUploaded={path => setForm(s => ({ ...s, [f.key]: path }))} />
              ) : (
                <Input type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'} placeholder={f.placeholder}
                  value={form[f.key] ?? ''} onChange={e => setForm(s => ({ ...s, [f.key]: e.target.value }))} />
              )}
            </div>
          ))}
          <div className="sm:col-span-2 flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => { setForm(initial); setAdding(false); }}>Annulla</Button>
            <Button size="sm" onClick={add}>Aggiungi</Button>
          </div>
        </CardContent></Card>
      )}
      {rows.map(r => (
        <Card key={r.id}><CardContent className="p-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{r[primary] || '—'}</p>
            {secondary && <p className="text-xs text-muted-foreground mt-0.5 capitalize">{secondary(r)}</p>}
            {r.link && <a href={r.link} target="_blank" rel="noopener noreferrer" className="text-xs text-accent hover:underline block">apri link ↗</a>}
            {r.planimetria_path && (/^https?:\/\//.test(r.planimetria_path)
              ? <a href={r.planimetria_path} target="_blank" rel="noopener noreferrer" className="text-xs text-accent hover:underline block">apri planimetria ↗</a>
              : <SignedOpen path={r.planimetria_path} label="apri planimetria" />)}
            {r.file_path && <SignedOpen path={r.file_path} label="apri file" />}
            {r.note && <p className="text-xs text-muted-foreground mt-0.5">{r.note}</p>}
          </div>
          <button onClick={() => del(r.id)} className="text-muted-foreground hover:text-destructive shrink-0"><Trash2 className="h-4 w-4" /></button>
        </CardContent></Card>
      ))}
      {rows.length === 0 && !adding && <p className="text-xs text-muted-foreground text-center py-6">Nessun elemento.</p>}
    </div>
  );
}

// ─── Upload file su bucket + apertura via signed URL ─────────────────────────
function FileField({ cantiereId, subfolder, value, onUploaded }: { cantiereId: string; subfolder: string; value: any; onUploaded: (path: string) => void }) {
  const [up, setUp] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <input type="file" className="text-xs" disabled={up} onChange={async e => {
        const file = e.target.files?.[0]; if (!file) return;
        setUp(true);
        try { const path = await uploadCantiereFile(cantiereId, subfolder, file); onUploaded(path); toast.success('File caricato'); }
        catch (err: any) { toast.error(err?.message ?? 'Errore upload'); }
        finally { setUp(false); }
      }} />
      {up && <span className="text-xs text-muted-foreground">…</span>}
      {value && !up && <span className="text-xs text-accent">✓</span>}
    </div>
  );
}

function SignedOpen({ path, label }: { path: string; label: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let ok = true; signCantiereFile(path).then(u => { if (ok) setUrl(u); }); return () => { ok = false; }; }, [path]);
  if (!url) return <span className="text-xs text-muted-foreground block">{label}…</span>;
  return <a href={url} target="_blank" rel="noopener noreferrer" className="text-xs text-accent hover:underline block">{label} ↗</a>;
}

// ─── Foto avanzamento (upload + griglia) ─────────────────────────────────────
function FotoSection({ cantiereId, clientId }: { cantiereId: string; clientId: string | null }) {
  const [rows, setRows] = useState<any[]>([]);
  const [up, setUp] = useState(false);
  const load = useCallback(async () => {
    const { data } = await sb.from('cantiere_foto').select('*').eq('cantiere_id', cantiereId).order('created_at', { ascending: false });
    setRows(data ?? []);
  }, [cantiereId]);
  useEffect(() => { load(); }, [load]);
  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUp(true);
    for (const file of Array.from(files)) {
      try {
        const path = await uploadCantiereFile(cantiereId, 'foto', file);
        await sb.from('cantiere_foto').insert({ cantiere_id: cantiereId, end_client_id: clientId, image_path: path });
      } catch (err: any) { toast.error(err?.message ?? 'Errore upload'); }
    }
    setUp(false); load();
  };
  const del = async (r: any) => { await removeCantiereFile(r.image_path); await sb.from('cantiere_foto').delete().eq('id', r.id); load(); };
  return (
    <div className="space-y-4">
      <Card><CardContent className="p-5">
        <p className="text-sm font-medium mb-1">Foto avanzamento</p>
        <p className="text-xs text-muted-foreground mb-3">Caricate da noi; saranno visibili nell'account del cliente una volta attivo il portale cliente.</p>
        <label className="inline-flex items-center gap-2 rounded-lg border border-dashed border-border px-4 py-2.5 text-sm cursor-pointer hover:bg-muted/40">
          <Plus className="h-4 w-4" /> {up ? 'Caricamento…' : 'Carica foto'}
          <input type="file" accept="image/*" multiple className="hidden" disabled={up} onChange={e => onFiles(e.target.files)} />
        </label>
      </CardContent></Card>
      {rows.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {rows.map(r => <FotoThumb key={r.id} row={r} onDelete={() => del(r)} />)}
        </div>
      ) : <p className="text-xs text-muted-foreground text-center py-6">Nessuna foto.</p>}
    </div>
  );
}

function FotoThumb({ row, onDelete }: { row: any; onDelete: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let ok = true; signCantiereFile(row.image_path).then(u => { if (ok) setUrl(u); }); return () => { ok = false; }; }, [row.image_path]);
  return (
    <div className="group relative rounded-xl overflow-hidden border border-border bg-muted aspect-square">
      {url ? <img src={url} alt={row.caption ?? ''} className="w-full h-full object-cover" /> : <div className="w-full h-full animate-pulse" />}
      <button onClick={onDelete} className="absolute top-1.5 right-1.5 h-7 w-7 rounded-full bg-background/80 text-destructive opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"><Trash2 className="h-3.5 w-3.5" /></button>
    </div>
  );
}
