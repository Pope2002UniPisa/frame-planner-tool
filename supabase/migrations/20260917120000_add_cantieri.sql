-- Modulo CANTIERI — SOLO portale aziendale Farewell (non i dealer).
-- Gestione interna dei cantieri diretti: catasto, documenti (incl. rischi/regolarità),
-- assicurazioni, professionisti, calendario lavori, prodotti, costi/margine.
--
-- Accesso: TUTTE le tabelle sono admin-only via public.has_role(auth.uid(),'admin')
-- — coerente con "sezione dedicata solo sul portale aziendale". I dealer non vedono nulla.
--
-- Reversibile: DROP delle tabelle + del bucket riportano indietro (nessun dato dealer toccato).
--
-- PARCHEGGIATO (non in questa migration, sono integrazioni/UI a parte, vedi Visione):
--  - download atti catastali UFFICIALI (Agenzia Entrate/SISTER o rivenditore autorizzato):
--    qui teniamo solo catasto_link (riferimento/URL); l'integrazione vera è un item a sé.
--  - rilievo 3D misure edificio (RoomPlan/LiDAR/fotogrammetria): fase 2 (3D + mobile).
--  - meteo: qui salviamo lat/lon; il fetch meteo è UI.
--  - collegamento al modulo "Consegne": manca una tabella consegne dedicata → da definire.

-- Trigger updated_at riutilizzabile (idempotente)
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

