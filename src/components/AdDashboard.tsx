import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Clock,
  ExternalLink,
  ImageOff,
  Megaphone,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  BOOST_TIERS,
  BOOST_TIER_MAP,
  CAMPUS_MARKET_AD_MERCHANT,
  computeBoostCtrPercent,
  formatBoostRemainingTime,
  resolveBoostCampaignStatus,
  summarizeAdCampaigns,
} from '../lib/boosts';
import { MOMO_NETWORK_LABEL_MAP, MOMO_NETWORK_OPTIONS } from '../lib/localPayments';
import { formatDisplayTitle } from '../lib/listingValidation';
import { formatGhs } from '../lib/money';
import {
  activateListingBoost,
  setListingBoostStatus,
} from '../services/listingsService';
import type {
  BoostCampaignStatus,
  BoostTierId,
  Listing,
  MoMoNetwork,
} from '../types/marketplace';

interface AdDashboardProps {
  listings: Listing[];
  listingsLoading?: boolean;
  listingsError?: string;
  preselectedListingId?: string | null;
}

const CAMPAIGN_STATUS_META: Record<
  Exclude<BoostCampaignStatus, 'none'>,
  { label: string; className: string }
> = {
  active: {
    label: 'Active',
    className: 'bg-forest-tint text-forest border-forest-border',
  },
  paused: {
    label: 'Paused',
    className: 'bg-warning-bg text-warning-ink border-amber-300',
  },
  expired: {
    label: 'Expired',
    className: 'bg-alabaster-subtle text-ink-muted border-line-strong',
  },
};

const FOCUS_RING_CLASS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest';

