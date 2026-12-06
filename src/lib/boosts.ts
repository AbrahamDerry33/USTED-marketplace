import { CATEGORY_LABEL_MAP } from '../config/marketplace';
import type {
  BoostCampaignStatus,
  BoostTierId,
  Listing,
  MoMoNetwork,
} from '../types/marketplace';
import { normalizeGhanaPhone } from './localPayments';
import { stripHtmlTags } from './listingValidation';

export interface BoostTierConfig {
  id: BoostTierId;
  name: string;
  shortLabel: string;
  durationHours: number;
  amountPesewas: number;
  badgeText: string;
  description: string;
  priorityWeight: number;
}

export const BOOST_TIERS: readonly BoostTierConfig[] = [
  {
    id: '24h_spotlight',
    name: '24-Hour Spotlight',
    shortLabel: '24h Spotlight',
    durationHours: 24,
    amountPesewas: 500, // GHS 5.00
    badgeText: 'Quick Lift',
    description: 'Feature your item in the moving Browse Spotlight strip for 24 hours.',
    priorityWeight: 1,
  },
  {
    id: '3d_campus',
    name: '3-Day Campus Boost',
    shortLabel: '3-Day Boost',
    durationHours: 72,
    amountPesewas: 1200, // GHS 12.00
    badgeText: 'Most Popular',
    description: 'Strong multi-day visibility for textbooks, electronics, and dorm gear.',
    priorityWeight: 2,
  },
  {
    id: '7d_feature',
    name: '7-Day Feature',
    shortLabel: '7-Day Feature',
    durationHours: 168,
    amountPesewas: 2500, // GHS 25.00
    badgeText: 'Top Rotation',
    description: 'Full-week featured placement with priority rotation ahead of standard tiers.',
    priorityWeight: 3,
  },
] as const;

export const BOOST_TIER_MAP: Record<BoostTierId, BoostTierConfig> = {
  '24h_spotlight': BOOST_TIERS[0],
  '3d_campus': BOOST_TIERS[1],
  '7d_feature': BOOST_TIERS[2],
};

export const CAMPUS_MARKET_AD_MERCHANT = {
  mtn: {
    label: 'MTN MoMo Merchant',
    dialCode: '*170#',
    number: '059 840 2100',
    accountName: 'Campus Market Ads GH',
  },
  telecel: {
    label: 'Telecel Cash Merchant',
    dialCode: '*110#',
    number: '020 840 2100',
    accountName: 'Campus Market Ads GH',
  },
  at: {
    label: 'ATMoney Merchant',
    dialCode: '*110#',
    number: '027 840 2100',
    accountName: 'Campus Market Ads GH',
  },
} as const satisfies Record<
  MoMoNetwork,
  { label: string; dialCode: string; number: string; accountName: string }
>;

export function isValidBoostTierId(value: unknown): value is BoostTierId {
  return value === '24h_spotlight' || value === '3d_campus' || value === '7d_feature';
}

export function getBoostTierConfig(tierId: BoostTierId | undefined): BoostTierConfig | null {
  if (!tierId || !isValidBoostTierId(tierId)) return null;
  return BOOST_TIER_MAP[tierId];
}

export function resolveBoostCampaignStatus(
  listing: Pick<Listing, 'status' | 'boostStatus' | 'boostExpiresAt' | 'boostTier'>,
  nowMs = Date.now()
): BoostCampaignStatus {
  const hasCampaignMetadata = Boolean(
    listing.boostExpiresAt || listing.boostTier || listing.boostStatus
  );
  if (!hasCampaignMetadata) {
    return 'none';
  }

  const expiresMs = listing.boostExpiresAt ? listing.boostExpiresAt.getTime() : null;
  if (expiresMs === null) {
    return 'none';
  }

  if (expiresMs <= nowMs) {
    return 'expired';
  }

  if (listing.status !== 'active' || listing.boostStatus === 'paused') {
    return 'paused';
  }

  if (listing.boostStatus === 'active') {
    return 'active';
  }

  return 'none';
}

export function isActiveBoostedListing(
  listing: Pick<Listing, 'status' | 'boostStatus' | 'boostExpiresAt' | 'boostTier'>,
  nowMs = Date.now()
): boolean {
  return resolveBoostCampaignStatus(listing, nowMs) === 'active';
}

