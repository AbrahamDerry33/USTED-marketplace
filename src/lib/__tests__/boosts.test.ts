import { describe, expect, it } from 'vitest';
import {
  applyBoostActivation,
  applySpotlightClick,
  applySpotlightImpression,
  BOOST_TIERS,
  BOOST_TIER_MAP,
  calculateBoostExpiration,
  computeBoostCtrPercent,
  formatBoostRemainingTime,
  getPickupLocationNote,
  isActiveBoostedListing,
  resolveBoostCampaignStatus,
  selectSpotlightListings,
  summarizeAdCampaigns,
  validateBoostPaymentInput,
} from '../boosts';
import { parseDashboardTab } from '../dashboardSummary';
import { formatGhs } from '../money';
import type { Listing } from '../../types/marketplace';

function makeListing(overrides: Partial<Listing> = {}): Listing {
  const now = new Date('2026-11-25T10:00:00.000Z');
  return {
    id: 'lst-boost-1',
    sellerId: 'seller-1',
    sellerName: 'Kofi Boateng',
    title: 'Casio fx-991EX Scientific Calculator',
    description: 'Clean calculator in original box, solar + battery working.',
    pricePesewas: 14500,
    category: 'electronics',
    condition: 'like_new',
    images: ['https://firebasestorage.googleapis.com/v0/b/demo/o/calc.jpg'],
    status: 'active',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Campus Spotlight & Seller Boost Domain Logic', () => {
  describe('GHS boost tiers & activation', () => {
    it('defines 3 GHS boost tiers priced cleanly in pesewas', () => {
      expect(BOOST_TIERS).toHaveLength(3);
      expect(formatGhs(BOOST_TIER_MAP['24h_spotlight'].amountPesewas)).toBe('GHS 5.00');
      expect(formatGhs(BOOST_TIER_MAP['3d_campus'].amountPesewas)).toBe('GHS 12.00');
      expect(formatGhs(BOOST_TIER_MAP['7d_feature'].amountPesewas)).toBe('GHS 25.00');
    });

    it('validates Ghana Mobile Money payment details before boost activation', () => {
      const invalid = validateBoostPaymentInput({
        tierId: 'invalid_tier',
        momoNetwork: 'vodafone_legacy',
        momoPhone: '1234',
        transactionId: 'ab',
      });
      expect(invalid.valid).toBe(false);
      expect(invalid.errors.tierId).toBeTruthy();
      expect(invalid.errors.momoNetwork).toBeTruthy();
      expect(invalid.errors.momoPhone).toBeTruthy();
      expect(invalid.errors.transactionId).toBeTruthy();

      const valid = validateBoostPaymentInput({
        tierId: '3d_campus',
        momoNetwork: 'mtn',
        momoPhone: '024 555 0199',
        transactionId: '  MP261130.1422.A918 <b>ok</b> ',
      });
      expect(valid.valid).toBe(true);
      expect(valid.payload).toEqual({
        tierId: '3d_campus',
        momoNetwork: 'mtn',
        momoPhone: '0245550199',
        transactionId: 'MP261130.1422.A918 ok',
      });
    });

    it('activates boost with exact boostExpiresAt duration and preserves existing metrics on renewal', () => {
      const startMs = Date.UTC(2026, 10, 26, 12, 0, 0);
      const expected3d = calculateBoostExpiration(startMs, '3d_campus');
      expect(expected3d.getTime() - startMs).toBe(72 * 60 * 60 * 1000);

      const initial = makeListing({
        boostImpressions: 42,
        boostClicks: 7,
      });

      const activated = applyBoostActivation(
        initial,
        {
          tierId: '3d_campus',
          momoNetwork: 'telecel',
          momoPhone: '0201112233',
          transactionId: 'TC-998811',
        },
        startMs
      );

      expect(activated.boostTier).toBe('3d_campus');
      expect(activated.boostStatus).toBe('active');
      expect(activated.boostStartedAt?.getTime()).toBe(startMs);
      expect(activated.boostExpiresAt?.getTime()).toBe(startMs + 72 * 3600 * 1000);
      expect(activated.boostAmountPesewas).toBe(1200);
      expect(activated.boostPaymentNetwork).toBe('telecel');
      expect(activated.boostPaymentPhone).toBe('0201112233');
      expect(activated.boostPaymentReference).toBe('TC-998811');
      expect(activated.boostImpressions).toBe(42);
      expect(activated.boostClicks).toBe(7);

      expect(resolveBoostCampaignStatus(activated, startMs + 1000)).toBe('active');
      expect(isActiveBoostedListing(activated, startMs + 1000)).toBe(true);
    });

    it('rejects boosting non-active listings', () => {
      const soldListing = makeListing({ status: 'sold' });
      expect(() =>
        applyBoostActivation(soldListing, {
          tierId: '24h_spotlight',
          momoNetwork: 'mtn',
          momoPhone: '0241234567',
          transactionId: 'TX-12345',
        })
      ).toThrow('Only active listings can be boosted.');
    });
  });

  describe('campaign lifecycle, expiration & remaining time', () => {
    it('resolves active, paused, expired, and none statuses accurately', () => {
      const nowMs = Date.UTC(2026, 10, 27, 12, 0, 0);

      const unboosted = makeListing();
      expect(resolveBoostCampaignStatus(unboosted, nowMs)).toBe('none');

      const active = makeListing({
        boostTier: '24h_spotlight',
        boostStatus: 'active',
        boostExpiresAt: new Date(nowMs + 5 * 3600 * 1000 + 18 * 60 * 1000),
      });
      expect(resolveBoostCampaignStatus(active, nowMs)).toBe('active');
      expect(formatBoostRemainingTime(active.boostExpiresAt, nowMs)).toBe('5h 18m left');

      const paused = makeListing({
        boostTier: '24h_spotlight',
        boostStatus: 'paused',
        boostExpiresAt: new Date(nowMs + 30 * 3600 * 1000),
      });
      expect(resolveBoostCampaignStatus(paused, nowMs)).toBe('paused');
      expect(formatBoostRemainingTime(paused.boostExpiresAt, nowMs)).toBe('1d 6h left');

      const expired = makeListing({
        boostTier: '24h_spotlight',
        boostStatus: 'active',
        boostExpiresAt: new Date(nowMs - 60 * 1000),
      });
      expect(resolveBoostCampaignStatus(expired, nowMs)).toBe('expired');
      expect(isActiveBoostedListing(expired, nowMs)).toBe(false);
      expect(formatBoostRemainingTime(expired.boostExpiresAt, nowMs)).toBe('Expired');
    });
  });

  describe('impression & click counters and campaign summaries', () => {
    it('increments impressions and clicks only when campaign is active and unexpired', () => {
      const nowMs = Date.UTC(2026, 10, 27, 12, 0, 0);
      const active = makeListing({
        boostTier: '7d_feature',
        boostStatus: 'active',
        boostExpiresAt: new Date(nowMs + 86_400_000),
        boostImpressions: 10,
        boostClicks: 2,
      });

      const withImpression = applySpotlightImpression(active, nowMs);
      expect(withImpression.boostImpressions).toBe(11);
      expect(withImpression.boostClicks).toBe(2);

      const withClick = applySpotlightClick(withImpression, nowMs);
      expect(withClick.boostImpressions).toBe(11);
      expect(withClick.boostClicks).toBe(3);

      const paused = { ...active, boostStatus: 'paused' as const };
      expect(applySpotlightImpression(paused, nowMs).boostImpressions).toBe(10);
      expect(applySpotlightClick(paused, nowMs).boostClicks).toBe(2);

      const expired = { ...active, boostExpiresAt: new Date(nowMs - 1000) };
      expect(applySpotlightImpression(expired, nowMs).boostImpressions).toBe(10);
      expect(applySpotlightClick(expired, nowMs).boostClicks).toBe(2);
    });

    it('computes CTR and ad dashboard summary totals accurately', () => {
      const nowMs = Date.UTC(2026, 10, 27, 12, 0, 0);
      expect(computeBoostCtrPercent(0, 0)).toBe(0);
      expect(computeBoostCtrPercent(200, 15)).toBe(7.5);

      const listings: Listing[] = [
        makeListing({
          id: 'c1',
          boostTier: '7d_feature',
          boostStatus: 'active',
          boostExpiresAt: new Date(nowMs + 86_400_000),
          boostImpressions: 100,
          boostClicks: 12,
          boostAmountPesewas: 2500,
        }),
        makeListing({
          id: 'c2',
          boostTier: '3d_campus',
          boostStatus: 'paused',
          boostExpiresAt: new Date(nowMs + 86_400_000),
          boostImpressions: 60,
          boostClicks: 4,
          boostAmountPesewas: 1200,
        }),
        makeListing({
          id: 'c3',
          boostTier: '24h_spotlight',
          boostStatus: 'active',
          boostExpiresAt: new Date(nowMs - 86_400_000),
          boostImpressions: 40,
          boostClicks: 4,
          boostAmountPesewas: 500,
        }),
        makeListing({ id: 'c4-unboosted' }),
      ];

      const summary = summarizeAdCampaigns(listings, nowMs);
      expect(summary).toEqual({
        totalCampaigns: 3,
        activeCount: 1,
        pausedCount: 1,
        expiredCount: 1,
        totalImpressions: 200,
        totalClicks: 20,
        ctrPercent: 10,
        totalSpendPesewas: 4200,
      });
    });
  });

  describe('spotlight selection, tier priority & graceful fallback', () => {
    it('orders active boosted listings by tier weight then recency, ignoring paused/expired/sold', () => {
      const nowMs = Date.UTC(2026, 10, 27, 12, 0, 0);
      const listings: Listing[] = [
        makeListing({
          id: 'b-24h',
          boostTier: '24h_spotlight',
          boostStatus: 'active',
          boostStartedAt: new Date(nowMs - 1000),
          boostExpiresAt: new Date(nowMs + 3600_000),
        }),
        makeListing({
          id: 'b-paused',
          boostTier: '7d_feature',
          boostStatus: 'paused',
          boostExpiresAt: new Date(nowMs + 3600_000),
        }),
        makeListing({
          id: 'b-expired',
          boostTier: '7d_feature',
          boostStatus: 'active',
          boostExpiresAt: new Date(nowMs - 1000),
        }),
        makeListing({
          id: 'b-7d',
          boostTier: '7d_feature',
          boostStatus: 'active',
          boostStartedAt: new Date(nowMs - 5000),
          boostExpiresAt: new Date(nowMs + 3600_000),
        }),
        makeListing({
          id: 'b-sold',
          status: 'sold',
          boostTier: '7d_feature',
          boostStatus: 'active',
          boostExpiresAt: new Date(nowMs + 3600_000),
        }),
      ];

      const selection = selectSpotlightListings(listings, nowMs);
      expect(selection.mode).toBe('boosted');
      expect(selection.items.map((l) => l.id)).toEqual(['b-7d', 'b-24h']);
    });

    it('falls back to recent active listings when no active boosted items exist', () => {
      const nowMs = Date.UTC(2026, 10, 27, 12, 0, 0);
      const listings: Listing[] = [
        makeListing({
          id: 'older-active',
          createdAt: new Date(nowMs - 500_000),
          pickupNote: 'Balme Library Steps',
        }),
        makeListing({
          id: 'expired-boost',
          createdAt: new Date(nowMs - 100_000),
          boostTier: '24h_spotlight',
          boostStatus: 'active',
          boostExpiresAt: new Date(nowMs - 1000),
        }),
        makeListing({
          id: 'sold-item',
          status: 'sold',
          createdAt: new Date(nowMs - 1000),
        }),
      ];

      const selection = selectSpotlightListings(listings, nowMs);
      expect(selection.mode).toBe('fallback');
      expect(selection.items.map((l) => l.id)).toEqual(['expired-boost', 'older-active']);
      expect(getPickupLocationNote(listings[0])).toBe('Balme Library Steps');
      expect(getPickupLocationNote(listings[1])).toBe('Campus Meetup · Electronics');
    });

    it('deduplicates active and boosted listings by id so each item appears only once', () => {
      const nowMs = Date.UTC(2026, 10, 27, 12, 0, 0);
      const itemA = makeListing({
        id: 'dup-1',
        title: 'Polo Shirt',
        boostTier: '3d_campus',
        boostStatus: 'active',
        boostExpiresAt: new Date(nowMs + 3600_000),
      });
      const itemB = makeListing({
        id: 'unique-2',
        title: 'Casio Calculator',
      });

      const selection = selectSpotlightListings([itemA, { ...itemA }, itemB, { ...itemB }], nowMs);
      expect(selection.mode).toBe('boosted');
      expect(selection.items.map((l) => l.id)).toEqual(['dup-1']);

      const fallbackSelection = selectSpotlightListings([itemB, { ...itemB }], nowMs);
      expect(fallbackSelection.mode).toBe('fallback');
      expect(fallbackSelection.items.map((l) => l.id)).toEqual(['unique-2']);
    });

    it('parses advertising tab variants safely', () => {
      expect(parseDashboardTab('advertising')).toBe('advertising');
      expect(parseDashboardTab('boost')).toBe('advertising');
      expect(parseDashboardTab('ADS')).toBe('advertising');
    });
  });
});
