import { lazy, Suspense, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/lib/auth";
import OfflineStatus from "./components/OfflineStatus";
import TourController from "./components/TourController";
import AppShell from "./components/AppShell";
import PrivacyNotice from "./components/PrivacyNotice";

// ChatBot è un overlay globale non necessario al primo paint: caricato in lazy
// così il suo codice esce dal bundle iniziale.
const ChatBot = lazy(() => import("./components/ChatBot").then(m => ({ default: m.ChatBot })));

function PageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-border border-t-accent" />
    </div>
  );
}

const Index = lazy(load_Index);
function load_Index() { return import("./pages/Index"); }
const Auth = lazy(load_Auth);
function load_Auth() { return import("./pages/Auth"); }
const Dashboard = lazy(load_Dashboard);
function load_Dashboard() { return import("./pages/Dashboard"); }
const NewMeasurement = lazy(load_NewMeasurement);
function load_NewMeasurement() { return import("./pages/NewMeasurement"); }
const MeasurementView = lazy(load_MeasurementView);
function load_MeasurementView() { return import("./pages/MeasurementView"); }
const MeasurementPrint = lazy(load_MeasurementPrint);
function load_MeasurementPrint() { return import("./pages/MeasurementPrint"); }
const EditMeasurement = lazy(load_EditMeasurement);
function load_EditMeasurement() { return import("./pages/EditMeasurement"); }
const Profile = lazy(load_Profile);
function load_Profile() { return import("./pages/Profile"); }
const AdminDashboard = lazy(load_AdminDashboard);
function load_AdminDashboard() { return import("./pages/AdminDashboard"); }
const PriceCatalogAdmin = lazy(load_PriceCatalogAdmin);
function load_PriceCatalogAdmin() { return import("./pages/PriceCatalogAdmin"); }
const NotFound = lazy(load_NotFound);
const Privacy = lazy(load_Privacy);
function load_Privacy() { return import("./pages/Privacy"); }
function load_NotFound() { return import("./pages/NotFound"); }
const ClientSummary = lazy(load_ClientSummary);
function load_ClientSummary() { return import("./pages/ClientSummary"); }
const ClientDetail = lazy(load_ClientDetail);
function load_ClientDetail() { return import("./pages/ClientDetail"); }
const LeadsList = lazy(load_LeadsList);
function load_LeadsList() { return import("./pages/LeadsList"); }
const LeadDetail = lazy(load_LeadDetail);
function load_LeadDetail() { return import("./pages/LeadDetail"); }
const OperationsAnalytics = lazy(load_OperationsAnalytics);
function load_OperationsAnalytics() { return import("./pages/OperationsAnalytics"); }
const QuoteBuilder = lazy(load_QuoteBuilder);
function load_QuoteBuilder() { return import("./pages/QuoteBuilder"); }
const QuotePrint = lazy(load_QuotePrint);
function load_QuotePrint() { return import("./pages/QuotePrint"); }
const TerritorialMap = lazy(load_TerritorialMap);
function load_TerritorialMap() { return import("./pages/TerritorialMap"); }
const RiepilogoContabilita = lazy(load_RiepilogoContabilita);
function load_RiepilogoContabilita() { return import("./pages/contabilita/RiepilogoContabilita"); }
const ImportaContabilita = lazy(load_ImportaContabilita);
function load_ImportaContabilita() { return import("./pages/contabilita/ImportaContabilita"); }
const GiornaleContabilita = lazy(load_GiornaleContabilita);
function load_GiornaleContabilita() { return import("./pages/contabilita/GiornaleContabilita"); }
const IvaContabilita = lazy(load_IvaContabilita);
function load_IvaContabilita() { return import("./pages/contabilita/IvaContabilita"); }
const ScadenzarioContabilita = lazy(load_ScadenzarioContabilita);
function load_ScadenzarioContabilita() { return import("./pages/contabilita/ScadenzarioContabilita"); }
const CespitiContabilita = lazy(load_CespitiContabilita);
function load_CespitiContabilita() { return import("./pages/contabilita/CespitiContabilita"); }
const FattureAttiveContabilita = lazy(load_FattureAttiveContabilita);
function load_FattureAttiveContabilita() { return import("./pages/contabilita/FattureAttiveContabilita"); }
const RiconciliazioneContabilita = lazy(load_RiconciliazioneContabilita);
function load_RiconciliazioneContabilita() { return import("./pages/contabilita/RiconciliazioneContabilita"); }
const OrdiniContabilita = lazy(load_OrdiniContabilita);
function load_OrdiniContabilita() { return import("./pages/contabilita/OrdiniContabilita"); }
const BilancioContabilita = lazy(load_BilancioContabilita);
function load_BilancioContabilita() { return import("./pages/contabilita/BilancioContabilita"); }
const DeliverySummary = lazy(load_DeliverySummary);
function load_DeliverySummary() { return import("./pages/DeliverySummary"); }
const PaymentSummaryPage = lazy(load_PaymentSummaryPage);
function load_PaymentSummaryPage() { return import("./pages/PaymentSummaryPage"); }
const Cantieri = lazy(load_Cantieri);
function load_Cantieri() { return import("./pages/Cantieri"); }
const CantiereDetail = lazy(load_CantiereDetail);
function load_CantiereDetail() { return import("./pages/CantiereDetail"); }