/**
 * Computes the new `boostExpiresAt` timestamp for an activated or renewed tier.
 * Uses `startedAtMs + tier.durationHours` so Firestore's <= 8-day window rule always passes.
 */
export function calculateBoostExpiration(startedAtMs: number, tierId: BoostTierId): Date {
  const tier = BOOST_TIER_MAP[tierId];
  return new Date(startedAtMs + tier.durationHours * 60 * 60 * 1000);
}

export function formatBoostRemainingTime(
  expiresAt: Date | null | undefined,
  nowMs = Date.now(),
  campaignStatus?: BoostCampaignStatus
): string {
  if (campaignStatus === 'expired') return 'Expired';
  if (!expiresAt) return 'Not boosted';

  const diffMs = expiresAt.getTime() - nowMs;
  if (diffMs <= 0) return 'Expired';

  const totalMinutes = Math.floor(diffMs / 60_000);
  if (totalMinutes < 1) return 'Under 1m left';
  if (totalMinutes < 60) return `${totalMinutes}m left`;

  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    return remMinutes > 0 ? `${totalHours}h ${remMinutes}m left` : `${totalHours}h left`;
  }

  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `${days}d ${remHours}h left` : `${days}d left`;
}

export function getPickupLocationNote(
  listing: Pick<Listing, 'pickupNote' | 'category'>
): string {
  const cleanNote = listing.pickupNote ? stripHtmlTags(listing.pickupNote) : '';
  if (cleanNote.length >= 2) {
    return cleanNote;
  }
  const categoryLabel = CATEGORY_LABEL_MAP[listing.category];
  return categoryLabel ? `Campus Meetup · ${categoryLabel}` : 'Campus Meetup';
}

export interface SpotlightSelection {
  mode: 'boosted' | 'fallback';
  items: Listing[];
}

/**
 * Selects active boosted listings for the Campus Spotlight Billboard.
 * When no active boosted listings exist, falls back gracefully to recent active listings.
 */
