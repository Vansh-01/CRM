import { Link, NavLink, Outlet } from 'react-router-dom';
import { BarChart3, Coffee, LogOut, MessageCircle, QrCode, Search, Settings, Users } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { formatIstDate, isTrialExpired } from '../../lib/dates';
import { Alert, Badge } from '../ui';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Search;
  ownerOnly?: boolean;
}

const navItems: NavItem[] = [
  { to: '/', label: 'Check-in', icon: Search },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/dashboard', label: 'Dashboard', icon: BarChart3, ownerOnly: true },
  { to: '/campaigns', label: 'Campaigns', icon: MessageCircle, ownerOnly: true },
  { to: '/qr', label: 'QR Code', icon: QrCode },
  { to: '/settings', label: 'Settings', icon: Settings, ownerOnly: true },
];

export function AppShell() {
  const { cafe, role, signOut } = useAuth();

  const visibleItems = navItems.filter((item) => !item.ownerOnly || role === 'owner');
  const trialExpired = cafe ? isTrialExpired(cafe.trial_ends_at, cafe.status) : false;

  return (
    <div className="min-h-screen bg-cream-100 pb-20 sm:pb-0 sm:pl-60">
      {/* Desktop sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-cream-300 bg-espresso-900 text-cream-50 sm:flex">
        <div className="flex items-center gap-2.5 border-b border-espresso-800 px-5 py-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-roast">
            <Coffee className="h-5 w-5 text-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold tracking-tight">Regulars</p>
            <p className="truncate text-xs text-cream-200">{cafe?.name ?? 'Cafe CRM'}</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Main navigation">
          {visibleItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex min-h-[46px] items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-amber-roast text-white'
                    : 'text-cream-100 hover:bg-espresso-800'
                }`
              }
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-espresso-800 p-3">
          <div className="mb-2 flex items-center justify-between px-2">
            <span className="text-xs uppercase tracking-wider text-cream-300">Role</span>
            <Badge tone="warning">{role ?? 'staff'}</Badge>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-cream-200 hover:bg-espresso-800 hover:text-white"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile header */}
      <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-cream-300 bg-espresso-900 px-4 py-3 text-cream-50 sm:hidden">
        <Link to="/" className="flex min-w-0 items-center gap-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-roast">
            <Coffee className="h-4 w-4 text-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold leading-tight">{cafe?.name ?? 'Regulars'}</p>
            <p className="text-[11px] uppercase tracking-wider text-cream-300">{role ?? 'staff'}</p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex h-10 w-10 items-center justify-center rounded-xl text-cream-200 hover:bg-espresso-800"
          aria-label="Sign out"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
        </button>
      </header>

      {/* Page content */}
      <main className="mx-auto max-w-3xl px-4 py-5 sm:px-6 sm:py-7">
        {trialExpired && cafe?.trial_ends_at && (
          <div className="no-print mb-4">
            <Alert tone="warning">
              Your free trial ended on {formatIstDate(cafe.trial_ends_at)}. Please contact support to keep your cafe active.
            </Alert>
          </div>
        )}
        <Outlet />
      </main>

      {/* Mobile bottom navigation */}
      <nav
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-cream-300 bg-cream-50/95 backdrop-blur sm:hidden"
        aria-label="Mobile navigation"
      >
        <div className="grid auto-cols-fr grid-flow-col">
          {visibleItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex min-h-[60px] flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                  isActive ? 'text-amber-roast' : 'text-espresso-700'
                }`
              }
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
