import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Heart,
  ImageOff,
  MapPin,
  MessageSquare,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { ListingCard } from '../components/ListingCard';
import { SpotlightBillboard } from '../components/SpotlightBillboard';
import {
  CATEGORY_LABEL_MAP,
  CONDITION_LABEL_MAP,
  LISTING_CONDITIONS,
} from '../config/marketplace';
import { useAuth } from '../context/AuthContext';
import { useFavorites } from '../hooks/useFavorites';
import { isActiveBoostedListing } from '../lib/boosts';
import {
  countListingsByCondition,
  filterListings,
  parseCategoryFilterParam,
  parseConditionFilterParam,
  parseSavedOnlyParam,
  parseSearchQueryParam,
  parseSellerFilterParam,
  parseSortOptionParam,
} from '../lib/listingValidation';
import {
  recordSpotlightClick,
  recordSpotlightImpression,
  subscribeActiveListings,
} from '../services/listingsService';
import { getUserPublicProfile } from '../services/usersService';
import type {
  Listing,
  ListingCategory,
  ListingCondition,
  ListingSortOption,
} from '../types/marketplace';

interface QuickCategoryOption {
  id: string;
  label: string;
  categories: ListingCategory[];
}

export const QUICK_CATEGORY_OPTIONS: readonly QuickCategoryOption[] = [
  { id: 'all', label: 'All', categories: [] },
  { id: 'textbooks', label: 'Textbooks & Notes', categories: ['textbooks'] },
  { id: 'electronics', label: 'Electronics', categories: ['electronics'] },
  {
    id: 'dorm_furniture',
    label: 'Dorm & Furniture',
    categories: ['dorm_essentials', 'hostel_furniture'],
  },
  { id: 'fashion', label: 'Fashion', categories: ['clothing'] },
  { id: 'food_snacks', label: 'Food & Snacks', categories: ['other'] },
  { id: 'services', label: 'Student Services', categories: ['services'] },
];

function categoriesMatchOption(
  selected: ListingCategory[],
  optionCategories: ListingCategory[]
): boolean {
  if (optionCategories.length === 0) {
    return selected.length === 0;
  }
  if (selected.length !== optionCategories.length) {
    return false;
  }
  return optionCategories.every((cat) => selected.includes(cat));
}

