import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bookmark,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSavedItems } from '../context/SavedItemsContext';
import { parseSearchQueryParam } from '../lib/listingValidation';
import { NotificationBell } from './NotificationBell';

export function Navbar() {
  const { user, profile, isVerified, signOut } = useAuth();
  const { savedCount } = useSavedItems();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);

  const urlQuery = parseSearchQueryParam(searchParams.get('q'));
  const [searchText, setSearchText] = useState(location.pathname === '/' ? urlQuery : '');

  useEffect(() => {
    setMobileOpen(false);
    setAccountOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (location.pathname === '/') {
      setSearchText((current) => (current.trim() === urlQuery.trim() ? current : urlQuery));
    }
  }, [location.pathname, urlQuery]);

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

  const handleSearchChange = (nextValue: string) => {
    setSearchText(nextValue);
    if (location.pathname === '/') {
      const trimmed = nextValue.trim();
      const updated = new URLSearchParams(searchParams);
      if (trimmed === '') {
        updated.delete('q');
      } else {
        updated.set('q', trimmed.slice(0, 120));
      }
      setSearchParams(updated, { replace: true });
    }
  };

  const handleClearSearch = () => {
    setSearchText('');
    if (location.pathname === '/') {
      const updated = new URLSearchParams(searchParams);
      updated.delete('q');
      setSearchParams(updated, { replace: true });
    }
  };

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = searchText.trim().slice(0, 120);
    if (location.pathname === '/') {
      const updated = new URLSearchParams(searchParams);
      if (trimmed === '') {
        updated.delete('q');
      } else {
        updated.set('q', trimmed);
      }
      setSearchParams(updated, { replace: true });
      const catalogEl = document.getElementById('listings-section');
      if (catalogEl && typeof catalogEl.scrollIntoView === 'function') {
        catalogEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } else {
      navigate(trimmed ? `/?q=${encodeURIComponent(trimmed)}` : '/');
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await signOut();
      setAccountOpen(false);
      setMobileOpen(false);
      navigate('/auth', { replace: true });
    } catch (error) {
      console.error('Failed to sign out:', error);
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <header className="print:hidden sticky top-0 z-30 bg-[#FAF9F6]/95 backdrop-blur-md border-b border-stone-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-3 sm:gap-5">
        {/* Left: Campus Market Logo */}
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="inline-flex items-center gap-2.5 text-zinc-950 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900 rounded-lg"
        >
          <span
            aria-hidden="true"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-900 text-white shrink-0"
          >
            <Store className="w-4 h-4" />
          </span>
          <span className="font-display text-base sm:text-lg font-bold tracking-tight">
            Campus Market
          </span>
        </Link>

        {/* Center: Prominent Search Bar (Desktop & Tablet) */}
        <form
          role="search"
          aria-label="Search campus listings"
          onSubmit={handleSearchSubmit}
          className="hidden md:flex flex-1 max-w-xl items-center relative"
        >
          <label htmlFor="navbar-search-desktop" className="sr-only">
            Search textbooks, electronics, hostels, or services
          </label>
          <Search
            className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="navbar-search-desktop"
            type="text"
            inputMode="search"
            autoComplete="off"
            value={searchText}
            onChange={(e) => handleSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && searchText) {
                e.preventDefault();
                handleClearSearch();
              }
            }}
            placeholder="Search textbooks, electronics, hostels, or services..."
            className="w-full h-10 pl-10 pr-20 text-sm text-zinc-950 placeholder:text-zinc-500 bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-emerald-900 focus:ring-2 focus:ring-emerald-900/10 transition-colors"
          />
          {searchText && (
            <button
              type="button"
              onClick={handleClearSearch}
              aria-label="Clear search"
              className="absolute right-14 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-7 h-7 rounded-md text-zinc-500 hover:text-zinc-950 hover:bg-stone-100"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="submit"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2.5 py-1 text-xs font-semibold text-emerald-950 bg-stone-100 hover:bg-emerald-50 border border-stone-200 rounded-lg transition-colors whitespace-nowrap"
          >
            Search
          </button>
        </form>

        {/* Right: Sell an Item, Notifications, User Profile */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <Link
            to="/sell"
            aria-label="Sell an Item"
            className="inline-flex items-center justify-center gap-1.5 h-9 sm:h-10 px-3 sm:px-4 text-xs sm:text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-950 rounded-xl transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Sell an Item</span>
            <span className="sm:hidden">Sell</span>
          </Link>

          <NotificationBell />

          {user ? (
            <div ref={accountRef} className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setAccountOpen((prev) => !prev)}
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                aria-label="User profile and account menu"
                className="inline-flex items-center gap-2 h-10 px-3 text-xs font-medium text-zinc-900 bg-white hover:bg-stone-100 border border-stone-200 rounded-xl transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
              >
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-50 text-emerald-900 border border-emerald-200 shrink-0">
                  <User className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <span className="max-w-[96px] truncate">
                  {profile?.displayName ? profile.displayName.split(' ')[0] : 'Profile'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
              </button>

              {accountOpen && (
                <div
                  role="menu"
                  aria-label="Account menu"
                  className="absolute right-0 top-full mt-2 w-56 bg-white border border-stone-200 rounded-xl shadow-lg py-1.5 z-50"
                >
                  <div className="px-3.5 py-2 border-b border-stone-100">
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
                        className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-zinc-700 hover:bg-stone-50 hover:text-zinc-950"
                      >
                        <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />
                        Dashboard
                      </Link>
                      <Link
                        to="/my-listings"
                        role="menuitem"
                        className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-zinc-700 hover:bg-stone-50 hover:text-zinc-950"
                      >
                        <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
                        My Listings
                      </Link>
                      <Link
                        to="/orders"
                        role="menuitem"
                        className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-zinc-700 hover:bg-stone-50 hover:text-zinc-950"
                      >
                        <Package className="w-4 h-4 shrink-0" aria-hidden="true" />
                        Orders
                      </Link>
                      <Link
                        to="/saved"
                        role="menuitem"
                        className="flex items-center justify-between px-3.5 py-2 text-sm text-zinc-700 hover:bg-stone-50 hover:text-zinc-950"
                      >
                        <span className="flex items-center gap-2.5">
                          <Bookmark className="w-4 h-4 shrink-0" aria-hidden="true" />
                          Saved Items
                        </span>
                        {savedCount > 0 && (
                          <span className="font-mono text-xs font-semibold text-emerald-900 tabular-nums">
                            {savedCount}
                          </span>
                        )}
                      </Link>
                      <Link
                        to="/campus-map"
                        role="menuitem"
                        className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-zinc-700 hover:bg-stone-50 hover:text-zinc-950"
                      >
                        <MapPin className="w-4 h-4 shrink-0" aria-hidden="true" />
                        Campus Map
                      </Link>
                      <Link
                        to="/ai"
                        role="menuitem"
                        className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-zinc-700 hover:bg-stone-50 hover:text-zinc-950"
                      >
                        <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                        AI Studio
                      </Link>
                    </>
                  ) : (
                    <Link
                      to="/auth"
                      role="menuitem"
                      className="block px-3.5 py-2 text-sm font-medium text-emerald-900 hover:bg-stone-50"
                    >
                      Verify Email
                    </Link>
                  )}
                  <div className="mt-1 pt-1 border-t border-stone-100">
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
              className="hidden md:inline-flex items-center gap-1.5 h-10 px-4 text-xs sm:text-sm font-medium text-zinc-900 bg-white hover:bg-stone-100 border border-stone-200 rounded-xl transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
            >
              <User className="w-4 h-4 text-zinc-600" aria-hidden="true" />
              Sign In
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl text-zinc-700 hover:bg-stone-200/60 transition-colors"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Prominent Search Row (keeps aggregate sticky bar under mobile viewport cap) */}
      <div className="md:hidden px-4 pb-2.5">
        <form
          role="search"
          aria-label="Search campus listings on mobile"
          onSubmit={handleSearchSubmit}
          className="relative flex items-center"
        >
          <label htmlFor="navbar-search-mobile" className="sr-only">
            Search textbooks, electronics, hostels, or services
          </label>
          <Search
            className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="navbar-search-mobile"
            type="text"
            inputMode="search"
            autoComplete="off"
            value={searchText}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Search textbooks, electronics, hostels, or services..."
            className="w-full h-10 pl-9 pr-9 text-sm text-zinc-950 placeholder:text-zinc-500 bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-emerald-900 transition-colors"
          />
          {searchText && (
            <button
              type="button"
              onClick={handleClearSearch}
              aria-label="Clear mobile search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-8 h-8 rounded-lg text-zinc-500 hover:text-zinc-950"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </form>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-stone-200 bg-white px-4 py-3 space-y-2">
          <nav className="flex flex-col space-y-1" aria-label="Mobile navigation">
            <NavLink
              to="/"
              end
              className="min-h-[44px] flex items-center px-3 py-2 rounded-lg text-sm font-medium text-zinc-800 hover:bg-stone-100"
            >
              Browse Listings
            </NavLink>
            {user && isVerified && (
              <>
                <NavLink
                  to="/saved"
                  className="min-h-[44px] flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium text-zinc-800 hover:bg-stone-100"
                >
                  <span className="flex items-center gap-2">
                    <Bookmark className="w-4 h-4 text-zinc-500" aria-hidden="true" />
                    Saved Items
                  </span>
                  {savedCount > 0 && (
                    <span className="font-mono text-xs font-semibold text-emerald-900 tabular-nums">
                      {savedCount}
                    </span>
                  )}
                </NavLink>
                <NavLink
                  to="/dashboard"
                  className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-zinc-800 hover:bg-stone-100"
                >
                  <LayoutDashboard className="w-4 h-4 text-zinc-500" aria-hidden="true" />
                  Dashboard
                </NavLink>
              </>
            )}
            <NavLink
              to="/sell"
              className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-zinc-800 hover:bg-stone-100"
            >
              <Plus className="w-4 h-4 text-zinc-500" aria-hidden="true" />
              Sell an Item
            </NavLink>
            <NavLink
              to="/my-listings"
              className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-zinc-800 hover:bg-stone-100"
            >
              <ShoppingBag className="w-4 h-4 text-zinc-500" aria-hidden="true" />
              My Listings
            </NavLink>
            <NavLink
              to="/orders"
              className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-zinc-800 hover:bg-stone-100"
            >
              <Package className="w-4 h-4 text-zinc-500" aria-hidden="true" />
              Orders
            </NavLink>
            <NavLink
              to="/campus-map"
              className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-zinc-800 hover:bg-stone-100"
            >
              <MapPin className="w-4 h-4 text-zinc-500" aria-hidden="true" />
              Campus Map
            </NavLink>
            <NavLink
              to="/ai"
              className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-zinc-800 hover:bg-stone-100"
            >
              <Sparkles className="w-4 h-4 text-zinc-500" aria-hidden="true" />
              AI Studio
            </NavLink>
          </nav>

          <div className="pt-2 border-t border-stone-200">
            {user ? (
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-zinc-800 bg-stone-100 rounded-lg hover:bg-stone-200 disabled:opacity-50 transition-colors"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                {loggingOut ? 'Logging out...' : 'Log Out'}
              </button>
            ) : (
              <Link
                to="/auth"
                className="block w-full text-center px-4 py-2.5 text-sm font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-950 transition-colors"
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
