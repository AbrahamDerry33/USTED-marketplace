import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  BOOST_TIER_MAP,
  calculateBoostExpiration,
  validateBoostPaymentInput,
} from '../lib/boosts';
import { resolveRenderableMediaUrl } from '../lib/apiConfig';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { uploadImageBatch } from '../lib/imageUpload';
import {
  formatDisplayTitle,
  isValidFirestoreId,
  validateImageFiles,
  validateListingForm,
  validateListingImageUrls,
} from '../lib/listingValidation';
import type {
  BoostTierId,
  Listing,
  ListingCategory,
  ListingFormValues,
  ListingStatus,
  MoMoNetwork,
} from '../types/marketplace';

function mapListingDoc(snapshot: QueryDocumentSnapshot<DocumentData> | { id: string; data: () => DocumentData }): Listing {
  const data = snapshot.data();
  const boostTierRaw = data.boostTier;
  const boostTier: BoostTierId | undefined =
    boostTierRaw === '24h_spotlight' ||
    boostTierRaw === '3d_campus' ||
    boostTierRaw === '7d_feature'
      ? boostTierRaw
      : undefined;

  const boostStatusRaw = data.boostStatus;
  const boostStatus: 'active' | 'paused' | undefined =
    boostStatusRaw === 'active' || boostStatusRaw === 'paused' ? boostStatusRaw : undefined;

  const boostNetworkRaw = data.boostPaymentNetwork;
  const boostPaymentNetwork: MoMoNetwork | undefined =
    boostNetworkRaw === 'mtn' || boostNetworkRaw === 'telecel' || boostNetworkRaw === 'at'
      ? boostNetworkRaw
      : undefined;

  return {
    id: String(data.id || snapshot.id),
    sellerId: String(data.sellerId || ''),
    sellerName: String(data.sellerName || 'Seller'),
    sellerVerifiedStudent: Boolean(data.sellerVerifiedStudent),
    title: formatDisplayTitle(String(data.title || '')),
    description: String(data.description || ''),
    pricePesewas: Number(data.pricePesewas || 0),
    category: data.category,
    condition: data.condition,
    images: Array.isArray(data.images)
      ? data.images.map((item) => resolveRenderableMediaUrl(String(item)))
      : [],
    status: data.status,
    pickupNote: typeof data.pickupNote === 'string' && data.pickupNote ? data.pickupNote : undefined,
    size: typeof data.size === 'string' && data.size ? data.size : undefined,
    color: typeof data.color === 'string' && data.color ? data.color : undefined,
    boostTier,
    boostStatus,
    boostStartedAt: data.boostStartedAt?.toDate ? data.boostStartedAt.toDate() : null,
    boostExpiresAt: data.boostExpiresAt?.toDate ? data.boostExpiresAt.toDate() : null,
    boostImpressions:
      typeof data.boostImpressions === 'number' && Number.isFinite(data.boostImpressions)
        ? data.boostImpressions
        : 0,
    boostClicks:
      typeof data.boostClicks === 'number' && Number.isFinite(data.boostClicks)
        ? data.boostClicks
        : 0,
    boostAmountPesewas:
      typeof data.boostAmountPesewas === 'number' && Number.isFinite(data.boostAmountPesewas)
        ? data.boostAmountPesewas
        : undefined,
    boostPaymentNetwork,
    boostPaymentPhone:
      typeof data.boostPaymentPhone === 'string' && data.boostPaymentPhone
        ? data.boostPaymentPhone
        : undefined,
    boostPaymentReference:
      typeof data.boostPaymentReference === 'string' && data.boostPaymentReference
        ? data.boostPaymentReference
        : undefined,
    createdAt: data.createdAt?.toDate ? data.createdAt.toDate() : null,
    updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate() : null,
  };
}

