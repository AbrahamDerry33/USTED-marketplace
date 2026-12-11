import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ImageOff, MapPin } from 'lucide-react';
import { CONDITION_LABEL_MAP } from '../config/marketplace';
import { formatDisplayTitle, stripHtmlTags } from '../lib/listingValidation';
import { formatCediSymbol } from '../lib/money';
import type { Listing, ListingCondition } from '../types/marketplace';
import { VerifiedStudentBadge } from './VerifiedStudentBadge';

function getConditionBadgeText(condition: ListingCondition): string {
  if (condition === 'new') return 'Brand New';
  if (condition === 'like_new') return 'Like New';
  if (condition === 'good') return 'Used · Good';
  if (condition === 'fair') return 'Used';
  return CONDITION_LABEL_MAP[condition] ?? 'Used';
}

function resolveCardLocation(listing: Pick<Listing, 'pickupNote'>): string {
  const clean = listing.pickupNote ? stripHtmlTags(listing.pickupNote) : '';
  return clean.length >= 2 ? clean : 'On Campus';
}

interface ListingCardProps {
  listing: Listing;
  isFavorite?: boolean;
  favoritePending?: boolean;
  onToggleFavorite?: (listing: Listing) => void;
  priceDropPesewas?: number;
  savedAt?: Date | null;
}

export function ListingCard({
  listing,
  isFavorite = false,
  favoritePending = false,
  onToggleFavorite,
  priceDropPesewas,
  savedAt,
}: ListingCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const coverUrl = listing.images[0];
  const displayTitle = formatDisplayTitle(listing.title);
  const conditionText = getConditionBadgeText(listing.condition);
  const campusLocation = resolveCardLocation(listing);

  return (
    <article className="group relative bg-white border border-stone-200 rounded-xl overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 hover:border-stone-300 flex flex-col">
      {onToggleFavorite && (
        <button
          type="button"
          disabled={favoritePending}
          onClick={() => onToggleFavorite(listing)}
          aria-pressed={isFavorite}
          aria-label={
            isFavorite
              ? `Remove ${displayTitle} from wishlist`
              : `Save ${displayTitle} to wishlist`
          }
          title={isFavorite ? 'Remove from wishlist' : 'Save to wishlist'}
          className={`absolute top-2.5 right-2.5 z-10 inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full border backdrop-blur-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900 disabled:opacity-60 ${
            isFavorite
              ? 'bg-emerald-900 text-white border-emerald-950 hover:bg-emerald-950'
              : 'bg-white/95 text-zinc-700 border-stone-200 hover:text-emerald-900 hover:border-emerald-900/30 hover:bg-white'
          }`}
        >
          <Heart
            className={`w-4 h-4 transition-transform duration-150 ${
              isFavorite ? 'fill-current scale-105' : ''
            }`}
            aria-hidden="true"
          />
        </button>
      )}

      <Link
        to={`/listings/${listing.id}`}
        className="flex flex-col flex-1 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-emerald-900 rounded-xl"
      >
        <div className="aspect-[4/3] w-full bg-stone-100 overflow-hidden relative">
          {coverUrl && !imgFailed ? (
            <img
              src={coverUrl}
              alt={displayTitle}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-stone-100 to-[#EFECE5] text-zinc-500 p-4 text-center">
              <ImageOff className="w-6 h-6 mb-1.5" aria-hidden="true" />
              <span className="text-xs font-medium line-clamp-1">{displayTitle}</span>
            </div>
          )}

          <span className="absolute top-2.5 left-2.5 inline-flex items-center px-2 py-0.5 rounded-md bg-white/95 border border-stone-200/90 text-[11px] font-medium text-zinc-900 whitespace-nowrap">
            {conditionText}
          </span>
        </div>

        <div className="p-3 sm:p-4 flex flex-col flex-1 justify-between gap-2">
          <div className="space-y-1">
            <p className="font-mono text-sm sm:text-base font-bold text-emerald-950 tabular-nums leading-tight">
              {formatCediSymbol(listing.pricePesewas)}
            </p>
            <h3 className="text-sm sm:text-[15px] font-semibold text-zinc-950 group-hover:text-emerald-900 leading-snug line-clamp-1">
              {displayTitle}
            </h3>
          </div>

          <div className="flex items-center justify-between gap-1.5 pt-1 text-xs text-zinc-600">
            <span className="inline-flex items-center gap-1 min-w-0">
              <MapPin className="w-3.5 h-3.5 text-emerald-900 shrink-0" aria-hidden="true" />
              <span className="truncate">{campusLocation}</span>
            </span>
            {listing.sellerVerifiedStudent && <VerifiedStudentBadge size="xs" />}
          </div>

          {(priceDropPesewas !== undefined && priceDropPesewas > 0) || savedAt !== undefined ? (
            <div className="pt-1.5 mt-0.5 border-t border-stone-100 flex items-center justify-between gap-2 text-[11px] tabular-nums">
              {priceDropPesewas !== undefined && priceDropPesewas > 0 ? (
                <span className="font-semibold text-emerald-950 truncate">
                  Price dropped {formatCediSymbol(priceDropPesewas)}
                </span>
              ) : (
                <span className="text-zinc-600">Saved</span>
              )}
              {savedAt !== undefined && (
                <span className="text-zinc-600 shrink-0">
                  {savedAt
                    ? savedAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
                    : 'Just now'}
                </span>
              )}
            </div>
          ) : null}
        </div>
      </Link>
    </article>
  );
}