export function selectSpotlightListings(
  listings: Listing[],
  nowMs = Date.now(),
  maxItems = 10
): SpotlightSelection {
  const seenIds = new Set<string>();
  const activeListings: Listing[] = [];
  for (const item of listings) {
    if (item.status !== 'active' || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    activeListings.push(item);
  }

  const boosted = activeListings
    .filter((item) => isActiveBoostedListing(item, nowMs))
    .sort((a, b) => {
      const weightA = a.boostTier ? BOOST_TIER_MAP[a.boostTier].priorityWeight : 0;
      const weightB = b.boostTier ? BOOST_TIER_MAP[b.boostTier].priorityWeight : 0;
      if (weightA !== weightB) return weightB - weightA;

      const startedA = a.boostStartedAt ? a.boostStartedAt.getTime() : 0;
      const startedB = b.boostStartedAt ? b.boostStartedAt.getTime() : 0;
      if (startedA !== startedB) return startedB - startedA;

      const createdA = a.createdAt ? a.createdAt.getTime() : 0;
      const createdB = b.createdAt ? b.createdAt.getTime() : 0;
      return createdB - createdA;
    });

  if (boosted.length > 0) {
    return {
      mode: 'boosted',
      items: boosted.slice(0, maxItems),
    };
  }

  const fallback = [...activeListings].sort((a, b) => {
    const createdA = a.createdAt ? a.createdAt.getTime() : 0;
    const createdB = b.createdAt ? b.createdAt.getTime() : 0;
    return createdB - createdA;
  });

  return {
    mode: 'fallback',
    items: fallback.slice(0, maxItems),
  };
}

export interface ValidatedBoostPaymentInput {
  tierId: BoostTierId;
  momoNetwork: MoMoNetwork;
  momoPhone: string;
  transactionId: string;
}

export function validateBoostPaymentInput(input: {
  tierId?: unknown;
  momoNetwork?: unknown;
  momoPhone?: unknown;
  transactionId?: unknown;
}): { valid: boolean; errors: Record<string, string>; payload?: ValidatedBoostPaymentInput } {
  const errors: Record<string, string> = {};

  if (!isValidBoostTierId(input.tierId)) {
    errors.tierId = 'Select a valid GHS boost tier.';
  }

  const network = input.momoNetwork;
  if (network !== 'mtn' && network !== 'telecel' && network !== 'at') {
    errors.momoNetwork = 'Select MTN MoMo, Telecel Cash, or ATMoney.';
  }

  const normalizedPhone =
    typeof input.momoPhone === 'string' ? normalizeGhanaPhone(input.momoPhone) : '';
  if (!normalizedPhone) {
    errors.momoPhone = 'Enter a valid Ghana MoMo number (e.g. 0241234567 or +233241234567).';
  }

  const cleanTx =
    typeof input.transactionId === 'string' ? stripHtmlTags(input.transactionId).slice(0, 80) : '';
  if (cleanTx.length < 3) {
    errors.transactionId = 'Enter your Mobile Money Transaction ID (at least 3 characters).';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    payload: {
      tierId: input.tierId as BoostTierId,
      momoNetwork: network as MoMoNetwork,
      momoPhone: normalizedPhone,
      transactionId: cleanTx,
    },
  };
}

/**
 * Pure transition helper activating or renewing a boost on a listing.
 */
export function applyBoostActivation(
  listing: Listing,
  payment: ValidatedBoostPaymentInput,
  nowMs = Date.now()
): Listing {
  if (listing.status !== 'active') {
    throw new Error('Only active listings can be boosted.');
  }
  const tier = BOOST_TIER_MAP[payment.tierId];
  const startedAt = new Date(nowMs);
  const expiresAt = calculateBoostExpiration(nowMs, payment.tierId);

  return {
    ...listing,
    boostTier: payment.tierId,
    boostStatus: 'active',
    boostStartedAt: startedAt,
    boostExpiresAt: expiresAt,
    boostAmountPesewas: tier.amountPesewas,
    boostPaymentNetwork: payment.momoNetwork,
    boostPaymentPhone: payment.momoPhone,
    boostPaymentReference: payment.transactionId,
    boostImpressions: listing.boostImpressions ?? 0,
    boostClicks: listing.boostClicks ?? 0,
    updatedAt: startedAt,
  };
}

/**
 * Pure transition helper incrementing spotlight impressions for an active boosted listing.
 */
export function applySpotlightImpression(listing: Listing, nowMs = Date.now()): Listing {
  if (!isActiveBoostedListing(listing, nowMs)) {
    return listing;
  }
  return {
    ...listing,
    boostImpressions: (listing.boostImpressions ?? 0) + 1,
  };
}

/**
 * Pure transition helper incrementing spotlight clicks for an active boosted listing.
 */
export function applySpotlightClick(listing: Listing, nowMs = Date.now()): Listing {
  if (!isActiveBoostedListing(listing, nowMs)) {
    return listing;
  }
  return {
    ...listing,
    boostClicks: (listing.boostClicks ?? 0) + 1,
  };
}

export function computeBoostCtrPercent(impressions = 0, clicks = 0): number {
  if (!Number.isFinite(impressions) || impressions <= 0) return 0;
  if (!Number.isFinite(clicks) || clicks <= 0) return 0;
  return Number(((clicks / impressions) * 100).toFixed(1));
}

export interface AdCampaignSummary {
  totalCampaigns: number;
  activeCount: number;
  pausedCount: number;
  expiredCount: number;
  totalImpressions: number;
  totalClicks: number;
  ctrPercent: number;
  totalSpendPesewas: number;
}

export function summarizeAdCampaigns(
  listings: Listing[],
  nowMs = Date.now()
): AdCampaignSummary {
  let totalCampaigns = 0;
  let activeCount = 0;
  let pausedCount = 0;
  let expiredCount = 0;
  let totalImpressions = 0;
  let totalClicks = 0;
  let totalSpendPesewas = 0;

  for (const item of listings) {
    if (item.status === 'removed') continue;
    const status = resolveBoostCampaignStatus(item, nowMs);
    if (status === 'none') continue;

    totalCampaigns += 1;
    if (status === 'active') activeCount += 1;
    else if (status === 'paused') pausedCount += 1;
    else if (status === 'expired') expiredCount += 1;

    totalImpressions += Math.max(0, Math.round(item.boostImpressions ?? 0));
    totalClicks += Math.max(0, Math.round(item.boostClicks ?? 0));
    totalSpendPesewas += Math.max(0, Math.round(item.boostAmountPesewas ?? 0));
  }

  return {
    totalCampaigns,
    activeCount,
    pausedCount,
    expiredCount,
    totalImpressions,
    totalClicks,
    ctrPercent: computeBoostCtrPercent(totalImpressions, totalClicks),
    totalSpendPesewas,
  };
}
