import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Smartphone } from 'lucide-react';
import {
  CAMPUS_LIBRARY_MEETUP_PRESETS,
  CLOTHING_SIZE_PRESETS,
  LISTING_CATEGORIES,
  LISTING_CONDITIONS,
  MAX_CLOTHING_COLOR_LENGTH,
  MAX_CLOTHING_SIZE_LENGTH,
} from '../config/marketplace';
import { useAuth } from '../context/AuthContext';
import {
  formatDisplayTitle,
  formatListingTitle,
  validateImageFiles,
  validateListingForm,
  validateListingImageUrls,
} from '../lib/listingValidation';
import {
  formatGhanaPhoneDisplay,
  hasSellerMoMoConfigured,
  MOMO_NETWORK_LABEL_MAP,
  MOMO_NETWORK_OPTIONS,
  validateMoMoProfileInput,
} from '../lib/localPayments';
import { pesewasToGhsString } from '../lib/money';
import {
  createListing,
  getListingById,
  updateListing,
  type ListingPhotoSlot,
} from '../services/listingsService';
import { updateUserMoMoProfile } from '../services/usersService';
import { ImageUploader } from '../components/ImageUploader';
import type {
  ListingCategory,
  ListingCondition,
  ListingStatus,
  MoMoNetwork,
} from '../types/marketplace';

