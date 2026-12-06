import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { signOut } from 'firebase/auth';
import {
  Bookmark,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Package,
  Plus,
  ShoppingBag,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSavedItems } from '../context/SavedItemsContext';
import { auth } from '../lib/firebase';
import { NotificationBell } from './NotificationBell';

export function Navbar() {
  const { user, profile, isVerified } = useAuth();
  const { savedCount } = useSavedItems();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileOpen(false);
    setAccountOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(event.target as Node)) {
        setAccountOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await signOut(auth);
      setAccountOpen(false);
      setMobileOpen(false);
      navigate('/auth', { replace: true });
    } catch (error) {
      console.error('Failed to sign out:', error);
    } finally {
      setLoggingOut(false);
    }
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
      isActive
        ? 'text-zinc-950 underline underline-offset-8 decoration-2 decoration-emerald-800'
        : 'text-zinc-600 hover:text-zinc-950'
    }`;

  return (
    <header className="print:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-zinc-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Clean single-element brand wordmark */}
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="font-display text-lg font-bold tracking-tight text-zinc-950 whitespace-nowrap shrink-0"
        >
          Campus Market
        </Link>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="hidden lg:flex items-center gap-6" aria-label="Primary navigation">
          <NavLink to="/" end className={navLinkClass}>
            Browse
          </NavLink>
          <NavLink to="/sell" className={navLinkClass}>
            Sell Item
          </NavLink>
          <NavLink to="/my-listings" className={navLinkClass}>
            My Listings
          </NavLink>
          <NavLink to="/orders" className={navLinkClass}>
            Orders
          </NavLink>
          {user && isVerified && (
            <NavLink to="/dashboard" className={navLinkClass}>
              Dashboard
            </NavLink>
          )}
        </nav>

        {/* Zone 3: Saved, Notifications, Account Menu & Primary CTA */}
        <div className="flex items-center gap-2 shrink-0">
          {user && isVerified && (
            <NavLink
              to="/saved"
              aria-label={
                savedCount > 0
                  ? `Saved items, ${savedCount} bookmarked`
                  : 'Saved items, no bookmarked listings'
              }
              title="Saved Items"
              className={({ isActive }) =>
                `relative inline-flex items-center justify-center w-10 h-10 rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900 ${
                  isActive
                    ? 'bg-emerald-50 text-emerald-900'
                    : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950'
                }`
              }
            >
              <Bookmark className="w-5 h-5" aria-hidden="true" />
              {savedCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-900 text-white text-[10px] font-semibold leading-[18px] text-center tabular-nums"
                >
                  {savedCount > 99 ? '99+' : savedCount}
                </span>
              )}
            </NavLink>
          )}

          <NotificationBell />

          {user ? (
            <div ref={accountRef} className="relative hidden lg:block">
              <button
                type="button"
                onClick={() => setAccountOpen((prev) => !prev)}
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-800 bg-zinc-100 hover:bg-zinc-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <User className="w-3.5 h-3.5 text-zinc-600" aria-hidden="true" />
                <span className="max-w-[110px] truncate">
                  {profile?.displayName ? profile.displayName.split(' ')[0] : 'Account'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
              </button>

              {accountOpen && (
                <div
                  role="menu"
                  aria-label="Account menu"
                  className="absolute right-0 top-full mt-2 w-56 bg-white border border-zinc-200 rounded-xl shadow-lg py-1.5 z-50"
                >
                  <div className="px-3.5 py-2 border-b border-zinc-100">
                    <p className="text-xs font-semibold text-zinc-950 truncate">
                      {profile?.displayName || user.email}
                    </p>
                    <p className="text-[11px] text-zinc-500 truncate">{user.email}</p>
                  </div>
                  {isVerified ? (
                    <>
                      <Link
                        to="/dashboard"
                        role="menuitem"
                        className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950"
                      >
                        <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />
                        Dashboard
                      </Link>
                      <Link
                        to="/campus-map"
                        role="menuitem"
                        className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950"
                      >
                        <MapPin className="w-4 h-4 shrink-0" aria-hidden="true" />
                        Campus Map
                      </Link>
                      <Link
                        to="/ai"
                        role="menuitem"
                        className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950"
                      >
                        <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                        AI Studio
                      </Link>
                    </>
                  ) : (
                    <Link
                      to="/auth"
                      role="menuitem"
                      className="block px-3.5 py-2 text-sm font-medium text-emerald-900 hover:bg-zinc-50"
                    >
                      Verify Email
                    </Link>
                  )}
                  <div className="mt-1 pt-1 border-t border-zinc-100">
                    <button
                      type="button"
                      disabled={loggingOut}
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                      {loggingOut ? 'Logging out...' : 'Log Out'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <Link
              to="/auth"
              className="hidden lg:inline-flex px-4 py-2 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-zinc-700 hover:bg-zinc-100 transition-colors"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="lg:hidden border-t border-zinc-200 bg-white px-4 py-3 space-y-2">
          <nav className="flex flex-col space-y-1" aria-label="Mobile navigation">
            <NavLink
              to="/"
              end
              className="min-h-[44px] flex items-center px-3 py-2 rounded-lg text-sm font-medium text-zinc-800 hover:bg-zinc-100"
            >
              Browse
            </NavLink>
            {user && isVerified && (
              <>
                <NavLink
                  to="/saved"
                  className="min-h-[44px] flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium text-zinc-800 hover:bg-zinc-100"
                >
                  <span>Saved Items</span>
                  {savedCount > 0 && (
                    <span className="font-mono text-xs font-semibold text-emerald-900 tabular-nums">
                      {savedCount}
                    </span>
                  )}
                </NavLink>
                <NavLink
                  to="/dashboard"
                  className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-zinc-800 hover:bg-zinc-100"
                >
                  <LayoutDashboard className="w-4 h-4 text-zinc-500" aria-hidden="true" />
                  Dashboard
                </NavLink>
              </>
            )}
            <NavLink
              to="/sell"
              className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-zinc-800 hover:bg-zinc-100"
            >
              <Plus className="w-4 h-4 text-zinc-500" aria-hidden="true" />
              Sell Item
            </NavLink>
            <NavLink
              to="/my-listings"
              className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-zinc-800 hover:bg-zinc-100"
            >
              <ShoppingBag className="w-4 h-4 text-zinc-500" aria-hidden="true" />
              My Listings
            </NavLink>
            <NavLink
              to="/orders"
              className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-zinc-800 hover:bg-zinc-100"
            >
              <Package className="w-4 h-4 text-zinc-500" aria-hidden="true" />
              Orders
            </NavLink>
            <NavLink
              to="/campus-map"
              className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-zinc-800 hover:bg-zinc-100"
            >
              <MapPin className="w-4 h-4 text-zinc-500" aria-hidden="true" />
              Campus Map
            </NavLink>
            <NavLink
              to="/ai"
              className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-zinc-800 hover:bg-zinc-100"
            >
              <Sparkles className="w-4 h-4 text-zinc-500" aria-hidden="true" />
              AI Studio
            </NavLink>
          </nav>

          <div className="pt-2 border-t border-zinc-200">
            {user ? (
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-zinc-800 bg-zinc-100 rounded-lg hover:bg-zinc-200 disabled:opacity-50 transition-colors"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                {loggingOut ? 'Logging out...' : 'Log Out'}
              </button>
            ) : (
              <Link
                to="/auth"
                className="block w-full text-center px-4 py-2.5 text-sm font-semibold text-white bg-zinc-950 rounded-lg hover:bg-zinc-800 transition-colors"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