export function AdDashboard({
  listings,
  listingsLoading = false,
  listingsError = '',
  preselectedListingId = null,
}: AdDashboardProps) {
  const { profile } = useAuth();
  const composerRef = useRef<HTMLElement>(null);

  const activeListings = useMemo(
    () => listings.filter((item) => item.status === 'active'),
    [listings]
  );

  const [selectedListingId, setSelectedListingId] = useState<string>('');
  const [selectedTierId, setSelectedTierId] = useState<BoostTierId>('3d_campus');
  const [momoNetwork, setMomoNetwork] = useState<MoMoNetwork>(profile?.momoNetwork ?? 'mtn');
  const [momoPhone, setMomoPhone] = useState<string>(profile?.momoNumber ?? '');
  const [transactionId, setTransactionId] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [formNotice, setFormNotice] = useState('');

  useEffect(() => {
    if (profile?.momoNetwork) {
      setMomoNetwork((prev) => prev || profile.momoNetwork!);
    }
    if (profile?.momoNumber) {
      setMomoPhone((prev) => (prev.trim() === '' ? profile.momoNumber! : prev));
    }
  }, [profile?.momoNetwork, profile?.momoNumber]);

  useEffect(() => {
    if (activeListings.length === 0) {
      setSelectedListingId('');
      return;
    }
    if (
      preselectedListingId &&
      activeListings.some((item) => item.id === preselectedListingId)
    ) {
      setSelectedListingId(preselectedListingId);
      return;
    }
    setSelectedListingId((current) => {
      if (current && activeListings.some((item) => item.id === current)) {
        return current;
      }
      return activeListings[0].id;
    });
  }, [activeListings, preselectedListingId]);

  const nowMs = Date.now();
  const summary = useMemo(() => summarizeAdCampaigns(listings, nowMs), [listings, nowMs]);

  const campaignListings = useMemo(() => {
    const statusOrder: Record<Exclude<BoostCampaignStatus, 'none'>, number> = {
      active: 0,
      paused: 1,
      expired: 2,
    };

    return listings
      .filter((item) => item.status !== 'removed' && resolveBoostCampaignStatus(item, nowMs) !== 'none')
      .sort((a, b) => {
        const statusA = resolveBoostCampaignStatus(a, nowMs) as Exclude<BoostCampaignStatus, 'none'>;
        const statusB = resolveBoostCampaignStatus(b, nowMs) as Exclude<BoostCampaignStatus, 'none'>;
        if (statusOrder[statusA] !== statusOrder[statusB]) {
          return statusOrder[statusA] - statusOrder[statusB];
        }
        const startedA = a.boostStartedAt ? a.boostStartedAt.getTime() : 0;
        const startedB = b.boostStartedAt ? b.boostStartedAt.getTime() : 0;
        return startedB - startedA;
      });
  }, [listings, nowMs]);

  const selectedTier = BOOST_TIER_MAP[selectedTierId];
  const selectedListing = activeListings.find((item) => item.id === selectedListingId) ?? null;
  const merchantInfo = CAMPUS_MARKET_AD_MERCHANT[momoNetwork];

  const handleActivateBoost = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedListing) {
      setFormError('Select an active listing to promote first.');
      return;
    }

    setSubmitting(true);
    setFormError('');
    setFormNotice('');

    try {
      await activateListingBoost({
        listingId: selectedListing.id,
        tierId: selectedTierId,
        momoNetwork,
        momoPhone,
        transactionId,
      });

      setTransactionId('');
      setFormNotice(
        `${selectedTier.name} activated for "${formatDisplayTitle(selectedListing.title)}". Your listing is now live in the Campus Spotlight.`
      );
    } catch (err) {
      setFormError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Unable to activate boost right now. Check your Mobile Money details and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleCampaignStatus = async (listing: Listing, nextStatus: 'active' | 'paused') => {
    setTogglingId(listing.id);
    setFormError('');
    setFormNotice('');
    try {
      await setListingBoostStatus(listing.id, nextStatus);
      const displayTitle = formatDisplayTitle(listing.title);
      setFormNotice(
        nextStatus === 'paused'
          ? `Spotlight campaign paused for "${displayTitle}".`
          : `Spotlight campaign resumed for "${displayTitle}".`
      );
    } catch (err) {
      setFormError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Could not update campaign status right now.'
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleRenewClick = (listing: Listing) => {
    if (listing.status !== 'active') return;
    setSelectedListingId(listing.id);
    if (listing.boostTier) {
      setSelectedTierId(listing.boostTier);
    }
    setFormError('');
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-6">
      {/* 4 Campaign KPI Summary Cards */}
      <section aria-label="Advertising performance metrics">
        {listingsLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="bg-surface border border-line rounded-xl p-4 sm:p-5 space-y-2 animate-pulse"
              >
                <div className="h-3.5 w-24 bg-alabaster-muted rounded" />
                <div className="h-7 w-20 bg-alabaster-muted rounded" />
                <div className="h-3 w-32 bg-alabaster-muted rounded" />
              </div>
            ))}
          </div>
        ) : (
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-surface border border-line rounded-xl p-4 sm:p-5 space-y-1">
              <dt className="text-xs font-semibold text-ink-muted">Active Spotlights</dt>
              <dd className="font-mono text-2xl font-bold text-forest tabular-nums">
                {summary.activeCount}
              </dd>
              <p className="text-xs text-ink-subtle tabular-nums">
                {summary.pausedCount} paused · {summary.expiredCount} expired
              </p>
            </div>

            <div className="bg-surface border border-line rounded-xl p-4 sm:p-5 space-y-1">
              <dt className="text-xs font-semibold text-ink-muted">Spotlight Impressions</dt>
              <dd className="font-mono text-2xl font-bold text-ink tabular-nums">
                {summary.totalImpressions.toLocaleString()}
              </dd>
              <p className="text-xs text-ink-subtle tabular-nums">
                Across {summary.totalCampaigns}{' '}
                {summary.totalCampaigns === 1 ? 'promoted item' : 'promoted items'}
              </p>
            </div>

            <div className="bg-surface border border-line rounded-xl p-4 sm:p-5 space-y-1">
              <dt className="text-xs font-semibold text-ink-muted">Billboard Clicks</dt>
              <dd className="font-mono text-2xl font-bold text-ink tabular-nums">
                {summary.totalClicks.toLocaleString()}
              </dd>
              <p className="text-xs text-ink-subtle tabular-nums">
                <span className="font-mono font-semibold text-forest">{summary.ctrPercent}%</span>{' '}
                click-through rate
              </p>
            </div>

            <div className="bg-surface border border-line rounded-xl p-4 sm:p-5 space-y-1">
              <dt className="text-xs font-semibold text-ink-muted">Total Ad Spend</dt>
              <dd className="font-mono text-2xl font-bold text-ink tabular-nums">
                {formatGhs(summary.totalSpendPesewas)}
              </dd>
              <p className="text-xs text-ink-subtle">Paid via Ghana Mobile Money</p>
            </div>
          </dl>
        )}
      </section>

      {listingsError && (
        <p
          className="text-sm text-danger-ink bg-danger-bg border border-red-200 rounded-lg px-4 py-3"
          role="alert"
        >
          {listingsError}
        </p>
      )}
      {formError && (
        <p
          className="text-sm text-danger-ink bg-danger-bg border border-red-200 rounded-lg px-4 py-3"
          role="alert"
        >
          {formError}
        </p>
      )}
      {formNotice && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm text-forest bg-forest-tint border border-forest-border rounded-lg px-4 py-3"
        >
          <span>{formNotice}</span>
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            View Browse Spotlight
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* Boost Composer */}
      <section
        ref={composerRef}
        aria-labelledby="boost-composer-heading"
        className="bg-surface border border-line rounded-xl p-4 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-line pb-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-forest">
              <Megaphone className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Campus Spotlight Promotions</span>
            </div>
            <h2
              id="boost-composer-heading"
              className="text-lg font-semibold tracking-tight text-ink"
            >
              Promote an Active Listing
            </h2>
            <p className="text-xs sm:text-sm text-ink-muted">
              Feature your listing in the moving Browse Spotlight billboard with transparent GHS
              boost packages and Mobile Money checkout.
            </p>
          </div>

          <Link
            to="/"
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-alabaster hover:bg-alabaster-subtle border border-line rounded-lg transition-colors whitespace-nowrap shrink-0 ${FOCUS_RING_CLASS}`}
          >
            <span>Preview Billboard</span>
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        {listingsLoading ? (
          <div className="h-44 bg-alabaster rounded-xl animate-pulse" />
        ) : activeListings.length === 0 ? (
          <div className="bg-alabaster border border-line rounded-xl p-6 text-center space-y-3">
            <Sparkles className="w-6 h-6 text-forest mx-auto" aria-hidden="true" />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-ink">No active listings to boost yet</h3>
              <p className="text-xs sm:text-sm text-ink-muted max-w-md mx-auto">
                Publish an active listing first (or reactivate an existing item) to promote it in
                the Campus Spotlight billboard.
              </p>
            </div>
            <Link
              to="/sell"
              className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 text-xs sm:text-sm font-medium text-white bg-forest hover:bg-forest-hover rounded-lg transition-colors ${FOCUS_RING_CLASS}`}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Post a Listing
            </Link>
          </div>
        ) : (
          <form onSubmit={handleActivateBoost} className="space-y-5" noValidate>
            {/* 1. Listing Selector */}
            <div className="space-y-1.5">
              <label htmlFor="boost-listing-select" className="block text-sm font-medium text-ink">
                1. Choose Active Listing
              </label>
              <select
                id="boost-listing-select"
                value={selectedListingId}
                onChange={(e) => setSelectedListingId(e.target.value)}
                className={`w-full min-h-[44px] px-3 py-2.5 text-sm text-ink bg-surface border border-line-strong rounded-lg focus:border-forest ${FOCUS_RING_CLASS}`}
              >
                {activeListings.map((item) => {
                  const status = resolveBoostCampaignStatus(item, nowMs);
                  const statusHint =
                    status === 'active'
                      ? ' · Already Boosted'
                      : status === 'paused'
                        ? ' · Paused Boost'
                        : '';
                  return (
                    <option key={item.id} value={item.id}>
                      {formatDisplayTitle(item.title)} ({formatGhs(item.pricePesewas)}){statusHint}
                    </option>
                  );
                })}
              </select>
            </div>

            {/* 2. Boost Tier Selector */}
            <div className="space-y-2">
              <span className="block text-sm font-medium text-ink">2. Select GHS Boost Tier</span>
              <div
                role="radiogroup"
                aria-label="Boost tier packages"
                className="grid grid-cols-1 md:grid-cols-3 gap-3"
              >
                {BOOST_TIERS.map((tier) => {
                  const isSelected = selectedTierId === tier.id;
                  return (
                    <label
                      key={tier.id}
                      className={`flex flex-col justify-between gap-2.5 p-4 rounded-xl border cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-forest-tint/70 border-forest ring-1 ring-forest/25'
                          : 'bg-alabaster/70 border-line hover:border-line-strong'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <input
                              type="radio"
                              name="boost-tier"
                              value={tier.id}
                              checked={isSelected}
                              onChange={() => setSelectedTierId(tier.id)}
                              className="accent-forest"
                            />
                            <span className="text-sm font-semibold text-ink">{tier.name}</span>
                          </div>
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded border border-forest-border bg-surface text-forest whitespace-nowrap">
                            {tier.badgeText}
                          </span>
                        </div>
                        <p className="text-xs text-ink-muted leading-relaxed pl-5">
                          {tier.description}
                        </p>
                      </div>

                      <div className="flex items-baseline justify-between gap-2 pt-2 border-t border-line/70 pl-5">
                        <span className="font-mono text-base font-bold text-forest tabular-nums">
                          {formatGhs(tier.amountPesewas)}
                        </span>
                        <span className="text-xs text-ink-subtle tabular-nums">
                          {tier.durationHours}h duration
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* 3. Mobile Money Checkout Panel */}
            <div className="bg-alabaster border border-line rounded-xl p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-forest shrink-0" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-ink">
                    3. Mobile Money Payment ({formatGhs(selectedTier.amountPesewas)})
                  </h3>
                </div>
                <span className="text-xs text-ink-muted">
                  Send to {merchantInfo.label}:{' '}
                  <strong className="font-mono text-ink tabular-nums">
                    {merchantInfo.number}
                  </strong>{' '}
                  ({merchantInfo.dialCode})
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="boost-momo-network"
                    className="block text-xs font-semibold text-ink mb-1"
                  >
                    MoMo Network
                  </label>
                  <select
                    id="boost-momo-network"
                    value={momoNetwork}
                    onChange={(e) => setMomoNetwork(e.target.value as MoMoNetwork)}
                    className={`w-full min-h-[42px] px-3 py-2 text-sm text-ink bg-surface border border-line-strong rounded-lg focus:border-forest ${FOCUS_RING_CLASS}`}
                  >
                    {MOMO_NETWORK_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="boost-momo-phone"
                    className="block text-xs font-semibold text-ink mb-1"
                  >
                    Your MoMo Phone Number
                  </label>
                  <input
                    id="boost-momo-phone"
                    type="tel"
                    required
                    value={momoPhone}
                    onChange={(e) => setMomoPhone(e.target.value)}
                    placeholder="0241234567"
                    className={`w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums text-ink bg-surface border border-line-strong rounded-lg focus:border-forest ${FOCUS_RING_CLASS}`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="boost-momo-tx"
                    className="block text-xs font-semibold text-ink mb-1"
                  >
                    MoMo Transaction ID
                  </label>
                  <input
                    id="boost-momo-tx"
                    type="text"
                    required
                    maxLength={80}
                    value={transactionId}
                    onChange={(e) => setTransactionId(e.target.value)}
                    placeholder="e.g. MP261130.1422.A918"
                    className={`w-full min-h-[42px] px-3 py-2 text-sm font-mono text-ink bg-surface border border-line-strong rounded-lg focus:border-forest ${FOCUS_RING_CLASS}`}
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <p className="text-xs text-ink-muted">
                  Account Name:{' '}
                  <strong className="text-ink">{merchantInfo.accountName}</strong> · Sets{' '}
                  <span className="font-mono">boostExpiresAt</span> for {selectedTier.durationHours}
                  h immediately.
                </p>

                <button
                  type="submit"
                  disabled={submitting}
                  className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-forest hover:bg-forest-hover disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 ${FOCUS_RING_CLASS}`}
                >
                  <Megaphone className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {submitting
                    ? 'Activating Spotlight...'
                    : `Activate ${selectedTier.shortLabel} (${formatGhs(selectedTier.amountPesewas)})`}
                </button>
              </div>
            </div>
          </form>
        )}
      </section>

      {/* Campaign Performance & Controls List */}
      <section
        aria-labelledby="seller-campaigns-heading"
        className="bg-surface border border-line rounded-xl p-4 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2
              id="seller-campaigns-heading"
              className="text-base sm:text-lg font-semibold tracking-tight text-ink"
            >
              Spotlight Campaigns &amp; Metrics
            </h2>
            <p className="text-xs text-ink-muted tabular-nums">
              {campaignListings.length}{' '}
              {campaignListings.length === 1 ? 'campaign' : 'campaigns'} · Real-time impressions
              and billboard clicks
            </p>
          </div>
        </div>

        {listingsLoading ? (
          <div className="space-y-3">
            {[1, 2].map((n) => (
              <div key={n} className="h-24 bg-alabaster rounded-xl animate-pulse" />
            ))}
          </div>
        ) : campaignListings.length === 0 ? (
          <div className="bg-alabaster border border-line rounded-xl p-5 text-center space-y-1.5">
            <p className="text-sm font-medium text-ink">No spotlight campaigns launched yet</p>
            <p className="text-xs text-ink-muted">
              Promote an active listing above to track impressions, clicks, and remaining boost
              time here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-line border-t border-line">
            {campaignListings.map((item) => {
              const status = resolveBoostCampaignStatus(item, nowMs) as Exclude<
                BoostCampaignStatus,
                'none'
              >;
              const statusMeta = CAMPAIGN_STATUS_META[status];
              const tierMeta = item.boostTier ? BOOST_TIER_MAP[item.boostTier] : null;
              const impressions = Math.max(0, Math.round(item.boostImpressions ?? 0));
              const clicks = Math.max(0, Math.round(item.boostClicks ?? 0));
              const ctr = computeBoostCtrPercent(impressions, clicks);
              const remainingLabel = formatBoostRemainingTime(item.boostExpiresAt, nowMs, status);
              const canPauseOrResume =
                item.status === 'active' && (status === 'active' || status === 'paused');

              const displayTitle = formatDisplayTitle(item.title);
              return (
                <article
                  key={item.id}
                  data-boost-status={status}
                  className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <Link
                      to={`/listings/${item.id}`}
                      className="w-16 h-16 rounded-lg overflow-hidden bg-alabaster-subtle border border-line shrink-0 flex items-center justify-center"
                    >
                      {item.images[0] ? (
                        <img
                          src={item.images[0]}
                          alt={displayTitle}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageOff className="w-5 h-5 text-ink-subtle" aria-hidden="true" />
                      )}
                    </Link>

                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded border whitespace-nowrap ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                        {tierMeta && (
                          <span className="font-medium text-ink-muted">{tierMeta.name}</span>
                        )}
                        <span aria-hidden="true" className="text-line-strong">
                          ·
                        </span>
                        <span className="inline-flex items-center gap-1 text-ink-muted tabular-nums">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {remainingLabel}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                        <Link
                          to={`/listings/${item.id}`}
                          className={`text-sm sm:text-base font-semibold text-ink hover:text-forest truncate rounded ${FOCUS_RING_CLASS}`}
                        >
                          {displayTitle}
                        </Link>
                        <span className="font-mono text-xs font-semibold text-forest tabular-nums">
                          {formatGhs(item.pricePesewas)}
                        </span>
                      </div>

                      <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted tabular-nums">
                        <div>
                          <dt className="inline">Impressions: </dt>
                          <dd className="inline font-mono font-semibold text-ink">
                            {impressions.toLocaleString()}
                          </dd>
                        </div>
                        <div>
                          <dt className="inline">Clicks: </dt>
                          <dd className="inline font-mono font-semibold text-ink">
                            {clicks.toLocaleString()}
                          </dd>
                        </div>
                        <div>
                          <dt className="inline">CTR: </dt>
                          <dd className="inline font-mono font-semibold text-forest">{ctr}%</dd>
                        </div>
                        {item.boostPaymentNetwork && (
                          <div>
                            <dt className="inline">Paid via: </dt>
                            <dd className="inline font-medium text-ink">
                              {MOMO_NETWORK_LABEL_MAP[item.boostPaymentNetwork]}
                            </dd>
                          </div>
                        )}
                      </dl>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canPauseOrResume && (
                      <button
                        type="button"
                        disabled={togglingId === item.id}
                        onClick={() =>
                          void handleToggleCampaignStatus(
                            item,
                            status === 'active' ? 'paused' : 'active'
                          )
                        }
                        className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap disabled:opacity-50 ${FOCUS_RING_CLASS} ${
                          status === 'active'
                            ? 'text-ink bg-alabaster hover:bg-alabaster-subtle border-line-strong'
                            : 'text-white bg-forest hover:bg-forest-hover border-forest'
                        }`}
                      >
                        {status === 'active' ? (
                          <>
                            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                            {togglingId === item.id ? 'Updating...' : 'Pause'}
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                            {togglingId === item.id ? 'Updating...' : 'Resume'}
                          </>
                        )}
                      </button>
                    )}

                    {item.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => handleRenewClick(item)}
                        className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium text-forest bg-forest-tint hover:bg-forest-border/40 border border-forest-border rounded-lg transition-colors whitespace-nowrap ${FOCUS_RING_CLASS}`}
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        Renew / Boost Again
                      </button>
                    )}

                    <Link
                      to={`/listings/${item.id}`}
                      className={`inline-flex items-center justify-center gap-1 min-h-[38px] px-3 py-1.5 text-xs font-medium text-ink bg-surface hover:bg-alabaster border border-line-strong rounded-lg transition-colors whitespace-nowrap ${FOCUS_RING_CLASS}`}
                    >
                      <span>View</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
