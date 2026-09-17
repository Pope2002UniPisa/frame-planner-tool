import { useEffect, useState } from 'react';

/**
 * Tema condiviso dell'app. Default = CHIARO premium; scuro = versione notturna.
 * Applica la classe `.dark`/`.light` su <html> e persiste la scelta in localStorage,
 * così il toggle funziona in modo identico ovunque (AppLayout e pagine standalone
 * come la Dashboard, che ha una sua sidebar).
 */
const STORAGE_KEY = 'mm-theme';

function readInitial(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'dark';
  } catch {
    return false;
  }
}

export function useTheme() {
  const [isDark, setIsDark] = useState<boolean>(readInitial);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.classList.toggle('light', !isDark);
    try {
      localStorage.setItem(STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      /* storage non disponibile (es. navigazione privata) */
    }
  }, [isDark]);

  const toggle = () => setIsDark(v => !v);
  return { isDark, toggle, setIsDark };
}
