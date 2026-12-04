import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ImageOff,
  MapPin,
  Megaphone,
  Pause,
  Play,
  Sparkles,
} from 'lucide-react';
import {
  getPickupLocationNote,
  isActiveBoostedListing,
  selectSpotlightListings,
} from '../lib/boosts';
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
  isClone = false,
  onCardClick,
}: {
  listing: Listing;
  isBoosted: boolean;
  isClone?: boolean;
  onCardClick?: (listing: Listing) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const coverUrl = listing.images[0];
  const pickupNote = getPickupLocationNote(listing);

  return (
    <Link
      to={`/listings/${listing.id}`}
      tabIndex={isClone ? -1 : undefined}
      onClick={() => {
        if (isBoosted && onCardClick) {
          onCardClick(listing);
        }
      }}
      className="group w-[264px] sm:w-[292px] shrink-0 snap-start bg-alabaster/70 hover:bg-forest-tint/45 border border-line hover:border-forest-border rounded-xl p-2.5 flex items-center gap-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
    >
      <div className="w-20 h-20 rounded-lg overflow-hidden bg-alabaster-subtle border border-line shrink-0 flex items-center justify-center">
        {coverUrl && !imgFailed ? (
          <img
            src={coverUrl}
            alt={isClone ? '' : listing.title}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <ImageOff className="w-5 h-5 text-ink-subtle" aria-hidden="true" />
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide rounded border whitespace-nowrap ${
              isBoosted
                ? 'bg-forest-tint text-forest border-forest-border'
                : 'bg-surface text-ink-muted border-line'
            }`}
          >
            {isBoosted ? 'Boosted' : 'Spotlight'}
          </span>
          <span className="font-mono text-xs font-bold text-forest tabular-nums whitespace-nowrap">
            {formatGhs(listing.pricePesewas)}
          </span>
        </div>

        <h3 className="text-sm font-semibold text-ink group-hover:text-forest leading-snug line-clamp-1">
          {listing.title}
        </h3>

        <p className="flex items-center gap-1 text-[11px] text-ink-muted truncate">
          <MapPin className="w-3 h-3 text-forest/80 shrink-0" aria-hidden="true" />
          <span className="truncate">{pickupNote}</span>
        </p>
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
  const [manuallyPaused, setManuallyPaused] = useState(false);
  const [pointerPaused, setPointerPaused] = useState(false);
  const recordedImpressionIdsRef = useRef<Set<string>>(new Set());

  const { mode, items } = useMemo(
    () => selectSpotlightListings(listings),
    [listings]
  );

  // Record 1 impression per unique active boosted listing rendered in the spotlight per session.
  useEffect(() => {
    if (loading || mode !== 'boosted' || !onRecordImpression) return;

    for (const item of items) {
      if (isActiveBoostedListing(item) && !recordedImpressionIdsRef.current.has(item.id)) {
        recordedImpressionIdsRef.current.add(item.id);
        onRecordImpression(item.id);
      }
    }
  }, [loading, mode, items, onRecordImpression]);

  // Repeat compact cards inside a half-track if fewer than 4 items so the marquee glides seamlessly.
  const displayGroup = useMemo(() => {
    if (items.length === 0) return [];
    const repeatCount = items.length < 4 ? Math.ceil(4 / items.length) : 1;
    const repeated: { listing: Listing; keySuffix: string; isPrimary: boolean }[] = [];
    for (let r = 0; r < repeatCount; r += 1) {
      for (const item of items) {
        repeated.push({
          listing: item,
          keySuffix: `${item.id}-${r}`,
          isPrimary: r === 0,
        });
      }
    }
    return repeated;
  }, [items]);

  const durationSeconds = Math.max(26, displayGroup.length * 7);
  const isPaused = manuallyPaused || pointerPaused;

  if (loading) {
    return (
      <section
        aria-label="Loading Campus Spotlight"
        className="bg-surface border border-line rounded-xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="h-4 w-40 bg-alabaster-muted rounded animate-pulse" />
          <div className="h-4 w-28 bg-alabaster-muted rounded animate-pulse" />
        </div>
        <div className="flex gap-3 overflow-hidden">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="w-[272px] h-[102px] shrink-0 rounded-xl bg-alabaster border border-line animate-pulse"
            />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="campus-spotlight-heading"
      data-spotlight-mode={mode}
      className="bg-surface border border-line rounded-xl overflow-hidden"
    >
      <div className="px-4 py-2.5 bg-alabaster/85 border-b border-line flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-forest-tint border border-forest-border text-forest shrink-0">
            {mode === 'boosted' ? (
              <Megaphone className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <h2
              id="campus-spotlight-heading"
              className="text-sm font-semibold text-ink truncate"
            >
              {mode === 'boosted' ? 'Campus Spotlight' : 'Featured on Campus'}
            </h2>
            <p className="text-[11px] text-ink-muted truncate">
              {mode === 'boosted'
                ? 'Promoted student listings · Hover, focus, or tap to pause'
                : 'Recent active listings · Boost your listing to lead the billboard'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {items.length > 0 && (
            <button
              type="button"
              aria-pressed={isPaused}
              aria-label={isPaused ? 'Resume spotlight motion' : 'Pause spotlight motion'}
              onClick={() => {
                if (isPaused) {
                  setManuallyPaused(false);
                  setPointerPaused(false);
                } else {
                  setManuallyPaused(true);
                }
              }}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink bg-surface border border-line hover:border-line-strong rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
            >
              {isPaused ? (
                <>
                  <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                  <span>Resume</span>
                </>
              ) : (
                <>
                  <Pause className="w-3 h-3" aria-hidden="true" />
                  <span>Pause</span>
                </>
              )}
            </button>
          )}

          <Link
            to="/dashboard?tab=advertising"
            className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 text-xs font-semibold text-forest bg-forest-tint hover:bg-forest-border/40 border border-forest-border rounded-lg transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
          >
            <span>Boost Item</span>
            <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface">
          <p className="text-xs sm:text-sm text-ink-muted">
            No active items are in the Campus Spotlight yet. Post a listing and promote it with
            Mobile Money to reach buyers across campus.
          </p>
          <Link
            to="/sell"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-forest hover:bg-forest-hover rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Post &amp; Boost Listing
          </Link>
        </div>
      ) : (
        <div
          className="spotlight-marquee-viewport py-3 px-3.5 bg-surface"
          data-paused={isPaused ? 'true' : 'false'}
          onPointerDown={() => setPointerPaused(true)}
          onTouchStart={() => setPointerPaused(true)}
          onPointerLeave={() => setPointerPaused(false)}
          role="region"
          aria-label="Moving campus spotlight listings"
        >
          <div
            className="spotlight-marquee-track"
            style={{ ['--spotlight-duration' as string]: `${durationSeconds}s` }}
          >
            <div className="spotlight-marquee-group">
              {displayGroup.map(({ listing, keySuffix }) => (
                <SpotlightCard
                  key={`primary-${keySuffix}`}
                  listing={listing}
                  isBoosted={mode === 'boosted'}
                  onCardClick={(clicked) => onRecordClick?.(clicked.id)}
                />
              ))}
            </div>

            <div className="spotlight-marquee-group spotlight-marquee-clone" aria-hidden="true">
              {displayGroup.map(({ listing, keySuffix }) => (
                <SpotlightCard
                  key={`clone-${keySuffix}`}
                  listing={listing}
                  isBoosted={mode === 'boosted'}
                  isClone
                  onCardClick={(clicked) => onRecordClick?.(clicked.id)}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
