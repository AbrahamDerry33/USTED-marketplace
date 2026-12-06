import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ImageOff,
  MapPin,
  Megaphone,
  Sparkles,
} from 'lucide-react';
import {
  getPickupLocationNote,
  isActiveBoostedListing,
  selectSpotlightListings,
} from '../lib/boosts';
import { formatDisplayTitle } from '../lib/listingValidation';
import { formatGhs } from '../lib/money';
import type { Listing } from '../types/marketplace';

interface SpotlightBillboardProps {
  listings: Listing[];
  loading?: boolean;
  onRecordImpression?: (listingId: string) => void;
  onRecordClick?: (listingId: string) => void;
}

function SpotlightCard({
  listing,
  isBoosted,
  onCardClick,
}: {
  listing: Listing;
  isBoosted: boolean;
  onCardClick?: (listing: Listing) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const coverUrl = listing.images[0];
  const pickupNote = getPickupLocationNote(listing);
  const displayTitle = formatDisplayTitle(listing.title);

  return (
    <Link
      to={`/listings/${listing.id}`}
      onClick={() => {
        if (isBoosted && onCardClick) {
          onCardClick(listing);
        }
      }}
      className="group w-[280px] sm:w-[300px] shrink-0 snap-start bg-zinc-50/70 hover:bg-emerald-50/40 border border-zinc-200 hover:border-emerald-900/30 rounded-xl p-3 flex items-center gap-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
    >
      <div className="w-20 h-20 rounded-lg overflow-hidden bg-zinc-100 border border-zinc-200 shrink-0 flex items-center justify-center">
        {coverUrl && !imgFailed ? (
          <img
            src={coverUrl}
            alt={displayTitle}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <ImageOff className="w-5 h-5 text-zinc-400" aria-hidden="true" />
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className={`font-semibold ${isBoosted ? 'text-emerald-900' : 'text-zinc-600'}`}>
            {isBoosted ? 'Boosted' : 'Spotlight'}
          </span>
          <span className="font-mono text-xs font-bold text-emerald-950 tabular-nums whitespace-nowrap">
            {formatGhs(listing.pricePesewas)}
          </span>
        </div>

        <h3 className="text-sm font-semibold text-zinc-950 group-hover:text-emerald-900 leading-snug line-clamp-1">
          {displayTitle}
        </h3>

        <p className="flex items-center gap-1 text-[11px] text-zinc-600 truncate">
          <MapPin className="w-3 h-3 text-emerald-900/80 shrink-0" aria-hidden="true" />
          <span className="truncate">{pickupNote}</span>
        </p>
      </div>
    </Link>
  );
}

function HeroSpotlightCard({
  listing,
  isBoosted,
  onCardClick,
}: {
  listing: Listing;
  isBoosted: boolean;
  onCardClick?: (listing: Listing) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const coverUrl = listing.images[0];
  const pickupNote = getPickupLocationNote(listing);
  const displayTitle = formatDisplayTitle(listing.title);

  return (
    <Link
      to={`/listings/${listing.id}`}
      onClick={() => {
        if (isBoosted && onCardClick) {
          onCardClick(listing);
        }
      }}
      className="group p-4 bg-white hover:bg-zinc-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-emerald-900"
    >
      <div className="flex items-center gap-4 min-w-0">
        <div className="w-24 h-20 sm:w-28 sm:h-22 rounded-xl overflow-hidden bg-zinc-100 border border-zinc-200 shrink-0 flex items-center justify-center">
          {coverUrl && !imgFailed ? (
            <img
              src={coverUrl}
              alt={displayTitle}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <ImageOff className="w-5 h-5 text-zinc-400" aria-hidden="true" />
          )}
        </div>

        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <span className={`font-semibold ${isBoosted ? 'text-emerald-900' : 'text-zinc-700'}`}>
              {isBoosted ? 'Boosted' : 'Spotlight'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 truncate">
              <MapPin className="w-3 h-3 text-emerald-900/80 shrink-0" aria-hidden="true" />
              <span className="truncate">{pickupNote}</span>
            </span>
          </div>

          <h3 className="text-base font-semibold text-zinc-950 group-hover:text-emerald-900 line-clamp-1">
            {displayTitle}
          </h3>

          <p className="text-xs text-zinc-600 line-clamp-1">{listing.description}</p>
        </div>
      </div>

      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
        <span className="font-mono text-base font-bold text-emerald-950 tabular-nums whitespace-nowrap">
          {formatGhs(listing.pricePesewas)}
        </span>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-900 group-hover:underline whitespace-nowrap">
          View listing
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

export function SpotlightBillboard({
  listings,
  loading = false,
  onRecordImpression,
  onRecordClick,
}: SpotlightBillboardProps) {
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const recordedImpressionIdsRef = useRef<Set<string>>(new Set());

  const { mode, items } = useMemo(() => selectSpotlightListings(listings), [listings]);

  const showCarousel = items.length >= 3;
  const visibleItems = useMemo(
    () => (showCarousel ? items : items.slice(0, 1)),
    [showCarousel, items]
  );

  // Record 1 impression per unique active boosted listing actually rendered.
  useEffect(() => {
    if (loading || mode !== 'boosted' || !onRecordImpression) return;

    for (const item of visibleItems) {
      if (isActiveBoostedListing(item) && !recordedImpressionIdsRef.current.has(item.id)) {
        recordedImpressionIdsRef.current.add(item.id);
        onRecordImpression(item.id);
      }
    }
  }, [loading, mode, visibleItems, onRecordImpression]);

  const scrollCarouselBy = (direction: -1 | 1) => {
    if (!carouselRef.current) return;
    carouselRef.current.scrollBy({
      left: direction * 316,
      behavior: 'smooth',
    });
  };

  if (loading) {
    return (
      <section
        aria-label="Loading Campus Spotlight"
        className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="h-4 w-40 bg-zinc-200 rounded animate-pulse" />
          <div className="h-4 w-28 bg-zinc-200 rounded animate-pulse" />
        </div>
        <div className="h-24 w-full rounded-xl bg-zinc-100 border border-zinc-200 animate-pulse" />
      </section>
    );
  }

  return (
    <section
      aria-labelledby="campus-spotlight-heading"
      data-spotlight-mode={mode}
      data-spotlight-layout={
        items.length === 0 ? 'empty' : showCarousel ? 'carousel' : 'single-hero'
      }
      className="bg-white border border-zinc-200 rounded-2xl overflow-hidden"
    >
      <div className="px-4 py-2.5 bg-zinc-50/80 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-900/15 text-emerald-900 shrink-0">
            {mode === 'boosted' ? (
              <Megaphone className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <h2
              id="campus-spotlight-heading"
              className="text-sm font-semibold text-zinc-950 truncate"
            >
              {mode === 'boosted' ? 'Campus Spotlight' : 'Featured on Campus'}
            </h2>
            <p className="text-[11px] text-zinc-600 truncate">
              {mode === 'boosted'
                ? 'Promoted student listings'
                : 'Recent active listing · Boost your listing to lead the spotlight'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {showCarousel && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => scrollCarouselBy(-1)}
                aria-label="Scroll spotlight left"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white border border-zinc-200 text-zinc-700 hover:text-zinc-950 hover:border-zinc-300 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => scrollCarouselBy(1)}
                aria-label="Scroll spotlight right"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white border border-zinc-200 text-zinc-700 hover:text-zinc-950 hover:border-zinc-300 transition-colors"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <Link
            to="/dashboard?tab=advertising"
            className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 text-xs font-semibold text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-900/20 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
          >
            <span>Boost Item</span>
            <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
          <p className="text-xs sm:text-sm text-zinc-600">
            No active items are in the Campus Spotlight yet. Post a listing and promote it with
            Mobile Money to reach buyers across campus.
          </p>
          <Link
            to="/sell"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-950 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Post &amp; Boost Listing
          </Link>
        </div>
      ) : !showCarousel ? (
        <HeroSpotlightCard
          listing={items[0]}
          isBoosted={mode === 'boosted'}
          onCardClick={(clicked) => onRecordClick?.(clicked.id)}
        />
      ) : (
        <div
          ref={carouselRef}
          role="region"
          aria-label="Featured campus listings carousel"
          className="flex items-stretch gap-3.5 overflow-x-auto snap-x snap-mandatory py-3.5 px-4 bg-white"
        >
          {items.map((listing) => (
            <SpotlightCard
              key={listing.id}
              listing={listing}
              isBoosted={mode === 'boosted'}
              onCardClick={(clicked) => onRecordClick?.(clicked.id)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
