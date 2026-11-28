import { Link, useLocation } from 'react-router-dom';
import { LayoutDashboard, Plus, Users, Truck, CreditCard, LogOut, Shield, Settings, Target, Map, Clock, Calculator, Sun, Moon, HardHat } from 'lucide-react';
import { cn } from '@/lib/utils';
import pratelliLogo from '@/assets/pratelli-logo.png';
import type { Profile } from '@/hooks/useDashboardQueries';

interface Props {
  profile: Profile | null | undefined;
  userEmail: string;
  isAdmin: boolean;
  accountingEnabled?: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onSignOut: () => void;
  onNavigate: (path: string) => void;
  isOpen?: boolean;
  onClose?: () => void;
}

const NAV = [
  { icon: LayoutDashboard, label: 'Dashboard', href: '/dashboard' },
  { icon: Target, label: 'Lead', href: '/dashboard/lead' },
  { icon: Plus, label: 'Nuova misurazione', href: '/nuova-misurazione' },
  { icon: Users, label: 'Clienti', href: '/dashboard/clienti' },
  { icon: Map, label: 'Mappa', href: '/dashboard/mappa' },
  { icon: Truck, label: 'Consegne', href: '/dashboard/consegne' },
  { icon: CreditCard, label: 'Pagamenti', href: '/dashboard/pagamenti' },
  { icon: Clock, label: 'Tempi', href: '/dashboard/tempi' },
];

 
export function AppSidebar({ profile, userEmail, isAdmin, accountingEnabled = false, darkMode, onToggleDarkMode, onSignOut, onNavigate, isOpen = false, onClose = () => {} }: Props) {
  const location = useLocation();
  const initials = (profile?.full_name || userEmail || '?')[0].toUpperCase();
  // La contabilità appare solo per i dealer con l'abbonamento che la include (o admin).
  const baseNav = accountingEnabled
    ? [...NAV, { icon: Calculator, label: 'Contabilità', href: '/contabilita' }]
    : NAV;
  // Cantieri: sezione interna, solo portale aziendale (admin)
  const nav = isAdmin
    ? [...baseNav, { icon: HardHat, label: 'Cantieri', href: '/cantieri' }]
    : baseNav;

  return (
    <aside
      className={cn(
        // Layout base
        'w-60 shrink-0 flex flex-col overflow-hidden',
        // Mobile: overlay fisso, si sposta fuori dallo schermo quando chiuso
        'fixed inset-y-0 left-0 z-[1210] transition-transform duration-200 ease-in-out',
        isOpen ? 'translate-x-0' : '-translate-x-full',
        // Desktop (lg+): sempre visibile, sticky nel flex layout
        'lg:relative lg:translate-x-0 lg:z-auto lg:sticky lg:top-0 lg:h-screen'
      )}
      style={{ background: 'hsl(var(--sidebar-background))' }}
    >
      {/* Logo — pillola avorio: il PNG ha sfondo bianco opaco, non va invertito */}
      <div className="px-5 pt-5 pb-4 border-b border-sidebar-border">
        <div style={{
          display: 'inline-block',
          background: '#EDE8E2',
          borderRadius: 8,
          padding: '5px 10px',
          lineHeight: 0,
        }}>
          <img src={pratelliLogo} alt="Pratelli Rappresentanze" style={{ height: 28, width: 'auto', objectFit: 'contain' }} />
        </div>
      </div>

      {/* Operator info */}
      <div className="px-5 py-5">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-full bg-accent/20 flex items-center justify-center shrink-0 text-accent font-bold text-sm">
            {initials}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-sidebar-foreground truncate leading-tight">
              {profile?.full_name || userEmail}
            </p>
            {profile?.company_name && (
              <p className="text-xs text-sidebar-foreground/55 truncate mt-0.5">{profile.company_name}</p>
            )}
            {profile?.full_name && (
              <p className="text-[10px] text-sidebar-foreground/40 truncate mt-0.5">{userEmail}</p>
            )}
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 pb-3 space-y-0.5 overflow-y-auto">
        {nav.map(({ icon: Icon, label, href }) => {
          const active = location.pathname === href;
          return (
            <Link
              key={href}
              to={href}
              onClick={onClose}
              className={cn(
                // Base: altezza minima 44px per touch target ottimale
                'flex items-center gap-3 py-3 rounded-lg text-sm font-medium',
                'transition-all duration-150 active:scale-95',
                active
                  ? 'border-l-2 border-sidebar-primary bg-sidebar-accent text-sidebar-accent-foreground pl-[calc(0.75rem-2px)] pr-3'
                  : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground active:bg-sidebar-accent px-3'
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </Link>
          );
        })}
      </nav>

      {/* Bottom actions */}
      <div className="p-4 border-t border-sidebar-border">
        <button
          onClick={() => { onNavigate('/privacy'); onClose(); }}
          className="mb-2 w-full text-left text-[11px] text-sidebar-foreground/50 hover:text-sidebar-foreground/80 transition-colors"
        >
          Privacy e cookie
        </button>
        <div className="flex gap-1">
          {isAdmin && (
            <button
              onClick={() => { onNavigate('/admin'); onClose(); }}
              title="Admin"
              className="flex-1 flex items-center justify-center rounded-lg py-2.5 text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground active:scale-95 active:bg-sidebar-accent transition-all duration-150"
            >
              <Shield className="h-4 w-4" />
            </button>
          )}
          <button
            onClick={() => { onNavigate('/profilo'); onClose(); }}
            title="Profilo"
            className="flex-1 flex items-center justify-center rounded-lg py-2.5 text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground active:scale-95 active:bg-sidebar-accent transition-all duration-150"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            onClick={onToggleDarkMode}
            title={darkMode ? 'Tema chiaro' : 'Tema notturno'}
            className="flex-1 flex items-center justify-center rounded-lg py-2.5 text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground active:scale-95 active:bg-sidebar-accent transition-all duration-150"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            onClick={onSignOut}
            title="Esci"
            className="flex-1 flex items-center justify-center rounded-lg py-2.5 text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground active:scale-95 active:bg-sidebar-accent transition-all duration-150"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