export function BrowsePage() {
  const { user, isVerified, loading: authLoading } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [listings, setListings] = useState<Listing[]>([]);
  const [loadingListings, setLoadingListings] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const [minPriceGhs, setMinPriceGhs] = useState('');
  const [maxPriceGhs, setMaxPriceGhs] = useState('');
  const [refineOpen, setRefineOpen] = useState(false);

  const catalogSectionRef = useRef<HTMLElement>(null);

  const urlQuery = parseSearchQueryParam(searchParams.get('q'));

  const {
    favoriteIds,
    favoritesError,
    isFavorite,
    isPending: isFavoritePending,
    toggleFavorite,
  } = useFavorites();

  const selectedCategories = useMemo(
    () => parseCategoryFilterParam(searchParams.get('category')),
    [searchParams]
  );

  const selectedConditions = useMemo(
    () => parseConditionFilterParam(searchParams.get('condition')),
    [searchParams]
  );

  const selectedSellerId = useMemo(
    () => parseSellerFilterParam(searchParams.get('seller')),
    [searchParams]
  );
  const [resolvedSellerName, setResolvedSellerName] = useState<string | null>(null);

  const savedOnly = useMemo(
    () => parseSavedOnlyParam(searchParams.get('saved')),
    [searchParams]
  );

  const sortBy = useMemo(
    () => parseSortOptionParam(searchParams.get('sort')),
    [searchParams]
  );

  const clearSellerFilter = () => {
    const updated = new URLSearchParams(searchParams);
    updated.delete('seller');
    setSearchParams(updated, { replace: true });
  };

  const handleSavedOnlyChange = (nextSavedOnly: boolean) => {
    const updated = new URLSearchParams(searchParams);
    if (nextSavedOnly) {
      updated.set('saved', '1');
    } else {
      updated.delete('saved');
    }
    setSearchParams(updated, { replace: true });
  };

  const handleSortChange = (nextSort: ListingSortOption) => {
    const updated = new URLSearchParams(searchParams);
    if (nextSort === 'newest') {
      updated.delete('sort');
    } else {
      updated.set('sort', nextSort);
    }
    setSearchParams(updated, { replace: true });
  };

  const clearSearchQuery = () => {
    const updated = new URLSearchParams(searchParams);
    updated.delete('q');
    setSearchParams(updated, { replace: true });
  };

  const updateSelectedCategories = (next: ListingCategory[]) => {
    const updated = new URLSearchParams(searchParams);
    if (next.length === 0) {
      updated.delete('category');
    } else {
      updated.set('category', next.join(','));
    }
    setSearchParams(updated, { replace: true });
  };

  const toggleCategory = (cat: ListingCategory) => {
    if (selectedCategories.includes(cat)) {
      updateSelectedCategories(selectedCategories.filter((c) => c !== cat));
    } else {
      updateSelectedCategories([...selectedCategories, cat]);
    }
  };

  const updateSelectedConditions = (next: ListingCondition[]) => {
    const updated = new URLSearchParams(searchParams);
    if (next.length === 0) {
      updated.delete('condition');
    } else {
      updated.set('condition', next.join(','));
    }
    setSearchParams(updated, { replace: true });
  };

  const toggleCondition = (cond: ListingCondition) => {
    if (selectedConditions.includes(cond)) {
      updateSelectedConditions(selectedConditions.filter((c) => c !== cond));
    } else {
      updateSelectedConditions([...selectedConditions, cond]);
    }
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user || !isVerified) {
      setListings([]);
      setLoadingListings(false);
      return;
    }

    setLoadingListings(true);
    setLoadError('');
    const unsubscribe = subscribeActiveListings(
      (items) => {
        setListings(items);
        setLoadingListings(false);
      },
      () => {
        setLoadError('Unable to load listings right now. Refresh or try again shortly.');
        setLoadingListings(false);
      }
    );

    return () => unsubscribe();
  }, [authLoading, user, isVerified]);

  useEffect(() => {
    if (!selectedSellerId || !isVerified) {
      setResolvedSellerName(null);
      return;
    }

    const fromActiveListing = listings.find((item) => item.sellerId === selectedSellerId)?.sellerName;
    if (fromActiveListing) {
      setResolvedSellerName(fromActiveListing);
      return;
    }

    let cancelled = false;
    getUserPublicProfile(selectedSellerId)
      .then((profile) => {
        if (!cancelled) {
          setResolvedSellerName(profile?.displayName ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedSellerName(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSellerId, isVerified, listings]);

  const sellerDisplayName = resolvedSellerName || 'Selected Seller';

  const activeSavedCount = useMemo(
    () => listings.filter((item) => item.status === 'active' && favoriteIds.has(item.id)).length,
    [listings, favoriteIds]
  );

  const hasActiveBoosts = useMemo(
    () => listings.some((item) => item.status === 'active' && isActiveBoostedListing(item)),
    [listings]
  );

  const listingsMatchingForConditionCounts = useMemo(
    () =>
      filterListings(listings, {
        query: urlQuery,
        categories: selectedCategories,
        sellerId: selectedSellerId,
        minPriceGhs,
        maxPriceGhs,
        onlySaved: savedOnly,
        favoriteIds,
      }),
    [
      listings,
      urlQuery,
      selectedCategories,
      selectedSellerId,
      minPriceGhs,
      maxPriceGhs,
      savedOnly,
      favoriteIds,
    ]
  );

  const conditionCounts = useMemo(
    () => countListingsByCondition(listingsMatchingForConditionCounts),
    [listingsMatchingForConditionCounts]
  );

  const filteredListings = useMemo(() => {
    const base = filterListings(listings, {
      query: urlQuery,
      categories: selectedCategories,
      conditions: selectedConditions,
      sellerId: selectedSellerId,
      minPriceGhs,
      maxPriceGhs,
      sortBy,
      onlySaved: savedOnly,
      favoriteIds,
    });

    if (sortBy !== 'newest' || urlQuery.trim() !== '') {
      return base;
    }

    const boosted: Listing[] = [];
    const regular: Listing[] = [];
    for (const item of base) {
      if (isActiveBoostedListing(item)) {
        boosted.push(item);
      } else {
        regular.push(item);
      }
    }
    return [...boosted, ...regular];
  }, [
    listings,
    urlQuery,
    selectedCategories,
    selectedConditions,
    selectedSellerId,
    minPriceGhs,
    maxPriceGhs,
    sortBy,
    savedOnly,
    favoriteIds,
  ]);

  const trimmedQuery = urlQuery.trim();

  const activeRefineCount =
    selectedConditions.length +
    (minPriceGhs.trim() !== '' ? 1 : 0) +
    (maxPriceGhs.trim() !== '' ? 1 : 0);

  const hasActiveFilters =
    trimmedQuery !== '' ||
    Boolean(selectedSellerId) ||
    selectedCategories.length > 0 ||
    activeRefineCount > 0;

  const clearFilters = () => {
    setMinPriceGhs('');
    setMaxPriceGhs('');
    const updated = new URLSearchParams(searchParams);
    updated.delete('category');
    updated.delete('condition');
    updated.delete('seller');
    updated.delete('q');
    setSearchParams(updated, { replace: true });
  };

  const scrollToListings = () => {
    if (catalogSectionRef.current && typeof catalogSectionRef.current.scrollIntoView === 'function') {
      catalogSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const activeQuickOption = QUICK_CATEGORY_OPTIONS.find((opt) =>
    categoriesMatchOption(selectedCategories, opt.categories)
  );

  const resultsHeading = (() => {
    if (selectedSellerId) {
      return savedOnly
        ? `Saved listings by ${sellerDisplayName}`
        : `Listings by ${sellerDisplayName}`;
    }
    if (savedOnly) {
      return trimmedQuery ? `Saved items matching "${trimmedQuery}"` : 'Saved Wishlist Items';
    }
    if (trimmedQuery && activeQuickOption && activeQuickOption.id !== 'all') {
      return `${activeQuickOption.label} matching "${trimmedQuery}"`;
    }
    if (trimmedQuery) {
      return `Results for "${trimmedQuery}"`;
    }
    if (activeQuickOption && activeQuickOption.id !== 'all') {
      return activeQuickOption.label;
    }
    if (selectedCategories.length === 1) {
      return CATEGORY_LABEL_MAP[selectedCategories[0]];
    }
    return 'Featured & New Arrivals';
  })();

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-5 sm:space-y-6">
      {/* 2. Compact Hero Banner */}
      <section
        aria-label="Campus Market hero banner"
        className="bg-white border border-stone-200 rounded-2xl overflow-hidden"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 items-center">
          <div className="lg:col-span-7 px-5 py-5 sm:px-7 sm:py-6 lg:px-8 flex flex-col justify-center space-y-2.5">
            <p className="text-xs font-medium text-emerald-900 tracking-wide">
              Verified Student Marketplace · Priced in Ghana Cedis (GH₵)
            </p>
            <h1 className="font-display text-2xl sm:text-3xl lg:text-[2.15rem] font-bold tracking-tight text-zinc-950 text-balance leading-[1.12]">
              Buy, Sell &amp; Trade Safely on Campus
            </h1>
            <p className="text-sm sm:text-[15px] text-zinc-600 max-w-2xl leading-relaxed">
              Verified student marketplace for textbooks, gadgets, dorm essentials, and campus
              services.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={scrollToListings}
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-950 rounded-xl transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
              >
                Browse Listings
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <Link
                to={isVerified ? '/sell' : '/auth'}
                state={isVerified ? undefined : { from: '/sell' }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-5 py-2 text-sm font-semibold text-zinc-900 bg-[#F4F1EA] hover:bg-stone-200/80 border border-stone-200 rounded-xl transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
              >
                <Plus className="w-4 h-4 text-emerald-900" aria-hidden="true" />
                Post an Item
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 px-4 pb-4 sm:px-6 sm:pb-6 lg:py-5 lg:pl-0 lg:pr-6">
            <div className="w-full aspect-[4/3] lg:aspect-video rounded-xl overflow-hidden bg-[#F4F1EA] ring-1 ring-emerald-900/15 shadow-xs relative">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/ghana_campus_meetup_hero_1796966388739.jpg"
                  alt="Ghanaian university students smiling on a sunny campus courtyard exchanging a laptop and textbooks during a Mobile Money meetup handover"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#F4F1EA] to-[#E6EFEA] text-emerald-950 p-6 text-center">
                  <ImageOff className="w-6 h-6 mb-1.5 opacity-70" aria-hidden="true" />
                  <span className="text-xs font-semibold">Campus Market · Safe Campus Meetup</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Quick Category Filter Bar */}
      <section aria-label="Quick category filter" className="flex items-center gap-2 overflow-x-auto pb-1">
        {QUICK_CATEGORY_OPTIONS.map((option) => {
          const active = categoriesMatchOption(selectedCategories, option.categories);
          return (
            <button
              key={option.id}
              type="button"
              onClick={() =>
                updateSelectedCategories(
                  option.categories.length === 0 ? [] : active ? [] : option.categories
                )
              }
              aria-pressed={active}
              className={`min-h-[40px] px-4 py-2 text-sm font-medium rounded-full border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900 ${
                active
                  ? 'bg-emerald-900 text-white border-emerald-900 shadow-2xs'
                  : 'bg-white text-zinc-700 border-stone-200 hover:border-emerald-900/40 hover:text-emerald-950'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </section>

      {/* Verification Gate for Signed-Out / Unverified Visitors */}
      {!authLoading && (!user || !isVerified) && (
        <section
          id="listings-section"
          ref={catalogSectionRef}
          className="bg-white border border-stone-200 rounded-2xl p-7 sm:p-10 text-center space-y-3 scroll-mt-24"
        >
          <h2 className="text-xl font-bold text-zinc-950">
            Sign in to browse live campus listings
          </h2>
          <p className="text-sm text-zinc-600 max-w-lg mx-auto leading-relaxed">
            {trimmedQuery
              ? `Sign in and verify your email to search active campus listings matching "${trimmedQuery}".`
              : 'Create an account with your email address to browse live listings, message sellers, save wishlist items, and place orders.'}
          </p>
          <div className="pt-1">
            <Link
              to="/auth"
              className="inline-flex items-center justify-center px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-950 rounded-xl transition-colors"
            >
              {user ? 'Complete Email Verification' : 'Sign In / Create Account'}
            </Link>
          </div>
        </section>
      )}

      {/* 4. Featured & New Arrivals Grid */}
      {isVerified && (
        <>
          {hasActiveBoosts && (
            <SpotlightBillboard
              listings={listings}
              loading={loadingListings}
              onRecordImpression={(listingId) => {
                void recordSpotlightImpression(listingId);
              }}
              onRecordClick={(listingId) => {
                void recordSpotlightClick(listingId);
              }}
            />
          )}

          <section
            id="listings-section"
            ref={catalogSectionRef}
            aria-label="Featured and new arrivals"
            className="space-y-4 scroll-mt-24"
          >
            {/* Section Header & Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-baseline gap-2 min-w-0">
                <h2 className="font-display text-lg sm:text-xl font-bold text-zinc-950 truncate">
                  {resultsHeading}
                </h2>
                <span className="font-mono text-xs sm:text-sm font-medium text-zinc-500 tabular-nums shrink-0">
                  ({filteredListings.length})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">
                {/* Sort by: Latest / Price: Low to High toggle */}
                <div className="inline-flex items-center gap-2">
                  <span className="text-xs font-medium text-zinc-600 whitespace-nowrap">
                    Sort by:
                  </span>
                  <div
                    role="group"
                    aria-label="Sort listings"
                    className="inline-flex items-center p-1 bg-stone-100 border border-stone-200 rounded-xl"
                  >
                    <button
                      type="button"
                      onClick={() => handleSortChange('newest')}
                      aria-pressed={sortBy === 'newest'}
                      className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        sortBy === 'newest'
                          ? 'bg-white text-emerald-950 font-semibold shadow-2xs'
                          : 'text-zinc-600 hover:text-zinc-950'
                      }`}
                    >
                      Latest
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSortChange('price_asc')}
                      aria-pressed={sortBy === 'price_asc'}
                      className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        sortBy === 'price_asc'
                          ? 'bg-white text-emerald-950 font-semibold shadow-2xs'
                          : 'text-zinc-600 hover:text-zinc-950'
                      }`}
                    >
                      Price: Low to High
                    </button>
                  </div>
                </div>

                {/* Wishlist Quick Toggle */}
                <button
                  type="button"
                  onClick={() => handleSavedOnlyChange(!savedOnly)}
                  aria-pressed={savedOnly}
                  className={`inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
                    savedOnly
                      ? 'bg-emerald-900 text-white border-emerald-900'
                      : 'bg-white text-zinc-800 border-stone-200 hover:border-stone-300'
                  }`}
                >
                  <Heart
                    className={`w-3.5 h-3.5 ${savedOnly ? 'fill-current' : 'text-emerald-900'}`}
                    aria-hidden="true"
                  />
                  <span>Saved</span>
                  <span className="font-mono tabular-nums">({activeSavedCount})</span>
                </button>

                {/* Refine Condition & Price Drawer Toggle */}
                <button
                  type="button"
                  onClick={() => setRefineOpen((prev) => !prev)}
                  aria-expanded={refineOpen}
                  aria-controls="home-refine-filters"
                  className={`inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
                    refineOpen || activeRefineCount > 0
                      ? 'bg-emerald-50 text-emerald-950 border-emerald-900/30'
                      : 'bg-white text-zinc-800 border-stone-200 hover:border-stone-300'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Filter</span>
                  {activeRefineCount > 0 && (
                    <span className="font-mono tabular-nums">({activeRefineCount})</span>
                  )}
                </button>
              </div>
            </div>

            {/* Collapsible Condition & Price Filter Bar */}
            {refineOpen && (
              <div
                id="home-refine-filters"
                className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col md:flex-row md:items-end justify-between gap-4"
              >
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-zinc-800">Condition</span>
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Condition filter">
                    {LISTING_CONDITIONS.map((cond) => {
                      const active = selectedConditions.includes(cond.value);
                      const count = conditionCounts[cond.value] ?? 0;
                      return (
                        <button
                          key={cond.value}
                          type="button"
                          onClick={() => toggleCondition(cond.value)}
                          aria-pressed={active}
                          className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-emerald-900 text-white border-emerald-900'
                              : 'bg-[#FAF9F6] text-zinc-700 border-stone-200 hover:border-stone-300'
                          }`}
                        >
                          {cond.label}{' '}
                          <span className="font-mono opacity-80 tabular-nums">({count})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label htmlFor="refine-min-price" className="block text-xs font-medium text-zinc-600 mb-1">
                      Min (GH₵)
                    </label>
                    <input
                      id="refine-min-price"
                      type="number"
                      min="0"
                      step="1"
                      inputMode="decimal"
                      value={minPriceGhs}
                      onChange={(e) => setMinPriceGhs(e.target.value)}
                      placeholder="0"
                      className="w-28 h-9 px-2.5 text-xs bg-white border border-stone-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-emerald-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="refine-max-price" className="block text-xs font-medium text-zinc-600 mb-1">
                      Max (GH₵)
                    </label>
                    <input
                      id="refine-max-price"
                      type="number"
                      min="0"
                      step="1"
                      inputMode="decimal"
                      value={maxPriceGhs}
                      onChange={(e) => setMaxPriceGhs(e.target.value)}
                      placeholder="5000"
                      className="w-28 h-9 px-2.5 text-xs bg-white border border-stone-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-emerald-900"
                    />
                  </div>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="h-9 px-3 text-xs font-semibold text-emerald-900 hover:underline whitespace-nowrap"
                    >
                      Reset all
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Active Filter Summary Chips */}
            {(trimmedQuery !== '' ||
              Boolean(selectedSellerId) ||
              selectedCategories.length > 0 ||
              selectedConditions.length > 0) && (
              <div
                className="flex flex-wrap items-center gap-2"
                aria-label="Active search and filter tags"
              >
                {selectedSellerId && (
                  <button
                    type="button"
                    onClick={clearSellerFilter}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-900/20 rounded-lg transition-colors max-w-full"
                  >
                    <span className="truncate max-w-[220px]">Seller: {sellerDisplayName}</span>
                    <X className="w-3 h-3 shrink-0" aria-hidden="true" />
                  </button>
                )}

                {trimmedQuery !== '' && (
                  <button
                    type="button"
                    onClick={clearSearchQuery}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-zinc-800 bg-white hover:bg-stone-100 border border-stone-200 rounded-lg transition-colors max-w-full"
                  >
                    <span className="truncate max-w-[220px]">Search: &ldquo;{trimmedQuery}&rdquo;</span>
                    <X className="w-3 h-3 shrink-0" aria-hidden="true" />
                  </button>
                )}

                {selectedCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleCategory(cat)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-900/20 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <span>{CATEGORY_LABEL_MAP[cat]}</span>
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                ))}

                {selectedConditions.map((cond) => (
                  <button
                    key={cond}
                    type="button"
                    onClick={() => toggleCondition(cond)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-zinc-800 bg-white hover:bg-stone-100 border border-stone-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <span>Condition: {CONDITION_LABEL_MAP[cond]}</span>
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                ))}

                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-xs font-medium text-emerald-900 hover:underline whitespace-nowrap px-1"
                >
                  Clear all
                </button>
              </div>
            )}

            {(loadError || favoritesError) && (
              <div
                className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-4 text-sm"
                role="alert"
              >
                {loadError || favoritesError}
              </div>
            )}

            {/* 4-column Desktop / 2-column Mobile Product Grid */}
            {loadingListings ? (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <div
                    key={n}
                    className="bg-white border border-stone-200 rounded-xl overflow-hidden animate-pulse"
                  >
                    <div className="aspect-[4/3] bg-stone-200" />
                    <div className="p-3 sm:p-4 space-y-2">
                      <div className="h-4 w-1/2 bg-stone-200 rounded" />
                      <div className="h-4 w-3/4 bg-stone-200 rounded" />
                      <div className="h-3 w-2/3 bg-stone-200 rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredListings.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-3">
                <h3 className="text-base font-semibold text-zinc-950">
                  {savedOnly && activeSavedCount === 0
                    ? 'No wishlist items saved yet'
                    : savedOnly
                      ? 'No saved listings match your filters'
                      : hasActiveFilters
                        ? 'No listings match your search or filters'
                        : 'No active listings yet'}
                </h3>
                <p className="text-sm text-zinc-600 max-w-md mx-auto">
                  {savedOnly && activeSavedCount === 0
                    ? 'Tap the heart button on any listing to save items to your wishlist.'
                    : savedOnly
                      ? 'Try clearing a keyword, category pill, or price limit to view your other saved items.'
                      : hasActiveFilters
                        ? 'Try a different keyword, pick All categories, or adjust your price range.'
                        : 'Be the first student to list an item on Campus Market.'}
                </p>
                {savedOnly && activeSavedCount === 0 ? (
                  <button
                    type="button"
                    onClick={() => handleSavedOnlyChange(false)}
                    className="inline-flex items-center px-4 py-2 text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-950 rounded-xl transition-colors"
                  >
                    Browse All Listings
                  </button>
                ) : hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex items-center px-4 py-2 text-sm font-medium text-zinc-800 bg-stone-100 hover:bg-stone-200 rounded-xl transition-colors"
                  >
                    Clear Filters
                  </button>
                ) : (
                  <Link
                    to="/sell"
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-950 rounded-xl transition-colors"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Post First Item
                  </Link>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5">
                {filteredListings.map((listing) => (
                  <ListingCard
                    key={listing.id}
                    listing={listing}
                    isFavorite={isFavorite(listing.id)}
                    favoritePending={isFavoritePending(listing.id)}
                    onToggleFavorite={(item) => void toggleFavorite(item)}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* 5. Campus Safety & Trust Strip (Footer Lead-in) */}
      <section
        aria-label="Campus safety and trust"
        className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6"
      >
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-50 text-emerald-900 border border-emerald-200/80 shrink-0"
          >
            <ShieldCheck className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-zinc-950">Verified Student Accounts</h3>
            <p className="text-xs text-zinc-600 mt-0.5 leading-relaxed">
              Academic email verification highlights trusted campus buyers and sellers.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-50 text-emerald-900 border border-emerald-200/80 shrink-0"
          >
            <MapPin className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-zinc-950">Safe On-Campus Meetups</h3>
            <p className="text-xs text-zinc-600 mt-0.5 leading-relaxed">
              Inspect items in person at busy university libraries, halls, and student centers.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-50 text-emerald-900 border border-emerald-200/80 shrink-0"
          >
            <MessageSquare className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-zinc-950">Direct In-App Chat</h3>
            <p className="text-xs text-zinc-600 mt-0.5 leading-relaxed">
              Message sellers directly to confirm condition, hall pickup, and price before ordering.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