export function ListingFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEditMode = Boolean(id);
  const navigate = useNavigate();
  const { user, profile, refreshProfile } = useAuth();

  const [loadingExisting, setLoadingExisting] = useState(isEditMode);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priceGhs, setPriceGhs] = useState('');
  const [category, setCategory] = useState<ListingCategory>('textbooks');
  const [condition, setCondition] = useState<ListingCondition>('good');
  const [pickupNote, setPickupNote] = useState('');
  const [size, setSize] = useState('');
  const [color, setColor] = useState('');
  const [status, setStatus] = useState<ListingStatus>('active');
  const [photoSlots, setPhotoSlots] = useState<ListingPhotoSlot[]>([]);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [imageError, setImageError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);

  const [showMoMoQuickSetup, setShowMoMoQuickSetup] = useState(false);
  const [momoNetwork, setMomoNetwork] = useState<MoMoNetwork>(profile?.momoNetwork ?? 'mtn');
  const [momoNumber, setMomoNumber] = useState(profile?.momoNumber ?? '');
  const [momoAccountName, setMomoAccountName] = useState(
    profile?.momoAccountName ?? profile?.displayName ?? user?.displayName ?? ''
  );
  const [savingMoMo, setSavingMoMo] = useState(false);
  const [momoError, setMomoError] = useState('');
  const [momoSavedNotice, setMomoSavedNotice] = useState('');

  useEffect(() => {
    if (!profile) return;
    if (profile.momoNetwork) setMomoNetwork(profile.momoNetwork);
    if (profile.momoNumber) setMomoNumber(profile.momoNumber);
    if (profile.momoAccountName) {
      setMomoAccountName(profile.momoAccountName);
    } else if (!momoAccountName && (profile.displayName || user?.displayName)) {
      setMomoAccountName(profile.displayName || user?.displayName || '');
    }
  }, [profile?.momoNetwork, profile?.momoNumber, profile?.momoAccountName, profile?.displayName]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoadingExisting(true);

    getListingById(id)
      .then((item) => {
        if (cancelled) return;
        if (!item) {
          setSubmitError('Listing not found.');
          return;
        }
        if (user && item.sellerId !== user.uid) {
          setSubmitError('You can only edit your own listings.');
          return;
        }
        if (item.status === 'removed') {
          setSubmitError('Removed listings cannot be edited.');
          return;
        }
        setTitle(formatDisplayTitle(item.title));
        setDescription(item.description);
        setPriceGhs(pesewasToGhsString(item.pricePesewas));
        setCategory(item.category);
        setCondition(item.condition);
        setPickupNote(item.pickupNote ?? '');
        setSize(item.size ?? '');
        setColor(item.color ?? '');
        setStatus(item.status);
        setPhotoSlots(
          item.images.map((url, idx) => ({
            id: `existing-${idx}-${Date.now()}`,
            kind: 'existing' as const,
            url,
          }))
        );
      })
      .catch(() => {
        if (!cancelled) setSubmitError('Failed to load listing for editing.');
      })
      .finally(() => {
        if (!cancelled) setLoadingExisting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, user]);

  const makeSlotId = (prefix: string) =>
    `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const existingImages = photoSlots
    .filter((slot): slot is Extract<ListingPhotoSlot, { kind: 'existing' }> => slot.kind === 'existing')
    .map((slot) => slot.url);

  const newFiles = photoSlots
    .filter((slot): slot is Extract<ListingPhotoSlot, { kind: 'file' }> => slot.kind === 'file')
    .map((slot) => slot.file);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitError('');

    const formValues = {
      title,
      description,
      priceGhs,
      category,
      condition,
      pickupNote,
      size: category === 'clothing' ? size : undefined,
      color: category === 'clothing' ? color : undefined,
    };

    const totalImages = photoSlots.length;
    const validation = validateListingForm(formValues, totalImages);

    if (!validation.valid || !validation.payload) {
      setFieldErrors(validation.errors);
      if (validation.errors.images) {
        setImageError(validation.errors.images);
      }
      return;
    }

    // Reflect cleanly auto-capitalized title in state on save
    setTitle(validation.payload.title);
    const normalizedValues = {
      ...formValues,
      title: validation.payload.title,
    };

    const existingUrlError = validateListingImageUrls(existingImages, {
      context: 'listing',
      minCount: newFiles.length === 0 ? 1 : 0,
    });
    if (existingUrlError) {
      setFieldErrors({ images: existingUrlError });
      setImageError(existingUrlError);
      setSubmitError(existingUrlError);
      return;
    }

    if (newFiles.length > 0) {
      const fileError = validateImageFiles(newFiles, existingImages.length);
      if (fileError) {
        setFieldErrors({ images: fileError });
        setImageError(fileError);
        setSubmitError(fileError);
        return;
      }
    }

    setFieldErrors({});
    setImageError('');
    setSubmitting(true);
    setUploadPercent(0);

    const sellerName = profile?.displayName || user.displayName || 'Campus Seller';
    const sellerVerifiedStudent = Boolean(profile?.verifiedStudent);

    try {
      if (isEditMode && id) {
        await updateListing({
          uid: user.uid,
          sellerName,
          sellerVerifiedStudent,
          listingId: id,
          values: normalizedValues,
          existingImages,
          newFiles,
          photoSlots,
          status,
          onProgress: setUploadPercent,
        });
        navigate(`/listings/${id}`);
      } else {
        const createdId = await createListing({
          uid: user.uid,
          sellerName,
          sellerVerifiedStudent,
          values: normalizedValues,
          files: newFiles,
          onProgress: setUploadPercent,
        });
        navigate(`/listings/${createdId}`);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to save listing.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveMoMoInline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setMomoError('');
    setMomoSavedNotice('');

    const validation = validateMoMoProfileInput({
      momoNetwork,
      momoNumber,
      momoAccountName,
    });
    if (!validation.valid) {
      setMomoError(Object.values(validation.errors)[0] || 'Check your Mobile Money details.');
      return;
    }

    setSavingMoMo(true);
    try {
      await updateUserMoMoProfile(user.uid, {
        momoNetwork,
        momoNumber,
        momoAccountName,
      });
      await refreshProfile();
      setShowMoMoQuickSetup(false);
      setMomoSavedNotice('MoMo number saved! Mobile Money Pre-Payment is now enabled for buyers.');
    } catch (err) {
      setMomoError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Could not save your Mobile Money details right now.'
      );
    } finally {
      setSavingMoMo(false);
    }
  };

  const sellerHasMoMo = hasSellerMoMoConfigured(profile);

  if (loadingExisting) {
    return (
      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-10">
        <div className="bg-white border border-stone-200 rounded-xl p-6 animate-pulse space-y-4">
          <div className="h-6 w-1/3 bg-stone-200 rounded" />
          <div className="h-10 w-full bg-stone-200 rounded" />
          <div className="h-28 w-full bg-stone-200 rounded" />
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-2xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
      <Link
        to={isEditMode && id ? `/listings/${id}` : '/'}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-zinc-900 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        {isEditMode ? 'Back to listing' : 'Back to browse'}
      </Link>

      <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
            {isEditMode ? 'Edit Listing' : 'Post a Campus Listing'}
          </h1>
          <p className="text-sm text-zinc-600">
            All prices are listed in Ghana cedis (GHS) and stored in pesewas.
          </p>
        </div>

        {!sellerHasMoMo ? (
          <div className="bg-amber-50/90 border border-amber-300 rounded-xl p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <Smartphone className="w-4 h-4 text-amber-900 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 text-xs">
                <p className="font-semibold text-amber-950">
                  Add your MoMo details to accept Mobile Money Pre-Payment
                </p>
                <p className="text-amber-900 leading-relaxed">
                  No MoMo number is saved on your profile yet. Until you add one, buyers on this
                  listing will default to Pay on Campus Meetup and Mobile Money Pre-Payment will be
                  marked unavailable.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowMoMoQuickSetup((prev) => !prev);
                  setMomoError('');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-950 rounded-lg transition-colors"
              >
                {showMoMoQuickSetup ? 'Hide MoMo Form' : 'Add MoMo Details Now'}
              </button>
              <Link
                to="/dashboard?tab=seller#seller-momo-settings"
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-950 hover:underline underline-offset-2"
              >
                Open Seller Profile Settings
              </Link>
            </div>

            {showMoMoQuickSetup && (
              <form
                onSubmit={handleSaveMoMoInline}
                className="pt-3 border-t border-amber-200 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label
                      htmlFor="inline-momo-network"
                      className="block text-xs font-medium text-zinc-800 mb-1"
                    >
                      Network
                    </label>
                    <select
                      id="inline-momo-network"
                      value={momoNetwork}
                      onChange={(e) => setMomoNetwork(e.target.value as MoMoNetwork)}
                      disabled={savingMoMo}
                      className="w-full min-h-[40px] px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-900"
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
                      htmlFor="inline-momo-number"
                      className="block text-xs font-medium text-zinc-800 mb-1"
                    >
                      Ghana MoMo Number
                    </label>
                    <input
                      id="inline-momo-number"
                      type="tel"
                      inputMode="tel"
                      value={momoNumber}
                      onChange={(e) => setMomoNumber(e.target.value)}
                      placeholder="024 123 4567"
                      maxLength={20}
                      required
                      disabled={savingMoMo}
                      className="w-full min-h-[40px] px-2.5 py-1.5 text-xs font-mono bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inline-momo-account-name"
                      className="block text-xs font-medium text-zinc-800 mb-1"
                    >
                      Account Name
                    </label>
                    <input
                      id="inline-momo-account-name"
                      type="text"
                      value={momoAccountName}
                      onChange={(e) => setMomoAccountName(e.target.value)}
                      placeholder="e.g. Ama Owusu"
                      maxLength={80}
                      required
                      disabled={savingMoMo}
                      className="w-full min-h-[40px] px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-900"
                    />
                  </div>
                </div>
                {momoError && (
                  <p className="text-xs text-red-700 font-medium" role="alert">
                    {momoError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={savingMoMo}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-lg disabled:opacity-50 transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {savingMoMo ? 'Saving MoMo Details...' : 'Save MoMo Details'}
                </button>
              </form>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/70 border border-emerald-900/15 rounded-lg px-3.5 py-2.5 text-xs text-emerald-950">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-900 shrink-0" aria-hidden="true" />
              <span>
                {momoSavedNotice ||
                  `Mobile Money Pre-Payment enabled (${
                    profile?.momoNetwork
                      ? MOMO_NETWORK_LABEL_MAP[profile.momoNetwork]
                      : 'MoMo'
                  } · ${formatGhanaPhoneDisplay(profile?.momoNumber)}).`}
              </span>
            </span>
            <Link
              to="/dashboard?tab=seller#seller-momo-settings"
              className="font-semibold text-emerald-950 hover:underline underline-offset-2"
            >
              Edit in Profile
            </Link>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <div>
            <label htmlFor="listing-title" className="block text-sm font-medium text-zinc-900 mb-1">
              Item Title
            </label>
            <input
              id="listing-title"
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => {
                if (title.trim()) {
                  setTitle(formatListingTitle(title));
                }
              }}
              placeholder="e.g. Casio fx-991EX Scientific Calculator"
              className="w-full px-3 py-2.5 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-900"
            />
            <p className="mt-1 text-xs text-zinc-500">
              Titles are automatically capitalized cleanly on save (e.g. &ldquo;polo shirt&rdquo; → &ldquo;Polo Shirt&rdquo;).
            </p>
            {fieldErrors.title && (
              <p className="mt-1 text-xs text-red-700" role="alert">
                {fieldErrors.title}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="listing-category" className="block text-sm font-medium text-zinc-900 mb-1">
                Category
              </label>
              <select
                id="listing-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ListingCategory)}
                className="w-full px-3 py-2.5 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-900"
              >
                {LISTING_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              {fieldErrors.category && (
                <p className="mt-1 text-xs text-red-700" role="alert">
                  {fieldErrors.category}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="listing-condition" className="block text-sm font-medium text-zinc-900 mb-1">
                Condition
              </label>
              <select
                id="listing-condition"
                value={condition}
                onChange={(e) => setCondition(e.target.value as ListingCondition)}
                className="w-full px-3 py-2.5 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-900"
              >
                {LISTING_CONDITIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              {fieldErrors.condition && (
                <p className="mt-1 text-xs text-red-700" role="alert">
                  {fieldErrors.condition}
                </p>
              )}
            </div>
          </div>

          {category === 'clothing' && (
            <div className="bg-[#FAF9F6] border border-stone-200 rounded-xl p-4 space-y-4">
              <div className="space-y-0.5">
                <h2 className="text-sm font-semibold text-zinc-900">
                  Clothing &amp; Accessories Details{' '}
                  <span className="text-xs font-normal text-zinc-500">(Optional)</span>
                </h2>
                <p className="text-xs text-zinc-600">
                  Help students find the right fit and shade faster.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="listing-size" className="block text-sm font-medium text-zinc-900 mb-1">
                    Size <span className="text-xs font-normal text-zinc-500">(Optional)</span>
                  </label>
                  <input
                    id="listing-size"
                    type="text"
                    maxLength={MAX_CLOTHING_SIZE_LENGTH}
                    value={size}
                    onChange={(e) => setSize(e.target.value)}
                    placeholder="e.g. M, L, EU 42, or Waist 32"
                    className="w-full px-3 py-2.5 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-900"
                  />
                  <div
                    className="mt-2 flex flex-wrap gap-1.5"
                    role="group"
                    aria-label="Common clothing sizes"
                  >
                    {CLOTHING_SIZE_PRESETS.map((preset) => {
                      const isSelected = size.trim().toLowerCase() === preset.toLowerCase();
                      return (
                        <button
                          key={preset}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => setSize(isSelected ? '' : preset)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                            isSelected
                              ? 'bg-emerald-900 text-white border-emerald-900'
                              : 'bg-white text-zinc-800 border-stone-300 hover:bg-stone-100'
                          }`}
                        >
                          {preset}
                        </button>
                      );
                    })}
                  </div>
                  {fieldErrors.size && (
                    <p className="mt-1 text-xs text-red-700" role="alert">
                      {fieldErrors.size}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="listing-color" className="block text-sm font-medium text-zinc-900 mb-1">
                    Color <span className="text-xs font-normal text-zinc-500">(Optional)</span>
                  </label>
                  <input
                    id="listing-color"
                    type="text"
                    maxLength={MAX_CLOTHING_COLOR_LENGTH}
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    placeholder="e.g. Navy Blue, Black, Forest Green"
                    className="w-full px-3 py-2.5 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-900"
                  />
                  <p className="mt-1 text-xs text-zinc-500 tabular-nums">
                    {color.length}/{MAX_CLOTHING_COLOR_LENGTH} characters
                  </p>
                  {fieldErrors.color && (
                    <p className="mt-1 text-xs text-red-700" role="alert">
                      {fieldErrors.color}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {isEditMode && status !== 'removed' && (
            <div>
              <label htmlFor="listing-status" className="block text-sm font-medium text-zinc-900 mb-1">
                Availability Status
              </label>
              <select
                id="listing-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ListingStatus)}
                className="w-full sm:w-64 px-3 py-2.5 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-900"
              >
                <option value="active">Active (Visible to buyers)</option>
                <option value="reserved">Reserved</option>
                <option value="sold">Sold</option>
              </select>
            </div>
          )}

          <div>
            <label htmlFor="listing-price" className="block text-sm font-medium text-zinc-900 mb-1">
              Price (GHS)
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono text-zinc-500">
                GHS
              </span>
              <input
                id="listing-price"
                type="text"
                inputMode="decimal"
                required
                value={priceGhs}
                onChange={(e) => setPriceGhs(e.target.value)}
                placeholder="120.00"
                className="w-full pl-14 pr-3 py-2.5 text-sm bg-white border border-stone-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-emerald-900"
              />
            </div>
            {fieldErrors.priceGhs && (
              <p className="mt-1 text-xs text-red-700" role="alert">
                {fieldErrors.priceGhs}
              </p>
            )}
          </div>

          <div>
            <div className="flex items-baseline justify-between mb-1">
              <label htmlFor="listing-pickup-note" className="block text-sm font-medium text-zinc-900">
                Campus Pickup / Meetup Note{' '}
                <span className="text-xs font-normal text-zinc-500">(Optional)</span>
              </label>
              <span className="text-xs text-zinc-500 tabular-nums">{pickupNote.length}/80</span>
            </div>
            <input
              id="listing-pickup-note"
              type="text"
              maxLength={80}
              value={pickupNote}
              onChange={(e) => setPickupNote(e.target.value)}
              placeholder="e.g. USTED Library, Balme Library Steps, or KNUST Main Library"
              className="w-full px-3 py-2.5 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-900"
            />
            <div
              className="mt-2 flex flex-wrap gap-1.5"
              role="group"
              aria-label="Popular campus library meetup spots"
            >
              {CAMPUS_LIBRARY_MEETUP_PRESETS.map((preset) => {
                const isSelected = pickupNote.trim() === preset.pickupNote;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setPickupNote(preset.pickupNote)}
                    className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-forest text-white border-forest'
                        : 'bg-alabaster text-ink border-line-strong hover:bg-forest-tint hover:border-forest-border'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            {fieldErrors.pickupNote && (
              <p className="mt-1 text-xs text-red-700" role="alert">
                {fieldErrors.pickupNote}
              </p>
            )}
          </div>

          <div>
            <div className="flex items-baseline justify-between mb-1">
              <label htmlFor="listing-description" className="block text-sm font-medium text-zinc-900">
                Description
              </label>
              <span className="text-xs text-zinc-500 tabular-nums">{description.length}/2000</span>
            </div>
            <textarea
              id="listing-description"
              rows={5}
              required
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Include model, edition, wear/tear details, and preferred campus meetup spot."
              className="w-full px-3 py-2.5 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-900"
            />
            {fieldErrors.description && (
              <p className="mt-1 text-xs text-red-700" role="alert">
                {fieldErrors.description}
              </p>
            )}
          </div>

          <ImageUploader
            slots={photoSlots}
            onAddFiles={(files) =>
              setPhotoSlots((prev) => [
                ...prev,
                ...files.map((file) => ({
                  id: makeSlotId('file'),
                  kind: 'file' as const,
                  file,
                })),
              ])
            }
            onReplaceSlot={(slotId, file) =>
              setPhotoSlots((prev) =>
                prev.map((slot) =>
                  slot.id === slotId ? { id: slot.id, kind: 'file' as const, file } : slot
                )
              )
            }
            onRemoveSlot={(slotId) =>
              setPhotoSlots((prev) => prev.filter((slot) => slot.id !== slotId))
            }
            error={imageError}
            onError={setImageError}
            disabled={submitting}
          />

          {submitError && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2" role="alert">
              {submitError}
            </p>
          )}

          {submitting && newFiles.length > 0 && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-zinc-600 tabular-nums">
                <span>{uploadPercent < 100 ? 'Optimizing & uploading photos...' : 'Saving listing...'}</span>
                <span>{uploadPercent}%</span>
              </div>
              <div className="h-1.5 bg-stone-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-900 transition-all"
                  style={{ width: `${uploadPercent}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2">
            <Link
              to={isEditMode && id ? `/listings/${id}` : '/'}
              className="px-4 py-2.5 text-sm font-medium text-center text-zinc-700 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-lg disabled:opacity-50 transition-colors"
            >
              {submitting
                ? 'Saving...'
                : isEditMode
                  ? 'Save Changes'
                  : 'Publish Listing'}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
