import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Listing } from '../../types/marketplace';

const mockGetDoc = vi.fn();
const mockSetDoc = vi.fn();
const mockUpdateDoc = vi.fn();
const mockWriteBatch = vi.fn(() => ({
  set: vi.fn(),
  update: vi.fn(),
  commit: vi.fn(),
}));
const mockCallable = vi.fn();
const mockUploadImageBatch = vi.fn();

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => ({ id: 'mock-col' })),
  deleteField: vi.fn(() => 'MOCK_DELETE_FIELD'),
  doc: vi.fn(() => ({ id: 'mock-doc-id' })),
  getDoc: (...args: unknown[]) => mockGetDoc(...args),
  getDocs: vi.fn(),
  limit: vi.fn(),
  onSnapshot: vi.fn(),
  orderBy: vi.fn(),
  query: vi.fn(),
  runTransaction: vi.fn(),
  serverTimestamp: vi.fn(() => 'MOCK_TS'),
  setDoc: (...args: unknown[]) => mockSetDoc(...args),
  Timestamp: { fromDate: vi.fn() },
  updateDoc: (...args: unknown[]) => mockUpdateDoc(...args),
  where: vi.fn(),
  writeBatch: () => mockWriteBatch(),
}));

vi.mock('firebase/functions', () => ({
  httpsCallable: () => mockCallable,
}));

vi.mock('../../lib/firebase', () => ({
  db: {},
  functions: {},
  storage: {},
  auth: { currentUser: null },
  OperationType: {
    CREATE: 'create',
    UPDATE: 'update',
    GET: 'get',
    LIST: 'list',
  },
  handleFirestoreError: (err: unknown) => {
    throw err instanceof Error ? err : new Error(String(err));
  },
}));

vi.mock('../../lib/imageUpload', () => ({
  uploadImageBatch: (...args: unknown[]) => mockUploadImageBatch(...args),
  uploadImageWithFallback: vi.fn(),
}));

import { createListing, updateListing } from '../../services/listingsService';
import { createLocalOrder, createOrder, submitPaymentReceipt } from '../../services/ordersService';

