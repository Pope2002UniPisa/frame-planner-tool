import { createContext, Suspense, useContext, useState } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { useTheme } from '@/hooks/useTheme';
import { useAuth } from '@/lib/auth';
import { useAdminCheck } from '@/hooks/useAdminCheck';
import { useAccountingAccess } from '@/hooks/useAccountingAccess';
import { useProfile } from '@/hooks/useDashboardQueries';
import { AppSidebar } from '@/components/AppSidebar';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import pratelliLogo from '@/assets/pratelli-logo.png';

/**
 * Cornice dell'area riservata montata UNA volta sola: menu laterale, profilo e
 * controlli restano fermi mentre cambiano solo i contenuti (<Outlet/>).
 * Prima ogni pagina rimontava la cornice e rifaceva i controlli a ogni clic.
 */
interface ShellApi { openSidebar: () => void }
const ShellContext = createContext<ShellApi | null>(null);

// eslint-disable-next-line react-refresh/only-export-components
export function useShell() {
  return useContext(ShellContext);
}

/** Pagine con un'intestazione mobile propria (niente doppia barra in alto). */
const OWN_TOPBAR = new Set(['/dashboard']);

function ContentLoader() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <div className="h-7 w-7 animate-spin rounded-full border-4 border-border border-t-accent" />
    </div>
  );
}

export default function AppShell() {
  const { user, loading, signOut } = useAuth();
  const { isAdmin } = useAdminCheck();
  const { enabled: accountingEnabled } = useAccountingAccess();
  const { data: profile } = useProfile(user?.id);
  const { isDark, toggle } = useTheme();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (loading) return <LoadingSpinner />;
  if (!user) return <Navigate to="/auth" replace />;

  const handleSignOut = async () => {
    await signOut();
    navigate('/auth');
  };

  return (
    <ShellContext.Provider value={{ openSidebar: () => setSidebarOpen(true) }}>
      <div className="flex h-screen overflow-hidden bg-background">
        <AppSidebar
          profile={profile}
          userEmail={user.email || ''}
          isAdmin={isAdmin}
          accountingEnabled={accountingEnabled}
          darkMode={isDark}
          onToggleDarkMode={toggle}
          onSignOut={handleSignOut}
          onNavigate={navigate}
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
        />

        {sidebarOpen && (
          <div
            className="fixed inset-0 bg-black/50 z-[1200] lg:hidden transition-opacity"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        <main className="flex-1 overflow-y-auto min-w-0">
          {!OWN_TOPBAR.has(pathname) && (
            <div className="app-topbar lg:hidden sticky top-0 z-30 flex items-center min-h-[3rem] px-4 py-2 bg-background border-b border-border gap-3">
              <button
                onClick={() => setSidebarOpen(true)}
                className="p-2 rounded-lg hover:bg-muted active:scale-95 transition-all shrink-0"
                aria-label="Apri menu"
              >
                <Menu className="h-5 w-5 text-foreground" />
              </button>
              <img src={pratelliLogo} alt="Pratelli Rappresentanze" className="h-7 object-contain" />
            </div>
          )}
          <Suspense fallback={<ContentLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </ShellContext.Provider>
  );
}