// Precarica il codice di tutte le pagine quando il browser è libero: al clic su
// una voce del menu il codice è già in memoria (nessuna attesa di download).
const PAGE_LOADERS = [load_Privacy, load_Index, load_Auth, load_Dashboard, load_NewMeasurement, load_MeasurementView, load_MeasurementPrint, load_EditMeasurement, load_Profile, load_AdminDashboard, load_PriceCatalogAdmin, load_NotFound, load_ClientSummary, load_ClientDetail, load_LeadsList, load_LeadDetail, load_OperationsAnalytics, load_QuoteBuilder, load_QuotePrint, load_TerritorialMap, load_RiepilogoContabilita, load_ImportaContabilita, load_GiornaleContabilita, load_IvaContabilita, load_ScadenzarioContabilita, load_CespitiContabilita, load_FattureAttiveContabilita, load_RiconciliazioneContabilita, load_OrdiniContabilita, load_BilancioContabilita, load_DeliverySummary, load_PaymentSummaryPage, load_Cantieri, load_CantiereDetail];
function usePreloadPages() {
  useEffect(() => {
    const run = () => PAGE_LOADERS.forEach((load, i) => setTimeout(() => { load().catch(() => undefined); }, i * 120));
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(run, { timeout: 4000 }); else setTimeout(run, 2500);
  }, []);
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,   // dati considerati freschi per 5 min → nessun refetch inutile
      gcTime: 1000 * 60 * 10,     // cache tenuta 10 min dopo che il componente si smonta
      retry: 1,
    },
  },
});

function Preloader() {
  usePreloadPages();
  return null;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <ErrorBoundary>
          <AuthProvider>
            <TourController />
            <Preloader />
            <Suspense fallback={null}>
              <ChatBot />
            </Suspense>
            <OfflineStatus />
            <PrivacyNotice />
            <Suspense fallback={<PageLoader />}>
              <Routes>
                {/* Pagine pubbliche / a tutto schermo (senza menu laterale) */}
                <Route path="/" element={<Index />} />
                <Route path="/auth" element={<Auth />} />
                <Route path="/privacy" element={<Privacy />} />
                <Route path="/preventivo/:id/stampa" element={<QuotePrint />} />
                <Route path="/nuova-misurazione" element={<NewMeasurement />} />
                <Route path="/misurazione/:id" element={<MeasurementView />} />
                <Route path="/misurazione/:id/stampa" element={<MeasurementPrint />} />
                <Route path="/misurazione/:id/modifica" element={<EditMeasurement />} />
                <Route path="/admin/prezziario" element={<PriceCatalogAdmin />} />

                {/* Area riservata: cornice + menu montati una volta sola */}
                <Route element={<AppShell />}>
                  <Route path="/dashboard" element={<Dashboard />} />
                  <Route path="/dashboard/lead" element={<LeadsList />} />
                  <Route path="/dashboard/lead/:id" element={<LeadDetail />} />
                  <Route path="/dashboard/tempi" element={<OperationsAnalytics />} />
                  <Route path="/dashboard/mappa" element={<TerritorialMap />} />
                  <Route path="/dashboard/clienti" element={<ClientSummary />} />
                  <Route path="/dashboard/clienti/:id" element={<ClientDetail />} />
                  <Route path="/dashboard/consegne" element={<DeliverySummary />} />
                  <Route path="/dashboard/pagamenti" element={<PaymentSummaryPage />} />
                  <Route path="/preventivo/nuovo" element={<QuoteBuilder />} />
                  <Route path="/preventivo/:id" element={<QuoteBuilder />} />
                  <Route path="/contabilita" element={<RiepilogoContabilita />} />
                  <Route path="/contabilita/importa" element={<ImportaContabilita />} />
                  <Route path="/contabilita/giornale" element={<GiornaleContabilita />} />
                  <Route path="/contabilita/iva" element={<IvaContabilita />} />
                  <Route path="/contabilita/scadenzario" element={<ScadenzarioContabilita />} />
                  <Route path="/contabilita/cespiti" element={<CespitiContabilita />} />
                  <Route path="/contabilita/fatture-attive" element={<FattureAttiveContabilita />} />
                  <Route path="/contabilita/ordini" element={<OrdiniContabilita />} />
                  <Route path="/contabilita/riconciliazione" element={<RiconciliazioneContabilita />} />
                  <Route path="/contabilita/bilancio" element={<BilancioContabilita />} />
                  <Route path="/profilo" element={<Profile />} />
                  <Route path="/cantieri" element={<Cantieri />} />
                  <Route path="/cantieri/:id" element={<CantiereDetail />} />
                  <Route path="/admin" element={<AdminDashboard />} />
                </Route>

                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </AuthProvider>
        </ErrorBoundary>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