function makeListing(images: string[]): Listing {
  return {
    id: 'listing-1',
    sellerId: 'seller-1',
    sellerName: 'Kwame Boateng',
    title: 'Casio fx-991EX Calculator',
    description: 'Clean calculator in great condition.',
    pricePesewas: 15000,
    category: 'electronics',
    condition: 'good',
    images,
    status: 'active',
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe('listing publish & order placement photo URL guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('blocks publishing a listing if upload yields blob: or empty URLs', async () => {
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'calc.jpg', {
      type: 'image/jpeg',
    });

    mockUploadImageBatch.mockResolvedValueOnce(['blob:https://usted-marketplace.netlify.app/123']);
    await expect(
      createListing({
        uid: 'seller-1',
        sellerName: 'Kwame Boateng',
        values: {
          title: 'Casio Calculator',
          description: 'Excellent condition for engineering exams.',
          priceGhs: '150.00',
          category: 'electronics',
          condition: 'good',
        },
        files: [file],
      })
    ).rejects.toThrow(/blob:/i);

    mockUploadImageBatch.mockResolvedValueOnce(['']);
    await expect(
      createListing({
        uid: 'seller-1',
        sellerName: 'Kwame Boateng',
        values: {
          title: 'Casio Calculator',
          description: 'Excellent condition for engineering exams.',
          priceGhs: '150.00',
          category: 'electronics',
          condition: 'good',
        },
        files: [file],
      })
    ).rejects.toThrow(/empty/i);

    expect(mockSetDoc).not.toHaveBeenCalled();
  });

  it('blocks updating a listing when existingImages contains blob: or empty URLs', async () => {
    await expect(
      updateListing({
        uid: 'seller-1',
        sellerName: 'Kwame Boateng',
        listingId: 'listing-1',
        values: {
          title: 'Casio Calculator',
          description: 'Excellent condition for engineering exams.',
          priceGhs: '150.00',
          category: 'electronics',
          condition: 'good',
        },
        existingImages: ['blob:https://usted-marketplace.netlify.app/123'],
        newFiles: [],
        status: 'active',
      })
    ).rejects.toThrow(/blob:/i);

    await expect(
      updateListing({
        uid: 'seller-1',
        sellerName: 'Kwame Boateng',
        listingId: 'listing-1',
        values: {
          title: 'Casio Calculator',
          description: 'Excellent condition for engineering exams.',
          priceGhs: '150.00',
          category: 'electronics',
          condition: 'good',
        },
        existingImages: ['   '],
        newFiles: [],
        status: 'active',
      })
    ).rejects.toThrow(/empty/i);

    expect(mockUpdateDoc).not.toHaveBeenCalled();
  });

  it('blocks placing local or online orders when listing photo URLs are blob: or empty', async () => {
    await expect(
      createLocalOrder({
        listing: makeListing(['blob:https://usted-marketplace.netlify.app/temp-photo']),
        buyerId: 'buyer-1',
        paymentMethod: 'pay_on_meetup',
      })
    ).rejects.toThrow(/blob:/i);

    await expect(
      createLocalOrder({
        listing: makeListing([]),
        buyerId: 'buyer-1',
        paymentMethod: 'pay_on_meetup',
      })
    ).rejects.toThrow(/empty/i);

    await expect(
      createLocalOrder({
        listing: makeListing(['']),
        buyerId: 'buyer-1',
        paymentMethod: 'momo_prepayment',
      })
    ).rejects.toThrow(/empty/i);

    await expect(
      createOrder('listing-1', 'https://usted-marketplace.netlify.app/orders', [
        'blob:https://usted-marketplace.netlify.app/temp-photo',
      ])
    ).rejects.toThrow(/blob:/i);

    await expect(
      createOrder('listing-1', 'https://usted-marketplace.netlify.app/orders', [])
    ).rejects.toThrow(/empty/i);

    await expect(
      submitPaymentReceipt({
        orderId: 'order-1',
        manualReference: 'MTN123456',
        receiptImageUrl: 'blob:https://usted-marketplace.netlify.app/receipt',
      })
    ).rejects.toThrow(/blob:/i);

    expect(mockWriteBatch).not.toHaveBeenCalled();
    expect(mockCallable).not.toHaveBeenCalled();
  });

  it('blocks momo_prepayment in createLocalOrder when seller has no MoMo number, while allowing pay_on_meetup', async () => {
    mockGetDoc.mockResolvedValue({
      exists: () => true,
      id: 'seller-1',
      data: () => ({
        uid: 'seller-1',
        displayName: 'Kwame Boateng',
        role: 'student',
        banned: false,
      }),
    });

    await expect(
      createLocalOrder({
        listing: makeListing(['https://api.example.com/api/media/0123456789abcdef0123456789abcdef']),
        buyerId: 'buyer-1',
        paymentMethod: 'momo_prepayment',
      })
    ).rejects.toThrow(/MoMo number/i);

    expect(mockWriteBatch).not.toHaveBeenCalled();

    const meetupOrder = await createLocalOrder({
      listing: makeListing(['https://api.example.com/api/media/0123456789abcdef0123456789abcdef']),
      buyerId: 'buyer-1',
      paymentMethod: 'pay_on_meetup',
    });

    expect(meetupOrder.paymentMethod).toBe('pay_on_meetup');
    expect(meetupOrder.paymentStatus).toBe('pay_on_meetup');
    expect(mockWriteBatch).toHaveBeenCalledTimes(1);
  });

  it('updateListing preserves photo slot order on replacement, auto-capitalizes title, and saves or clears clothing size and color', async () => {
    const replacementFile = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'front-new.jpg', {
      type: 'image/jpeg',
    });
    mockUploadImageBatch.mockResolvedValueOnce([
      'https://api.example.com/api/media/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    ]);

    await updateListing({
      uid: 'seller-1',
      sellerName: 'Kwame Boateng',
      listingId: 'listing-1',
      values: {
        title: 'polo shirt in navy blue',
        description: 'Clean cotton polo worn once for presentation.',
        priceGhs: '233.00',
        category: 'clothing',
        condition: 'good',
        size: 'L',
        color: 'Navy Blue',
      },
      existingImages: ['https://api.example.com/api/media/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'],
      newFiles: [replacementFile],
      photoSlots: [
        { id: 'slot-0', kind: 'file', file: replacementFile },
        {
          id: 'slot-1',
          kind: 'existing',
          url: 'https://api.example.com/api/media/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        },
      ],
      status: 'active',
    });

    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
    const clothingUpdate = mockUpdateDoc.mock.calls[0][1];
    expect(clothingUpdate.title).toBe('Polo Shirt in Navy Blue');
    expect(clothingUpdate.size).toBe('L');
    expect(clothingUpdate.color).toBe('Navy Blue');
    expect(clothingUpdate.images).toEqual([
      'https://api.example.com/api/media/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      'https://api.example.com/api/media/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    ]);

    // Switching away from Clothing & Accessories clears size and color via deleteField()
    await updateListing({
      uid: 'seller-1',
      sellerName: 'Kwame Boateng',
      listingId: 'listing-1',
      values: {
        title: 'leather laptop bag',
        description: 'Fits 15 inch laptops cleanly with padded sleeve.',
        priceGhs: '250.00',
        category: 'other',
        condition: 'good',
        size: 'L',
        color: 'Black',
      },
      existingImages: ['https://api.example.com/api/media/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'],
      newFiles: [],
      status: 'active',
    });

    expect(mockUpdateDoc).toHaveBeenCalledTimes(2);
    const nonClothingUpdate = mockUpdateDoc.mock.calls[1][1];
    expect(nonClothingUpdate.title).toBe('Leather Laptop Bag');
    expect(nonClothingUpdate.size).toBe('MOCK_DELETE_FIELD');
    expect(nonClothingUpdate.color).toBe('MOCK_DELETE_FIELD');
  });
});
