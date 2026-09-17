import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/lib/auth";
import OfflineStatus from "./components/OfflineStatus";
import TourController from "./components/TourController";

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

const Index = lazy(() => import("./pages/Index"));
const Auth = lazy(() => import("./pages/Auth"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const NewMeasurement = lazy(() => import("./pages/NewMeasurement"));
const MeasurementView = lazy(() => import("./pages/MeasurementView"));
const MeasurementPrint = lazy(() => import("./pages/MeasurementPrint"));
const EditMeasurement = lazy(() => import("./pages/EditMeasurement"));
const Profile = lazy(() => import("./pages/Profile"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const PriceCatalogAdmin = lazy(() => import("./pages/PriceCatalogAdmin"));
const NotFound = lazy(() => import("./pages/NotFound"));
const ClientSummary = lazy(() => import("./pages/ClientSummary"));
const ClientDetail = lazy(() => import("./pages/ClientDetail"));
const LeadsList = lazy(() => import("./pages/LeadsList"));
const LeadDetail = lazy(() => import("./pages/LeadDetail"));
const OperationsAnalytics = lazy(() => import("./pages/OperationsAnalytics"));
const QuoteBuilder = lazy(() => import("./pages/QuoteBuilder"));
const QuotePrint = lazy(() => import("./pages/QuotePrint"));
const TerritorialMap = lazy(() => import("./pages/TerritorialMap"));
const RiepilogoContabilita = lazy(() => import("./pages/contabilita/RiepilogoContabilita"));
const ImportaContabilita = lazy(() => import("./pages/contabilita/ImportaContabilita"));
const GiornaleContabilita = lazy(() => import("./pages/contabilita/GiornaleContabilita"));
const IvaContabilita = lazy(() => import("./pages/contabilita/IvaContabilita"));
const ScadenzarioContabilita = lazy(() => import("./pages/contabilita/ScadenzarioContabilita"));
const CespitiContabilita = lazy(() => import("./pages/contabilita/CespitiContabilita"));
const FattureAttiveContabilita = lazy(() => import("./pages/contabilita/FattureAttiveContabilita"));
const RiconciliazioneContabilita = lazy(() => import("./pages/contabilita/RiconciliazioneContabilita"));
const OrdiniContabilita = lazy(() => import("./pages/contabilita/OrdiniContabilita"));
const BilancioContabilita = lazy(() => import("./pages/contabilita/BilancioContabilita"));
const DeliverySummary = lazy(() => import("./pages/DeliverySummary"));
const PaymentSummaryPage = lazy(() => import("./pages/PaymentSummaryPage"));
const Cantieri = lazy(() => import("./pages/Cantieri"));
const CantiereDetail = lazy(() => import("./pages/CantiereDetail"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,   // dati considerati freschi per 5 min → nessun refetch inutile
      gcTime: 1000 * 60 * 10,     // cache tenuta 10 min dopo che il componente si smonta
      retry: 1,
    },
  },
});

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <ErrorBoundary>
          <AuthProvider>
            <TourController />
            <Suspense fallback={null}>
              <ChatBot />
            </Suspense>
            <OfflineStatus />
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={<Index />} />
                <Route path="/auth" element={<Auth />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/dashboard/lead" element={<LeadsList />} />
                <Route path="/dashboard/lead/:id" element={<LeadDetail />} />
                <Route path="/dashboard/tempi" element={<OperationsAnalytics />} />
                <Route path="/preventivo/nuovo" element={<QuoteBuilder />} />
                <Route path="/preventivo/:id" element={<QuoteBuilder />} />
                <Route path="/preventivo/:id/stampa" element={<QuotePrint />} />
                <Route path="/dashboard/mappa" element={<TerritorialMap />} />
                <Route path="/dashboard/clienti" element={<ClientSummary />} />
                <Route path="/dashboard/clienti/:id" element={<ClientDetail />} />
                <Route path="/dashboard/consegne" element={<DeliverySummary />} />
                <Route path="/dashboard/pagamenti" element={<PaymentSummaryPage />} />
                <Route path="/nuova-misurazione" element={<NewMeasurement />} />
                <Route path="/misurazione/:id" element={<MeasurementView />} />
                <Route path="/misurazione/:id/stampa" element={<MeasurementPrint />} />
                <Route path="/misurazione/:id/modifica" element={<EditMeasurement />} />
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
                <Route path="/admin/prezziario" element={<PriceCatalogAdmin />} />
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
