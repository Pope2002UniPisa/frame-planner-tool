import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

/**
 * Loghi fornitori: una sola lettura dell'elenco dei loghi caricati dall'admin
 * (bucket `logos/suppliers`), tenuta in memoria 1 ora. Se un fornitore non ha
 * un logo caricato si usa subito quello incluso nell'app (/public/images),
 * senza più chiedere allo storage un file che non esiste (errore + attesa).
 */
export function useSupplierLogos() {
  const { data } = useQuery({
    queryKey: ['supplierLogos'],
    queryFn: async (): Promise<Record<string, string>> => {
      const { data: files } = await supabase.storage.from('logos').list('suppliers');
      const map: Record<string, string> = {};
      for (const f of files ?? []) {
        if (!f.id) continue; // cartelle/segnaposto
        const { data: { publicUrl } } = supabase.storage.from('logos').getPublicUrl(`suppliers/${f.name}`);
        // ?v= cambia quando l'admin ricarica il logo → niente cache vecchia
        map[f.name] = `${publicUrl}?v=${encodeURIComponent(f.updated_at ?? '')}`;
      }
      return map;
    },
    staleTime: 60 * 60 * 1000,
  });
  return (id: string, fallback: string) => data?.[id] ?? fallback;
}
