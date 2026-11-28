import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ShieldCheck, X } from 'lucide-react';

const KEY = 'mm-privacy-notice';

/**
 * Avviso informativo (NON un muro di consenso): il portale usa solo strumenti
 * tecnici, quindi per le linee guida del Garante basta informare. Compare una
 * volta, non blocca nulla, si chiude con la X.
 */
export default function PrivacyNotice() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(KEY) !== '1'; } catch { return false; }
  });
  if (!open || pathname === '/privacy' || pathname.endsWith('/stampa')) return null;

  const close = () => {
    try { localStorage.setItem(KEY, '1'); } catch { /* modalità privata */ }
    setOpen(false);
  };

  return (
    <div role="region" aria-label="Avviso privacy"
      className="fixed inset-x-3 bottom-3 z-[1300] mx-auto max-w-xl rounded-xl border border-border bg-background/95 p-3 pr-10 shadow-lg backdrop-blur sm:bottom-4"
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
      <div className="flex gap-2.5 text-xs leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
        <p>
          Questo portale usa <strong className="text-foreground">solo strumenti tecnici necessari</strong> (accesso, preferenze, funzionamento offline): nessun cookie di profilazione o pubblicità.{' '}
          <Link to="/privacy#cookie" onClick={close} className="underline text-foreground">Informativa privacy e cookie</Link>
        </p>
      </div>
      <button onClick={close} aria-label="Chiudi avviso" className="absolute right-2 top-2 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