------------------------------------------------------------------------------
-- 1) Cantieri — anagrafica del cantiere diretto
------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cantieri (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title               text NOT NULL,
  client_id           uuid REFERENCES public.end_clients(id) ON DELETE SET NULL, -- cliente reale (opz)
  client_name         text,                          -- committente (testo libero / fallback)
  address             text,
  comune              text,
  provincia           text,                          -- sigla (es. PI)
  lat                 numeric,                        -- per meteo/mappa (opz)
  lon                 numeric,
  -- Dati catastali
  catasto_foglio      text,
  catasto_particella  text,
  catasto_subalterno  text,
  catasto_link        text,                           -- link/riferimento agli atti ufficiali (visure/atti)
  status              text NOT NULL DEFAULT 'pianificato'
                        CHECK (status IN ('pianificato','in_corso','sospeso','completato')),
  data_inizio         date,
  data_fine_prevista  date,
  ricavo_previsto     numeric,                        -- per il calcolo margine (ricavo - costi)
  note                text,
  created_by          uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cantieri ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cantieri_admin_all" ON public.cantieri FOR ALL
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE INDEX IF NOT EXISTS idx_cantieri_created_by ON public.cantieri(created_by);
CREATE INDEX IF NOT EXISTS idx_cantieri_client ON public.cantieri(client_id);
CREATE INDEX IF NOT EXISTS idx_cantieri_status ON public.cantieri(status);
DROP TRIGGER IF EXISTS trg_cantieri_updated_at ON public.cantieri;
CREATE TRIGGER trg_cantieri_updated_at BEFORE UPDATE ON public.cantieri
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

------------------------------------------------------------------------------
-- 2) Documenti — pratiche, permessi, contratti, RISCHI IDROGEOLOGICI, vincoli,
--    regolarità, catasto. File su bucket privato cantiere-docs.
------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cantiere_documenti (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cantiere_id  uuid NOT NULL REFERENCES public.cantieri(id) ON DELETE CASCADE,
  tipo         text NOT NULL DEFAULT 'altro'
                 CHECK (tipo IN ('permesso','contratto','pratica',
                                 'rischio_idrogeologico','vincolo','regolarita','catasto','altro')),
  nome         text NOT NULL,
  file_path    text,                                 -- path in storage (bucket cantiere-docs)
  link         text,                                 -- oppure link esterno (es. atto ufficiale)
  scadenza     date,
  note         text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cantiere_documenti ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cantiere_documenti_admin_all" ON public.cantiere_documenti FOR ALL
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE INDEX IF NOT EXISTS idx_cantiere_documenti_cantiere ON public.cantiere_documenti(cantiere_id);

------------------------------------------------------------------------------
-- 3) Verifiche di REGOLARITÀ pre-lavoro (checklist: chiarire prima di iniziare)
------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cantiere_verifiche (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cantiere_id  uuid NOT NULL REFERENCES public.cantieri(id) ON DELETE CASCADE,
  voce         text NOT NULL,                        -- es. "Titolo edilizio", "Conformità catastale"
  esito        text NOT NULL DEFAULT 'da_verificare'
                 CHECK (esito IN ('ok','ko','na','da_verificare')),
  obbligatoria boolean NOT NULL DEFAULT true,
  note         text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cantiere_verifiche ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cantiere_verifiche_admin_all" ON public.cantiere_verifiche FOR ALL
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE INDEX IF NOT EXISTS idx_cantiere_verifiche_cantiere ON public.cantiere_verifiche(cantiere_id);

------------------------------------------------------------------------------
-- 4) Assicurazioni (polizze del cantiere)
------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cantiere_assicurazioni (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cantiere_id     uuid NOT NULL REFERENCES public.cantieri(id) ON DELETE CASCADE,
  compagnia       text,
  numero_polizza  text,
  tipo            text,                               -- RC, all-risk, decennale postuma, ecc.
  massimale       numeric,
  data_inizio     date,
  data_scadenza   date,
  file_path       text,
  note            text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cantiere_assicurazioni ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cantiere_assicurazioni_admin_all" ON public.cantiere_assicurazioni FOR ALL
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE INDEX IF NOT EXISTS idx_cantiere_assicurazioni_cantiere ON public.cantiere_assicurazioni(cantiere_id);
CREATE INDEX IF NOT EXISTS idx_cantiere_assicurazioni_scadenza ON public.cantiere_assicurazioni(data_scadenza);

------------------------------------------------------------------------------
-- 5) Professionisti coinvolti (elettricista, idraulico, geometra, ecc.)
------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cantiere_professionisti (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cantiere_id  uuid NOT NULL REFERENCES public.cantieri(id) ON DELETE CASCADE,
  nome         text NOT NULL,
  ruolo        text NOT NULL DEFAULT 'altro'
                 CHECK (ruolo IN ('elettricista','idraulico','geometra','ingegnere',
                                  'architetto','muratore','serramentista','altro')),
  telefono     text,
  email        text,
  note         text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cantiere_professionisti ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cantiere_professionisti_admin_all" ON public.cantiere_professionisti FOR ALL
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE INDEX IF NOT EXISTS idx_cantiere_professionisti_cantiere ON public.cantiere_professionisti(cantiere_id);

------------------------------------------------------------------------------
-- 6) Calendario LAVORI — attività assegnate ai professionisti (chi/cosa/quando)
------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cantiere_lavori (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cantiere_id       uuid NOT NULL REFERENCES public.cantieri(id) ON DELETE CASCADE,
  professionista_id uuid REFERENCES public.cantiere_professionisti(id) ON DELETE SET NULL,
  titolo            text NOT NULL,
  descrizione       text,
  data_inizio       date,
  data_fine         date,
  stato             text NOT NULL DEFAULT 'da_fare'
                      CHECK (stato IN ('da_fare','in_corso','completato','annullato')),
  note              text,
  created_at        timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cantiere_lavori ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cantiere_lavori_admin_all" ON public.cantiere_lavori FOR ALL
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE INDEX IF NOT EXISTS idx_cantiere_lavori_cantiere ON public.cantiere_lavori(cantiere_id);
CREATE INDEX IF NOT EXISTS idx_cantiere_lavori_prof ON public.cantiere_lavori(professionista_id);
CREATE INDEX IF NOT EXISTS idx_cantiere_lavori_date ON public.cantiere_lavori(data_inizio);

------------------------------------------------------------------------------
-- 7) Prodotti / materiali allocati al cantiere
------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cantiere_prodotti (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cantiere_id  uuid NOT NULL REFERENCES public.cantieri(id) ON DELETE CASCADE,
  descrizione  text NOT NULL,
  quantita     numeric NOT NULL DEFAULT 1,
  unita        text DEFAULT 'pz',
  order_ref    uuid,                                 -- link soft a un ordine/preventivo (no FK)
  stato        text NOT NULL DEFAULT 'previsto'
                 CHECK (stato IN ('previsto','ordinato','consegnato','installato')),
  note         text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cantiere_prodotti ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cantiere_prodotti_admin_all" ON public.cantiere_prodotti FOR ALL
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE INDEX IF NOT EXISTS idx_cantiere_prodotti_cantiere ON public.cantiere_prodotti(cantiere_id);

------------------------------------------------------------------------------
-- 8) Costi del cantiere (per il calcolo del MARGINE: ricavo_previsto - somma costi)
------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cantiere_costi (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cantiere_id  uuid NOT NULL REFERENCES public.cantieri(id) ON DELETE CASCADE,
  voce         text NOT NULL,
  categoria    text NOT NULL DEFAULT 'altro'
                 CHECK (categoria IN ('materiali','manodopera','professionisti','oneri','trasporto','altro')),
  importo      numeric NOT NULL DEFAULT 0,
  data         date,
  note         text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cantiere_costi ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cantiere_costi_admin_all" ON public.cantiere_costi FOR ALL
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE INDEX IF NOT EXISTS idx_cantiere_costi_cantiere ON public.cantiere_costi(cantiere_id);

------------------------------------------------------------------------------
-- 9) Rilievi — output degli strumenti di misura PRECISA (3D/laser/fotogrammetria)
--    Il rilievo vero (RoomPlan/LiDAR/laser scanner) avviene nell'app mobile;
--    qui si conservano file, planimetrie e quote strutturate.
------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cantiere_rilievi (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cantiere_id       uuid NOT NULL REFERENCES public.cantieri(id) ON DELETE CASCADE,
  tipo              text NOT NULL DEFAULT 'manuale'
                      CHECK (tipo IN ('roomplan','lidar','fotogrammetria','laser_scanner','manuale')),
  strumento         text,                             -- es. "iPhone 15 Pro / RoomPlan", "Leica BLK360"
  file_path         text,                             -- modello/scan (usdz, e57, ply, ...)
  planimetria_path  text,                             -- planimetria 2D esportata
  misure            jsonb,                            -- quote strutturate (vani, aperture, ...)
  note              text,
  created_at        timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cantiere_rilievi ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cantiere_rilievi_admin_all" ON public.cantiere_rilievi FOR ALL
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE INDEX IF NOT EXISTS idx_cantiere_rilievi_cantiere ON public.cantiere_rilievi(cantiere_id);

------------------------------------------------------------------------------
-- 10) Foto avanzamento — caricate da noi, destinate all'ACCOUNT del cliente
------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cantiere_foto (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cantiere_id       uuid NOT NULL REFERENCES public.cantieri(id) ON DELETE CASCADE,
  end_client_id     uuid REFERENCES public.end_clients(id) ON DELETE SET NULL, -- cliente a cui mostrarle
  image_path        text NOT NULL,
  caption           text,
  taken_at          date,
  visibile_cliente  boolean NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cantiere_foto ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cantiere_foto_admin_all" ON public.cantiere_foto FOR ALL
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE INDEX IF NOT EXISTS idx_cantiere_foto_cantiere ON public.cantiere_foto(cantiere_id);
CREATE INDEX IF NOT EXISTS idx_cantiere_foto_client ON public.cantiere_foto(end_client_id);
-- NB: la vista lato CLIENTE richiede il portale cliente (login end_clients) → policy SELECT dedicata da aggiungere allora.

------------------------------------------------------------------------------
-- 11) Collegamento bidirezionale cantiere <-> misurazioni e preventivi esistenti
--     (aprire un cantiere e portarlo fino a porte/finestre, o agganciare rilievi/offerte già fatti)
------------------------------------------------------------------------------
ALTER TABLE public.measurements  ADD COLUMN IF NOT EXISTS cantiere_id uuid REFERENCES public.cantieri(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_measurements_cantiere ON public.measurements(cantiere_id);
ALTER TABLE public.dealer_quotes ADD COLUMN IF NOT EXISTS cantiere_id uuid REFERENCES public.cantieri(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_dealer_quotes_cantiere ON public.dealer_quotes(cantiere_id);

------------------------------------------------------------------------------
-- 12) Storage: bucket privato per documenti, polizze, rilievi e foto del cantiere
------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('cantiere-docs', 'cantiere-docs', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "cantiere_docs_admin_all" ON storage.objects FOR ALL
  USING (bucket_id = 'cantiere-docs' AND public.has_role(auth.uid(),'admin'))
  WITH CHECK (bucket_id = 'cantiere-docs' AND public.has_role(auth.uid(),'admin'));
