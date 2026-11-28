import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

type Settings = {
  briefing_enabled: boolean; briefing_email: boolean;
  lead_followup_enabled: boolean; lead_followup_days: number;
  payment_reminder_enabled: boolean; payment_reminder_days: number;
};
const DEFAULTS: Settings = { briefing_enabled: true, briefing_email: false, lead_followup_enabled: true, lead_followup_days: 7, payment_reminder_enabled: true, payment_reminder_days: 14 };

const TOOL_LABEL: Record<string, string> = {
  riepilogo_mattino: 'Riepilogo del mattino', followup_lead: 'Promemoria lead fermo',
  crea_appuntamento: 'Appuntamento creato', aggiorna_stato_misurazione: 'Stato misurazione',
  crea_lead: 'Lead creato', aggiorna_lead: 'Lead aggiornato', registra_pagamento: 'Incasso registrato', crea_promemoria: 'Promemoria',
};

/** Preferenze degli agenti programmati + registro di tutte le azioni AI. */
export default function AgentSettingsCard({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const { data: saved } = useQuery({
    queryKey: ['agentSettings', userId],
    queryFn: async () => {
      const { data } = await supabase.from('agent_settings').select('*').eq('user_id', userId).maybeSingle();
      return { ...DEFAULTS, ...(data ?? {}) } as Settings;
    },
  });
  const { data: log } = useQuery({
    queryKey: ['agentActions', userId],
    queryFn: async () => {
      const { data } = await supabase.from('agent_actions').select('id, source, tool, status, result, created_at')
        .eq('user_id', userId).order('created_at', { ascending: false }).limit(30);
      return data ?? [];
    },
  });
  const [s, setS] = useState<Settings>(DEFAULTS);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (saved) setS(saved); }, [saved]);

  const save = async () => {
    setSaving(true);
    const { error } = await supabase.from('agent_settings').upsert({ user_id: userId, ...s, updated_at: new Date().toISOString() });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success('Preferenze agenti salvate');
    qc.invalidateQueries({ queryKey: ['agentSettings', userId] });
  };

  const row = (label: string, desc: string, on: boolean, set: (v: boolean) => void, days?: { v: number; set: (n: number) => void }) => (
    <div className="flex items-start justify-between gap-4 py-3 border-b border-border last:border-0">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="text-xs text-muted-foreground">{desc}</p>
        {days && on && (
          <label className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
            dopo
            <Input type="number" min={1} max={180} value={days.v} onChange={e => days.set(Math.max(1, Math.min(180, Number(e.target.value) || 1)))} className="h-7 w-16 text-xs" />
            giorni
          </label>
        )}
      </div>
      <Switch checked={on} onCheckedChange={set} />
    </div>
  );

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="font-heading flex items-center gap-2"><Bot className="h-5 w-5 text-accent" /> Agenti automatici di Silvia</CardTitle>
          <CardDescription>Lavorano da soli ogni mattina e scrivono solo nei tuoi dati. Non contattano mai i tuoi clienti.</CardDescription>
        </CardHeader>
        <CardContent>
          {row('Riepilogo del mattino', 'Notifica con appuntamenti di oggi, lead da richiamare e incassi in sospeso.', s.briefing_enabled, v => setS({ ...s, briefing_enabled: v }))}
          {s.briefing_enabled && row('Riepilogo anche via email', 'Ricevi lo stesso riepilogo nella tua casella email.', s.briefing_email, v => setS({ ...s, briefing_email: v }))}
          {row('Follow-up lead fermi', 'Se un lead aperto non viene toccato, Silvia ti mette un promemoria di richiamo per oggi.', s.lead_followup_enabled, v => setS({ ...s, lead_followup_enabled: v }), { v: s.lead_followup_days, set: n => setS({ ...s, lead_followup_days: n }) })}
          {row('Incassi in sospeso', 'Segnala nel riepilogo gli ordini con acconto o saldo ancora da incassare.', s.payment_reminder_enabled, v => setS({ ...s, payment_reminder_enabled: v }), { v: s.payment_reminder_days, set: n => setS({ ...s, payment_reminder_days: n }) })}
          <Button className="mt-4" size="sm" onClick={save} disabled={saving}>{saving ? 'Salvataggio…' : 'Salva preferenze'}</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-base">Registro attività AI</CardTitle>
          <CardDescription>Tutto ciò che Silvia ha fatto, in chat (dopo la tua conferma) o in automatico.</CardDescription>
        </CardHeader>
        <CardContent>
          {!log?.length ? <p className="text-sm text-muted-foreground">Ancora nessuna attività.</p> : (
            <ul className="divide-y divide-border">
              {log.map(a => (
                <li key={a.id} className="py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">{TOOL_LABEL[a.tool] ?? a.tool}</span>
                    <span className="text-muted-foreground shrink-0">{new Date(a.created_at).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}</span>
                  </div>
                  <p className={a.status === 'errore' ? 'text-destructive' : 'text-muted-foreground'}>
                    {a.source === 'scheduler' ? '⏰ automatico · ' : '💬 chat · '}{a.result}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
