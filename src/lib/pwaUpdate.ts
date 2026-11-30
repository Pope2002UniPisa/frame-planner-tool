import { Workbox } from 'workbox-window';
import { toast } from 'sonner';

/**
 * Aggiornamenti dell'app installata (PWA).
 * Prima il nuovo codice veniva scaricato ma la pagina aperta continuava a usare quello
 * vecchio finché non la si ricaricava (a volte più volte): utenti e clienti restavano
 * su versioni superate.
 * Ora (service worker con skipWaiting + clientsClaim, registrato qui):
 *  - si cerca una nuova versione all'avvio, ogni 15 minuti e quando si torna sull'app;
 *  - quando la nuova versione prende il controllo, la pagina si ricarica da sola —
 *    tranne mentre si compila un modulo (nuova misura, modifica, preventivo, fattura):
 *    lì compare un avviso con "Aggiorna", così non si perde nulla di non salvato.
 */
const EDITING = [/^\/nuova-misurazione/, /^\/misurazione\/[^/]+\/modifica/, /^\/preventivo\/nuovo/, /^\/contabilita\/fatture\/(nuova|[^/]+\/modifica)/];
const isEditing = () => EDITING.some(r => r.test(window.location.pathname));

export function setupPwaUpdates() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  const wb = new Workbox('/sw.js', { scope: '/' });
  let asked = false;

  wb.addEventListener('controlling', (e) => {
    if (!e.isUpdate) return; // prima installazione: niente da ricaricare
    if (!isEditing()) { window.location.reload(); return; }
    if (asked) return;
    asked = true;
    toast('È disponibile una nuova versione di Measure Master', {
      description: 'Salva il lavoro in corso, poi aggiorna.',
      duration: Infinity,
      action: { label: 'Aggiorna', onClick: () => window.location.reload() },
    });
  });

  void wb.register().then(() => {
    const check = () => { if (navigator.onLine) void wb.update().catch(() => undefined); };
    setInterval(check, 15 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  }).catch(() => undefined);
}
