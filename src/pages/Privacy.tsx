import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, Trash2, ShieldCheck, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/integrations/supabase/client';
import { clearSupabaseCache } from '@/lib/swrFetch';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { LEGAL, DEVICE_STORAGE, PROCESSORS, privacyContact } from '@/lib/legal';

// Tabelle con i dati dell'utente (la RLS restituisce solo le SUE righe).
const EXPORT_TABLES = [
  'profiles', 'company_profile', 'measurements', 'status_history', 'appointments', 'leads', 'lead_activities',
  'end_clients', 'client_documents', 'dealer_quotes', 'payments', 'bank_movements', 'notifications',
  'sales_objectives', 'journal_entries', 'journal_lines', 'invoices_raw', 'assets', 'operation_events', 'agent_actions',
] as const;

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="space-y-2 scroll-mt-6">
      <h2 className="text-lg font-heading text-foreground">{title}</h2>
      <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

export default function Privacy() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [exporting, setExporting] = useState(false);
  const c = LEGAL.controller;
  const contact = privacyContact();

  const exportData = async () => {
    setExporting(true);
    try {
      const out: Record<string, unknown> = { esportato_il: new Date().toISOString(), account: { id: user!.id, email: user!.email } };
      for (const t of EXPORT_TABLES) {
        const { data, error } = await supabase.from(t as never).select('*');
        out[t] = error ? { errore: error.message } : data;
      }
      const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `measure-master-dati-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast.success('Esportazione completata');
    } catch (e) {
      toast.error('Esportazione non riuscita: ' + (e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const requestDeletion = () => {
    const subject = encodeURIComponent('Richiesta cancellazione account Measure Master');
    const body = encodeURIComponent(
      `Chiedo la cancellazione del mio account e dei dati personali collegati (art. 17 GDPR).\n\nAccount: ${user?.email}\nID: ${user?.id}\n\n` +
      'Sono consapevole che i documenti contabili/fiscali vanno conservati per gli obblighi di legge (art. 2220 c.c.) e verranno solo bloccati.',
    );
    window.location.href = `mailto:${contact}?subject=${subject}&body=${body}`;
  };

  const clearDevice = async () => {
    clearSupabaseCache();
    try {
      if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k);
      indexedDB.deleteDatabase('measuremaster-offline');
    } catch { /* best effort */ }
    ['mm-theme', 'mm-intro-seen', 'mm-privacy-notice'].forEach(k => localStorage.removeItem(k));
    await supabase.auth.signOut();
    toast.success('Dati locali cancellati da questo dispositivo');
    navigate('/auth');
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-3xl px-5 py-8 space-y-8">
        <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Indietro
        </button>

        <header className="space-y-1">
          <div className="flex items-center gap-2 text-accent"><ShieldCheck className="h-5 w-5" /><span className="text-xs font-semibold uppercase tracking-wider">Privacy</span></div>
          <h1 className="text-3xl font-heading text-foreground">Informativa privacy e cookie</h1>
          <p className="text-xs text-muted-foreground">Ultimo aggiornamento: {LEGAL.lastUpdate} · Regolamento UE 2016/679 (GDPR), D.Lgs. 196/2003, Linee guida cookie del Garante (10 giugno 2021)</p>
        </header>

        {user && (
          <Card>
            <CardHeader><CardTitle className="text-base font-heading">I tuoi dati</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" className="gap-1.5" onClick={exportData} disabled={exporting}>
                <Download className="h-4 w-4" /> {exporting ? 'Esportazione…' : 'Scarica i miei dati (JSON)'}
              </Button>
              <Button variant="outline" size="sm" className="gap-1.5" onClick={clearDevice}>
                <Trash2 className="h-4 w-4" /> Cancella i dati da questo dispositivo
              </Button>
              <Button variant="outline" size="sm" className="gap-1.5 text-destructive" onClick={requestDeletion}>
                <Mail className="h-4 w-4" /> Richiedi la cancellazione dell'account
              </Button>
            </CardContent>
          </Card>
        )}

        <Section title="1. Titolare del trattamento">
          <p><strong className="text-foreground">{c.name}</strong> — {c.address} — P.IVA {c.vat} — PEC <a className="underline" href={`mailto:${c.pec}`}>{c.pec}</a>.</p>
          <p>Per qualsiasi richiesta sulla privacy scrivi a <a className="underline" href={`mailto:${contact}`}>{contact}</a>.</p>
        </Section>

        <Section title="2. Quali dati trattiamo">
          <p><strong className="text-foreground">Dati dell'account</strong>: email, nome, azienda, telefono, codice cliente, logo.</p>
          <p><strong className="text-foreground">Dati di lavoro inseriti da te</strong>: misurazioni e foto, appuntamenti, lead, clienti finali (nome, indirizzo, contatti, P.IVA/codice SDI), preventivi, ordini, pagamenti, documenti contabili e fiscali, cantieri.</p>
          <p><strong className="text-foreground">Dati tecnici</strong>: indirizzo IP e log di accesso necessari al funzionamento e alla sicurezza.</p>
          <p>Non trattiamo categorie particolari di dati (salute, opinioni ecc.) e non facciamo profilazione né pubblicità.</p>
        </Section>

        <Section title="3. Perché e su quale base giuridica">
          <ul className="list-disc pl-5 space-y-1">
            <li><strong className="text-foreground">Fornire il portale</strong> (account, misure, preventivi, ordini, contabilità): esecuzione del contratto — art. 6.1.b GDPR.</li>
            <li><strong className="text-foreground">Obblighi fiscali e contabili</strong> (fatture, registri): obbligo di legge — art. 6.1.c.</li>
            <li><strong className="text-foreground">Sicurezza, prevenzione abusi, log</strong>: legittimo interesse — art. 6.1.f.</li>
            <li><strong className="text-foreground">Email e notifiche di servizio</strong> (stato ordini, promemoria): esecuzione del contratto.</li>
          </ul>
        </Section>

        <Section title="4. Dati dei tuoi clienti finali">
          <p>Per i dati dei tuoi clienti che inserisci nel portale <strong className="text-foreground">sei tu il titolare</strong>; {c.name} agisce come <strong className="text-foreground">responsabile del trattamento</strong> (art. 28 GDPR) e li tratta solo per fornirti il servizio. Ogni rivenditore vede esclusivamente i propri dati (isolamento a livello di database).</p>
        </Section>

        <Section title="5. Assistente AI (Silvia)">
          <p>Quando usi la chat, il testo del messaggio e i dati del portale strettamente necessari alla risposta vengono inviati al fornitore del modello AI indicato sotto. Silvia agisce <strong className="text-foreground">con i tuoi stessi permessi</strong> e chiede conferma prima di modificare dati. Ogni azione eseguita viene registrata.</p>
        </Section>

        <Section title="6. Fornitori e trasferimenti">
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-foreground"><tr><th className="p-2 text-left">Fornitore</th><th className="p-2 text-left">Servizio</th><th className="p-2 text-left">Dati</th><th className="p-2 text-left">Dove</th></tr></thead>
              <tbody>{PROCESSORS.map(p => (
                <tr key={p.name} className="border-t border-border"><td className="p-2 text-foreground">{p.name}</td><td className="p-2">{p.role}</td><td className="p-2">{p.data}</td><td className="p-2">{p.where}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <p>I trasferimenti extra-UE avvengono sulla base del Data Privacy Framework UE-USA o di clausole contrattuali standard.</p>
        </Section>

        <Section title="7. Per quanto tempo">
          <p>Dati dell'account e di lavoro: per tutta la durata del contratto e poi cancellati entro 90 giorni, salvo diversa richiesta. Documenti contabili e fiscali: 10 anni (art. 2220 c.c.). Log tecnici: massimo 12 mesi.</p>
        </Section>

        <Section id="cookie" title="8. Cookie e memoria del dispositivo">
          <p>Il portale usa <strong className="text-foreground">solo strumenti tecnici necessari</strong> al suo funzionamento. Non ci sono cookie di profilazione, di marketing né statistiche di terze parti, quindi <strong className="text-foreground">non serve il tuo consenso</strong> (art. 122 Codice Privacy, Linee guida del Garante 2021). Font e icone sono inclusi nell'app: nessuna connessione a Google Fonts o a CDN esterni.</p>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-foreground"><tr><th className="p-2 text-left">Nome</th><th className="p-2 text-left">Tipo</th><th className="p-2 text-left">A cosa serve</th><th className="p-2 text-left">Durata</th></tr></thead>
              <tbody>{DEVICE_STORAGE.map(s => (
                <tr key={s.name} className="border-t border-border"><td className="p-2 font-mono text-foreground">{s.name}</td><td className="p-2">{s.type}</td><td className="p-2">{s.purpose}</td><td className="p-2">{s.duration}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <p>Puoi cancellarli in qualsiasi momento dalle impostazioni del browser o con il pulsante "Cancella i dati da questo dispositivo" qui sopra (dopo l'accesso). Se in futuro aggiungeremo strumenti non tecnici, ti chiederemo prima il consenso.</p>
        </Section>

        <Section title="9. I tuoi diritti">
          <p>Puoi chiedere accesso, rettifica, cancellazione, limitazione, portabilità e opporti al trattamento (artt. 15–22 GDPR) scrivendo a <a className="underline" href={`mailto:${contact}`}>{contact}</a>. Rispondiamo entro 30 giorni. Hai inoltre diritto di proporre reclamo al <a className="underline" href="https://www.garanteprivacy.it" target="_blank" rel="noopener noreferrer">Garante per la protezione dei dati personali</a>.</p>
        </Section>

        <Section title="10. Sicurezza">
          <p>Connessioni cifrate (HTTPS), dati in data center UE, accesso ai dati separato per rivenditore a livello di database, foto e documenti in archivi privati con link temporanei, protezione da bot e traffico automatizzato.</p>
        </Section>

        <p className="pt-4 text-xs text-muted-foreground"><Link to="/" className="underline">Torna al portale</Link></p>
      </div>
    </div>
  );
}