export function subscribeActiveListings(
  onData: (listings: Listing[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'listings';
  const q = query(
    collection(db, path),
    where('status', '==', 'active'),
    orderBy('createdAt', 'desc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => mapListingDoc(d));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeMyListings(
  sellerId: string,
  onData: (listings: Listing[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'listings';
  const q = query(
    collection(db, path),
    where('sellerId', '==', sellerId),
    orderBy('createdAt', 'desc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => mapListingDoc(d));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function getListingById(listingId: string): Promise<Listing | null> {
  const path = `listings/${listingId}`;
  try {
    const snap = await getDoc(doc(db, 'listings', listingId));
    if (!snap.exists()) return null;
    return mapListingDoc({ id: snap.id, data: () => snap.data() });
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getCategoryListingsLast30Days(
  category: ListingCategory,
  days = 30
): Promise<Listing[]> {
  const path = 'listings';
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const q = query(
    collection(db, path),
    where('status', '==', 'active'),
    where('category', '==', category),
    where('createdAt', '>=', Timestamp.fromDate(cutoff)),
    orderBy('createdAt', 'desc'),
    limit(250)
  );

  try {
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => mapListingDoc(d));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getActiveListingsBySeller(
  sellerId: string,
  maxItems = 50
): Promise<Listing[]> {
  if (!isValidFirestoreId(sellerId)) {
    return [];
  }

  const path = 'listings';
  // Two equality filters without orderBy use automatic single-field index merging
  // and satisfy Firestore allow-list rules (status == 'active') for any verified buyer.
  const q = query(
    collection(db, path),
    where('status', '==', 'active'),
    where('sellerId', '==', sellerId),
    limit(maxItems)
  );

  try {
    const snapshot = await getDocs(q);
    return snapshot.docs
      .map((d) => mapListingDoc(d))
      .sort((a, b) => {
        const timeA = a.createdAt ? a.createdAt.getTime() : 0;
        const timeB = b.createdAt ? b.createdAt.getTime() : 0;
        return timeB - timeA;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function uploadListingImages(
  uid: string,
  listingId: string,
  files: File[],
  onProgress?: (percent: number) => void
): Promise<string[]> {
  return uploadImageBatch({
    files,
    purpose: 'listing',
    onProgress,
    deps: {
      preferBackend: import.meta.env.VITE_USE_EMULATORS !== 'true',
    },
    buildStoragePath: (file, index) => {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
      return `listings/${uid}/${listingId}/${Date.now()}_${index}_${safeName}`;
    },
  });
}

export async function createListing(params: {
  uid: string;
  sellerName: string;
  sellerVerifiedStudent?: boolean;
  values: ListingFormValues;
  files: File[];
  onProgress?: (percent: number) => void;
}): Promise<string> {
  const fileError = validateImageFiles(params.files, 0);
  if (fileError) {
    throw new Error(fileError);
  }

  const validation = validateListingForm(params.values, params.files.length);
  if (!validation.valid || !validation.payload) {
    const firstErr = Object.values(validation.errors)[0] || 'Check the listing details.';
    throw new Error(firstErr);
  }

  const listingRef = doc(collection(db, 'listings'));
  const listingId = listingRef.id;
  const imageUrls = await uploadListingImages(
    params.uid,
    listingId,
    params.files,
    params.onProgress
  );

  const imageUrlError = validateListingImageUrls(imageUrls, {
    context: 'listing',
    minCount: 1,
  });
  if (imageUrlError) {
    throw new Error(imageUrlError);
  }

  const path = `listings/${listingId}`;
  const rawSellerName = params.sellerName.trim().slice(0, 60);
  const safeSellerName = rawSellerName.length >= 2 ? rawSellerName : 'Campus Seller';
  try {
    await setDoc(listingRef, {
      id: listingId,
      sellerId: params.uid,
      sellerName: safeSellerName,
      ...(params.sellerVerifiedStudent ? { sellerVerifiedStudent: true } : {}),
      title: validation.payload.title,
      description: validation.payload.description,
      pricePesewas: validation.payload.pricePesewas,
      category: validation.payload.category,
      condition: validation.payload.condition,
      images: imageUrls,
      status: 'active',
      ...(validation.payload.pickupNote ? { pickupNote: validation.payload.pickupNote } : {}),
      ...(validation.payload.size ? { size: validation.payload.size } : {}),
      ...(validation.payload.color ? { color: validation.payload.color } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return listingId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export type ListingPhotoSlot =
  | { id: string; kind: 'existing'; url: string }
  | { id: string; kind: 'file'; file: File };

export async function updateListing(params: {
  uid: string;
  sellerName: string;
  sellerVerifiedStudent?: boolean;
  listingId: string;
  values: ListingFormValues;
  existingImages: string[];
  newFiles: File[];
  photoSlots?: ListingPhotoSlot[];
  status: ListingStatus;
  onProgress?: (percent: number) => void;
}): Promise<void> {
  const orderedSlots: ListingPhotoSlot[] = params.photoSlots
    ? params.photoSlots
    : [
        ...params.existingImages.map((url, idx) => ({
          id: `existing-${idx}`,
          kind: 'existing' as const,
          url,
        })),
        ...params.newFiles.map((file, idx) => ({
          id: `file-${idx}`,
          kind: 'file' as const,
          file,
        })),
      ];

  const slotExistingUrls = orderedSlots
    .filter((slot): slot is Extract<ListingPhotoSlot, { kind: 'existing' }> => slot.kind === 'existing')
    .map((slot) => slot.url);
  const slotFiles = orderedSlots
    .filter((slot): slot is Extract<ListingPhotoSlot, { kind: 'file' }> => slot.kind === 'file')
    .map((slot) => slot.file);

  if (slotFiles.length > 0) {
    const fileError = validateImageFiles(slotFiles, slotExistingUrls.length);
    if (fileError) {
      throw new Error(fileError);
    }
  }

  const totalImages = orderedSlots.length;
  const validation = validateListingForm(params.values, totalImages);
  if (!validation.valid || !validation.payload) {
    const firstErr = Object.values(validation.errors)[0] || 'Check the listing details.';
    throw new Error(firstErr);
  }

  const existingImageError = validateListingImageUrls(slotExistingUrls, {
    context: 'listing',
    minCount: slotFiles.length === 0 ? 1 : 0,
  });
  if (existingImageError) {
    throw new Error(existingImageError);
  }

  const uploadedUrls =
    slotFiles.length > 0
      ? await uploadListingImages(params.uid, params.listingId, slotFiles, params.onProgress)
      : [];

  let uploadCursor = 0;
  const finalImages = orderedSlots
    .map((slot) => {
      if (slot.kind === 'existing') {
        return slot.url.trim();
      }
      const nextUrl = uploadedUrls[uploadCursor++] ?? '';
      return nextUrl.trim();
    })
    .slice(0, 5);

  const finalImagesError = validateListingImageUrls(finalImages, {
    context: 'listing',
    minCount: 1,
  });
  if (finalImagesError) {
    throw new Error(finalImagesError);
  }
  const path = `listings/${params.listingId}`;
  const rawSellerName = params.sellerName.trim().slice(0, 60);
  const safeSellerName = rawSellerName.length >= 2 ? rawSellerName : 'Campus Seller';
  try {
    await updateDoc(doc(db, 'listings', params.listingId), {
      sellerName: safeSellerName,
      sellerVerifiedStudent: Boolean(params.sellerVerifiedStudent),
      title: validation.payload.title,
      description: validation.payload.description,
      pricePesewas: validation.payload.pricePesewas,
      category: validation.payload.category,
      condition: validation.payload.condition,
      images: finalImages,
      status: params.status,
      pickupNote: validation.payload.pickupNote ?? deleteField(),
      size: validation.payload.size ?? deleteField(),
      color: validation.payload.color ?? deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateListingStatus(
  listingId: string,
  status: ListingStatus
): Promise<void> {
  const path = `listings/${listingId}`;
  try {
    await updateDoc(doc(db, 'listings', listingId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function activateListingBoost(params: {
  listingId: string;
  tierId: BoostTierId;
  momoNetwork: MoMoNetwork;
  momoPhone: string;
  transactionId: string;
}): Promise<{ expiresAt: Date }> {
  const validation = validateBoostPaymentInput({
    tierId: params.tierId,
    momoNetwork: params.momoNetwork,
    momoPhone: params.momoPhone,
    transactionId: params.transactionId,
  });

  if (!validation.valid || !validation.payload) {
    const firstError = Object.values(validation.errors)[0] || 'Enter valid Mobile Money boost details.';
    throw new Error(firstError);
  }

  const { tierId, momoNetwork, momoPhone, transactionId } = validation.payload;
  const tier = BOOST_TIER_MAP[tierId];
  const expiresAt = calculateBoostExpiration(Date.now(), tierId);
  const path = `listings/${params.listingId}`;
  const listingRef = doc(db, 'listings', params.listingId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(listingRef);
      if (!snap.exists()) {
        throw new Error('Listing not found.');
      }
      const data = snap.data();
      if (data.status !== 'active') {
        throw new Error('Only active listings can be boosted in the Campus Spotlight.');
      }
      const existingImpressions =
        typeof data.boostImpressions === 'number' && Number.isInteger(data.boostImpressions)
          ? data.boostImpressions
          : 0;
      const existingClicks =
        typeof data.boostClicks === 'number' && Number.isInteger(data.boostClicks)
          ? data.boostClicks
          : 0;

      tx.update(listingRef, {
        boostTier: tierId,
        boostStatus: 'active',
        boostStartedAt: serverTimestamp(),
        boostExpiresAt: Timestamp.fromDate(expiresAt),
        boostAmountPesewas: tier.amountPesewas,
        boostPaymentNetwork: momoNetwork,
        boostPaymentPhone: momoPhone,
        boostPaymentReference: transactionId,
        boostImpressions: existingImpressions,
        boostClicks: existingClicks,
        updatedAt: serverTimestamp(),
      });
    });

    return { expiresAt };
  } catch (error) {
    if (error instanceof Error && (error.message === 'Listing not found.' || error.message.includes('Only active listings'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setListingBoostStatus(
  listingId: string,
  boostStatus: 'active' | 'paused'
): Promise<void> {
  const path = `listings/${listingId}`;
  try {
    await updateDoc(doc(db, 'listings', listingId), {
      boostStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function incrementBoostMetric(
  listingId: string,
  field: 'boostImpressions' | 'boostClicks'
): Promise<void> {
  if (!isValidFirestoreId(listingId)) return;
  const listingRef = doc(db, 'listings', listingId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(listingRef);
      if (!snap.exists()) return;
      const data = snap.data();
      const expiresDate = data.boostExpiresAt?.toDate ? data.boostExpiresAt.toDate() : null;
      if (
        data.status !== 'active' ||
        data.boostStatus !== 'active' ||
        !expiresDate ||
        expiresDate.getTime() <= Date.now()
      ) {
        return;
      }

      const currentVal =
        typeof data[field] === 'number' && Number.isInteger(data[field]) && data[field] >= 0
          ? data[field]
          : 0;

      tx.update(listingRef, {
        [field]: currentVal + 1,
      });
    });
  } catch {
    // Non-blocking ad telemetry: swallow transient offline/race errors without disrupting browsing.
  }
}

export async function recordSpotlightImpression(listingId: string): Promise<void> {
  await incrementBoostMetric(listingId, 'boostImpressions');
}

export async function recordSpotlightClick(listingId: string): Promise<void> {
  await incrementBoostMetric(listingId, 'boostClicks');
}
