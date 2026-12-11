import {
  ALLOWED_IMAGE_MIME_TYPES,
  CATEGORY_LABEL_MAP,
  CONDITION_LABEL_MAP,
  MAX_CLOTHING_COLOR_LENGTH,
  MAX_CLOTHING_SIZE_LENGTH,
  MAX_IMAGE_BYTES,
  MAX_LISTING_IMAGES,
  MAX_PRICE_PESEWAS,
  MIN_LISTING_IMAGES,
  MIN_PRICE_PESEWAS,
  RECOGNIZED_ACADEMIC_DOMAINS,
} from '../config/marketplace';
import type {
  Listing,
  ListingCategory,
  ListingCondition,
  ListingFilterOptions,
  ListingFormValues,
  ListingSortOption,
  ListingStatus,
} from '../types/marketplace';
import { ghsToPesewas } from './money';

const VALID_CATEGORIES = new Set<ListingCategory>([
  'textbooks',
  'electronics',
  'hostel_furniture',
  'dorm_essentials',
  'clothing',
  'services',
  'other',
]);

export function isValidListingCategory(value: string): value is ListingCategory {
  return VALID_CATEGORIES.has(value as ListingCategory);
}

export function parseCategoryFilterParam(raw: string | null): ListingCategory[] {
  if (!raw) return [];
  const seen = new Set<ListingCategory>();
  const result: ListingCategory[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (isValidListingCategory(trimmed) && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

export function parseSearchQueryParam(raw: string | null): string {
  if (!raw) return '';
  return raw.slice(0, 120);
}

const FIRESTORE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export function isValidFirestoreId(value: string): boolean {
  return FIRESTORE_ID_PATTERN.test(value);
}

export function parseSellerFilterParam(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return isValidFirestoreId(trimmed) ? trimmed : null;
}

const VALID_SORT_OPTIONS = new Set<ListingSortOption>(['newest', 'price_asc', 'price_desc']);

export function parseSortOptionParam(raw: string | null): ListingSortOption {
  if (raw && VALID_SORT_OPTIONS.has(raw as ListingSortOption)) {
    return raw as ListingSortOption;
  }
  return 'newest';
}

export function parseSavedOnlyParam(raw: string | null): boolean {
  return raw === '1' || raw === 'true';
}

const VALID_CONDITIONS = new Set<ListingCondition>(['new', 'like_new', 'good', 'fair']);

export function isValidListingCondition(value: string): value is ListingCondition {
  return VALID_CONDITIONS.has(value as ListingCondition);
}

export function parseConditionFilterParam(raw: string | null): ListingCondition[] {
  if (!raw) return [];
  const seen = new Set<ListingCondition>();
  const result: ListingCondition[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (isValidListingCondition(trimmed) && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

export function stripHtmlTags(input: string): string {
  return input
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripHtmlTagsPreserveNewlines(input: string): string {
  return input
    .replace(/<[^>]*>/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const TITLE_MINOR_WORDS = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'but',
  'by',
  'for',
  'in',
  'nor',
  'of',
  'on',
  'or',
  'so',
  'the',
  'to',
  'up',
  'via',
  'with',
  'yet',
]);

function capitalizeTitleSegment(segment: string, forceLowercaseTitleMode: boolean): string {
  if (/^[^a-zA-Z0-9]*\d+(?:st|nd|rd|th)[^a-zA-Z0-9]*$/i.test(segment)) {
    return segment.toLowerCase();
  }
  if (!forceLowercaseTitleMode && /[A-Z]/.test(segment.slice(1))) {
    return segment;
  }
  const alphaOnly = segment.replace(/[^a-zA-Z]/g, '');
  if (
    !forceLowercaseTitleMode &&
    alphaOnly.length > 0 &&
    alphaOnly.length <= 4 &&
    alphaOnly === alphaOnly.toUpperCase()
  ) {
    return segment;
  }
  return segment.toLowerCase().replace(/[a-zA-Z]/, (ch) => ch.toUpperCase());
}

export function formatListingTitle(raw: string): string {
  const cleaned = stripHtmlTags(raw);
  if (!cleaned) return '';

  const words = cleaned.split(/\s+/).filter(Boolean);
  const alphaWords = words.filter((w) => /[a-zA-Z]/.test(w));
  const isAllCapsShout =
    alphaWords.length > 0 &&
    alphaWords.every((w) => w === w.toUpperCase()) &&
    (alphaWords.length > 1 || alphaWords[0].replace(/[^a-zA-Z]/g, '').length >= 4);

  return words
    .map((word, index) => {
      const isEdge = index === 0 || index === words.length - 1;
      const plainLower = word.toLowerCase();

      if (!isEdge && TITLE_MINOR_WORDS.has(plainLower)) {
        return plainLower;
      }

      if (word.includes('-')) {
        if (!isAllCapsShout && /[A-Z]/.test(word)) {
          const parts = word.split('-');
          const hasAllUpperAlphaPart = parts.some((p) => {
            const a = p.replace(/[^a-zA-Z]/g, '');
            return a.length > 0 && a === a.toUpperCase();
          });
          if (hasAllUpperAlphaPart || /[A-Z]/.test(word.slice(1))) {
            return word;
          }
        }
        const parts = word.split('-');
        return parts
          .map((part, partIdx) => {
            const partLower = part.toLowerCase();
            if (partIdx > 0 && partIdx < parts.length - 1 && TITLE_MINOR_WORDS.has(partLower)) {
              return partLower;
            }
            return capitalizeTitleSegment(part, isAllCapsShout);
          })
          .join('-');
      }

      return capitalizeTitleSegment(word, isAllCapsShout);
    })
    .join(' ');
}

export function formatDisplayTitle(raw?: string | null, fallback = ''): string {
  const value = typeof raw === 'string' ? raw : '';
  const formatted = formatListingTitle(value);
  if (formatted) return formatted;
  const trimmed = value.trim();
  return trimmed || fallback;
}

/**
 * Validates any standard email address (e.g. Gmail, Yahoo, Outlook, or university domains)
 * without restricting registration to institutional school domains.
 */
export function isValidEmailAddress(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (normalized.length < 5 || normalized.length > 254 || /\s/.test(normalized)) {
    return false;
  }
  const atIndex = normalized.indexOf('@');
  if (atIndex <= 0 || atIndex !== normalized.lastIndexOf('@') || atIndex === normalized.length - 1) {
    return false;
  }
  const localPart = normalized.slice(0, atIndex);
  const domain = normalized.slice(atIndex + 1);
  if (localPart.length > 64 || localPart.startsWith('.') || localPart.endsWith('.') || localPart.includes('..')) {
    return false;
  }
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(localPart)) {
    return false;
  }
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(domain);
}

/**
 * Returns true if the email belongs to a recognized academic institution
 * (`.edu`, `.edu.gh`, or recognized Ghanaian university domains) for awarding
 * the optional, non-blocking "Verified Student" badge.
 */
export function isAcademicStudentEmail(
  email?: string | null,
  extraAcademicDomains: string[] = []
): boolean {
  if (!email || !isValidEmailAddress(email)) return false;
  const normalized = email.trim().toLowerCase();
  const domain = normalized.slice(normalized.indexOf('@') + 1);

  if (domain.endsWith('.edu.gh') || domain.endsWith('.edu')) {
    return true;
  }
  if (RECOGNIZED_ACADEMIC_DOMAINS.includes(domain)) {
    return true;
  }
  return extraAcademicDomains.some((entry) => {
    const clean = entry.trim().toLowerCase().replace(/^@/, '');
    return clean.length > 0 && domain === clean;
  });
}

/**
 * Registration and sign-in accept any valid email address regardless of domain.
 */
export function isAllowedSchoolEmail(email: string, _allowedDomains: string[] = []): boolean {
  return isValidEmailAddress(email);
}

function resolveListingFileMimeType(file: Pick<File, 'type' | 'name'>): string {
  const rawType = (file.type || '').trim().toLowerCase();
  if (rawType === 'image/jpg') return 'image/jpeg';
  if (rawType) return rawType;
  const lowerName = (file.name || '').trim().toLowerCase();
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  return '';
}

export function validateImageFiles(files: File[], existingCount = 0): string | null {
  const total = existingCount + files.length;
  if (total < MIN_LISTING_IMAGES) {
    return `Add at least ${MIN_LISTING_IMAGES} photo of your item.`;
  }
  if (total > MAX_LISTING_IMAGES) {
    return `You can upload up to ${MAX_LISTING_IMAGES} photos per listing.`;
  }
  for (const file of files) {
    const mimeType = resolveListingFileMimeType(file);
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(mimeType as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
      return `"${file.name}" must be a JPEG, PNG, or WebP image.`;
    }
    if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
      return `"${file.name}" exceeds the 5 MB image size limit.`;
    }
  }
  return null;
}

const MAX_IMAGE_URL_LENGTH = 1000;

export function isPermanentHttpsImageUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > MAX_IMAGE_URL_LENGTH) {
    return false;
  }
  if (/^(blob|data):/i.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function validateListingImageUrls(
  urls: unknown,
  options?: {
    context?: 'listing' | 'order';
    minCount?: number;
    maxCount?: number;
  }
): string | null {
  const context = options?.context ?? 'listing';
  const minCount = options?.minCount ?? MIN_LISTING_IMAGES;
  const maxCount = options?.maxCount ?? MAX_LISTING_IMAGES;

  if (!Array.isArray(urls)) {
    return context === 'order'
      ? 'Order blocked: this listing has missing photo URLs.'
      : 'Add at least 1 permanent https:// photo before publishing.';
  }

  if (urls.length < minCount) {
    return context === 'order'
      ? 'Order blocked: this listing has no photos (photo URL list is empty).'
      : `Add at least ${minCount} permanent https:// photo of your item.`;
  }

  if (urls.length > maxCount) {
    return `You can upload up to ${maxCount} photos per listing.`;
  }

  for (const item of urls) {
    const raw = typeof item === 'string' ? item.trim() : '';
    if (!raw) {
      return context === 'order'
        ? 'Order blocked: this listing contains an empty photo URL.'
        : 'Listing photos cannot contain empty URLs. Remove or re-upload the photo before publishing.';
    }
    if (/^blob:/i.test(raw)) {
      return context === 'order'
        ? 'Order blocked: this listing uses a temporary blob: photo URL that has not been permanently uploaded.'
        : 'Listing photos cannot use temporary blob: URLs. Upload photos via /api/media/upload before publishing.';
    }
    if (!isPermanentHttpsImageUrl(raw)) {
      return context === 'order'
        ? 'Order blocked: this listing has an invalid photo URL (permanent https:// URL required).'
        : 'All listing photo URLs must be permanent https:// URLs.';
    }
  }

  return null;
}

export interface ValidatedListingPayload {
  title: string;
  description: string;
  pricePesewas: number;
  category: ListingCategory;
  condition: ListingCondition;
  pickupNote?: string;
  size?: string;
  color?: string;
}

export function validateListingForm(
  values: ListingFormValues,
  totalImageCount: number
): { valid: boolean; errors: Record<string, string>; payload?: ValidatedListingPayload } {
  const errors: Record<string, string> = {};

  const title = formatListingTitle(values.title);
  if (title.length < 3 || title.length > 100) {
    errors.title = 'Title must be between 3 and 100 characters.';
  }

  const description = stripHtmlTagsPreserveNewlines(values.description);
  if (description.length < 10 || description.length > 2000) {
    errors.description = 'Description must be between 10 and 2000 characters.';
  }

  const pickupNote = values.pickupNote ? stripHtmlTags(values.pickupNote).slice(0, 80) : '';
  if (pickupNote.length > 0 && pickupNote.length < 2) {
    errors.pickupNote = 'Pickup spot note must be at least 2 characters (or leave blank).';
  }

  const isClothing = values.category === 'clothing';
  const size = isClothing && values.size ? stripHtmlTags(values.size) : '';
  if (size.length > MAX_CLOTHING_SIZE_LENGTH) {
    errors.size = `Size must be ${MAX_CLOTHING_SIZE_LENGTH} characters or fewer.`;
  }

  const color = isClothing && values.color ? stripHtmlTags(values.color) : '';
  if (color.length > MAX_CLOTHING_COLOR_LENGTH) {
    errors.color = `Color must be ${MAX_CLOTHING_COLOR_LENGTH} characters or fewer.`;
  }

  const pricePesewas = ghsToPesewas(values.priceGhs);
  if (pricePesewas === null || pricePesewas < MIN_PRICE_PESEWAS || pricePesewas > MAX_PRICE_PESEWAS) {
    errors.priceGhs = 'Enter a valid price between GHS 1.00 and GHS 1,000,000.00 (max 2 decimals).';
  }

  if (!VALID_CATEGORIES.has(values.category)) {
    errors.category = 'Select a valid category.';
  }

  if (!VALID_CONDITIONS.has(values.condition)) {
    errors.condition = 'Select the item condition.';
  }

  if (totalImageCount < MIN_LISTING_IMAGES || totalImageCount > MAX_LISTING_IMAGES) {
    errors.images = `Upload between ${MIN_LISTING_IMAGES} and ${MAX_LISTING_IMAGES} photos.`;
  }

  if (Object.keys(errors).length > 0 || pricePesewas === null) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    payload: {
      title,
      description,
      pricePesewas,
      category: values.category,
      condition: values.condition,
      ...(pickupNote ? { pickupNote } : {}),
      ...(size ? { size } : {}),
      ...(color ? { color } : {}),
    },
  };
}

export function canSellerTransitionStatus(current: ListingStatus, next: ListingStatus): boolean {
  if (current === 'removed') return false;
  if (current === next) return true;
  const allowed: Record<Exclude<ListingStatus, 'removed'>, ListingStatus[]> = {
    active: ['reserved', 'sold', 'removed'],
    reserved: ['active', 'sold', 'removed'],
    sold: ['active', 'removed'],
  };
  return allowed[current].includes(next);
}

function getSearchRelevanceScore(item: Listing, fullQuery: string, tokens: string[]): number {
  if (tokens.length === 0) return 0;
  const titleLower = item.title.toLowerCase();
  if (titleLower === fullQuery) return 4;
  if (titleLower.includes(fullQuery)) return 3;
  if (tokens.every((token) => titleLower.includes(token))) return 2;
  if (tokens.some((token) => titleLower.includes(token))) return 1;
  return 0;
}

export function filterListings(listings: Listing[], options: ListingFilterOptions): Listing[] {
  const normalizedQuery = stripHtmlTags(options.query).toLowerCase();
  const tokens = normalizedQuery ? normalizedQuery.split(/\s+/).filter(Boolean) : [];
  const minPesewas = options.minPriceGhs.trim() ? ghsToPesewas(options.minPriceGhs) : null;
  const maxPesewas = options.maxPriceGhs.trim() ? ghsToPesewas(options.maxPriceGhs) : null;
  const sortBy: ListingSortOption = options.sortBy ?? 'newest';
  const savedSet = options.onlySaved
    ? options.favoriteIds instanceof Set
      ? options.favoriteIds
      : new Set<string>(options.favoriteIds ?? [])
    : null;
  const selectedCategories =
    options.categories && options.categories.length > 0
      ? new Set<ListingCategory>(options.categories)
      : options.category && options.category !== 'all'
        ? new Set<ListingCategory>([options.category])
        : null;
  const selectedConditions =
    options.conditions && options.conditions.length > 0
      ? new Set<ListingCondition>(options.conditions)
      : null;
  const targetSellerId =
    options.sellerId && isValidFirestoreId(options.sellerId.trim())
      ? options.sellerId.trim()
      : null;

  return listings
    .filter((item) => {
      if (item.status !== 'active') return false;

      if (targetSellerId && item.sellerId !== targetSellerId) {
        return false;
      }

      if (savedSet && !savedSet.has(item.id)) {
        return false;
      }

      if (selectedCategories && !selectedCategories.has(item.category)) {
        return false;
      }

      if (selectedConditions && !selectedConditions.has(item.condition)) {
        return false;
      }

      if (minPesewas !== null && item.pricePesewas < minPesewas) {
        return false;
      }

      if (maxPesewas !== null && item.pricePesewas > maxPesewas) {
        return false;
      }

      if (tokens.length > 0) {
        const categoryLabel = CATEGORY_LABEL_MAP[item.category] ?? item.category;
        const conditionLabel = CONDITION_LABEL_MAP[item.condition] ?? item.condition;
        const haystack =
          `${item.title} ${item.description} ${item.sellerName} ${item.pickupNote ?? ''} ${categoryLabel} ${conditionLabel} ${item.size ?? ''} ${item.color ?? ''}`.toLowerCase();
        if (!tokens.every((token) => haystack.includes(token))) {
          return false;
        }
      }

      return true;
    })
    .sort((a, b) => {
      const timeA = a.createdAt ? a.createdAt.getTime() : 0;
      const timeB = b.createdAt ? b.createdAt.getTime() : 0;

      if (sortBy === 'price_asc') {
        const priceDiff = a.pricePesewas - b.pricePesewas;
        return priceDiff !== 0 ? priceDiff : timeB - timeA;
      }

      if (sortBy === 'price_desc') {
        const priceDiff = b.pricePesewas - a.pricePesewas;
        return priceDiff !== 0 ? priceDiff : timeB - timeA;
      }

      if (tokens.length > 0) {
        const scoreDiff =
          getSearchRelevanceScore(b, normalizedQuery, tokens) -
          getSearchRelevanceScore(a, normalizedQuery, tokens);
        if (scoreDiff !== 0) return scoreDiff;
      }
      return timeB - timeA;
    });
}

export function countListingsByCategory(listings: Listing[]): Record<ListingCategory, number> {
  const counts: Record<ListingCategory, number> = {
    electronics: 0,
    textbooks: 0,
    hostel_furniture: 0,
    dorm_essentials: 0,
    clothing: 0,
    services: 0,
    other: 0,
  };

  for (const item of listings) {
    if (item.status === 'active' && VALID_CATEGORIES.has(item.category)) {
      counts[item.category] += 1;
    }
  }

  return counts;
}

export function countListingsByCondition(listings: Listing[]): Record<ListingCondition, number> {
  const counts: Record<ListingCondition, number> = {
    new: 0,
    like_new: 0,
    good: 0,
    fair: 0,
  };

  for (const item of listings) {
    if (item.status === 'active' && VALID_CONDITIONS.has(item.condition)) {
      counts[item.condition] += 1;
    }
  }

  return counts;
}
