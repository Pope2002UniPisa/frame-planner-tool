import type { ReactNode } from 'react';
import { useShell } from '@/components/AppShell';

/**
 * Le pagine dell'area riservata girano dentro <AppShell/> (cornice montata una
 * volta sola): qui AppLayout non fa più nulla, resta solo per compatibilità
 * con le pagine che lo usano come involucro.
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  const shell = useShell();
  if (import.meta.env.DEV && !shell) {
    console.warn('[AppLayout] pagina fuori da <AppShell/>: aggiungila alle route della shell in App.tsx');
  }
  return <>{children}</>;
}
