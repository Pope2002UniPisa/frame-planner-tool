import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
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
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { HardHat, Plus, MapPin } from 'lucide-react';
import { toast } from 'sonner';
import { LoadingSpinner } from '@/components/LoadingSpinner';

type Cantiere = Database['public']['Tables']['cantieri']['Row'];

const STATUS_LABEL: Record<string, string> = {
  pianificato: 'Pianificato', in_corso: 'In corso', sospeso: 'Sospeso', completato: 'Completato',
};
const STATUS_CLASS: Record<string, string> = {
  pianificato: 'bg-muted text-muted-foreground',
  in_corso: 'bg-accent/15 text-accent',
  sospeso: 'bg-warning/15 text-warning',
  completato: 'bg-success/15 text-success',
};

export default function Cantieri() {
  const { user, loading } = useAuth();
  const { isAdmin, loading: adminLoading } = useAdminCheck();
  const navigate = useNavigate();

  const [rows, setRows] = useState<Cantiere[]>([]);
  const [busy, setBusy] = useState(true);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form nuovo cantiere
  const [title, setTitle] = useState('');
  const [clientName, setClientName] = useState('');
  const [comune, setComune] = useState('');
  const [provincia, setProvincia] = useState('');
  const [status, setStatus] = useState('pianificato');
  const [dataInizio, setDataInizio] = useState('');
  const [note, setNote] = useState('');

  const load = async () => {
    setBusy(true);
    const { data, error } = await supabase.from('cantieri').select('*').order('created_at', { ascending: false });
    if (error) toast.error(error.message);
    setRows((data as Cantiere[]) ?? []);
    setBusy(false);
  };

  useEffect(() => { if (isAdmin) load(); }, [isAdmin]);

  const resetForm = () => {
    setTitle(''); setClientName(''); setComune(''); setProvincia(''); setStatus('pianificato'); setDataInizio(''); setNote('');
  };

  const create = async () => {
    if (!title.trim()) { toast.error('Il titolo è obbligatorio'); return; }
    setSaving(true);
    const { data, error } = await supabase.from('cantieri').insert({
      title: title.trim(),
      client_name: clientName.trim() || null,
      comune: comune.trim() || null,
      provincia: provincia.trim() || null,
      status,
      data_inizio: dataInizio || null,
      note: note.trim() || null,
    }).select('id').single();
    setSaving(false);
    if (error || !data) { toast.error(error?.message ?? 'Errore'); return; }
    toast.success('Cantiere creato');
    setOpen(false); resetForm();
    navigate(`/cantieri/${data.id}`);
  };

  if (loading || adminLoading) return <LoadingSpinner />;
  if (!user) return <Navigate to="/auth" replace />;
  if (!isAdmin) return <Navigate to="/dashboard" replace />;

  return (
    <AppLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <HardHat className="h-6 w-6 text-accent shrink-0" />
            <div className="min-w-0">
              <h1 className="text-2xl leading-none">Cantieri</h1>
              <p className="text-xs text-muted-foreground mt-1">Gestione interna dei cantieri diretti — solo portale aziendale</p>
            </div>
          </div>
          <Button className="gap-1.5" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Nuovo cantiere</Button>
        </div>

        {busy ? (
          <div className="space-y-3">{[1, 2, 3].map(i => <div key={i} className="h-20 animate-pulse rounded-xl bg-muted" />)}</div>
        ) : rows.length === 0 ? (
          <Card><CardContent className="py-14 text-center">
            <HardHat className="h-8 w-8 mx-auto text-muted-foreground/50 mb-3" />
            <p className="text-sm text-muted-foreground">Nessun cantiere. Crea il primo con “Nuovo cantiere”.</p>
          </CardContent></Card>
        ) : (
          <div className="space-y-2.5">
            {rows.map(c => (
              <button key={c.id} onClick={() => navigate(`/cantieri/${c.id}`)}
                className="w-full text-left rounded-xl border border-border bg-card px-4 py-3.5 hover:bg-muted/40 transition-colors">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <p className="font-medium text-foreground truncate">{c.title}</p>
                    <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-2 flex-wrap">
                      {c.client_name && <span>{c.client_name}</span>}
                      {(c.comune || c.provincia) && (
                        <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{[c.comune, c.provincia].filter(Boolean).join(' ')}</span>
                      )}
                      {c.data_inizio && <span>inizio {c.data_inizio}</span>}
                    </p>
                  </div>
                  <Badge className={`text-[10px] ${STATUS_CLASS[c.status] ?? ''}`} variant="secondary">{STATUS_LABEL[c.status] ?? c.status}</Badge>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Dialog nuovo cantiere */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle className="font-heading">Nuovo cantiere</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="label-luxury">Titolo *</Label>
              <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="Es. Ristrutturazione Villa Rossi" />
            </div>
            <div className="space-y-1.5">
              <Label className="label-luxury">Committente</Label>
              <Input value={clientName} onChange={e => setClientName(e.target.value)} placeholder="Nome cliente" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1.5"><Label className="label-luxury">Comune</Label><Input value={comune} onChange={e => setComune(e.target.value)} /></div>
              <div className="space-y-1.5"><Label className="label-luxury">Prov.</Label><Input value={provincia} onChange={e => setProvincia(e.target.value)} maxLength={2} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="label-luxury">Stato</Label>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(STATUS_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5"><Label className="label-luxury">Data inizio</Label><Input type="date" value={dataInizio} onChange={e => setDataInizio(e.target.value)} /></div>
            </div>
            <div className="space-y-1.5"><Label className="label-luxury">Note</Label><Textarea value={note} onChange={e => setNote(e.target.value)} rows={2} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Annulla</Button>
            <Button onClick={create} disabled={saving}>{saving ? 'Creazione…' : 'Crea cantiere'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
