// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Listing, Order } from '../../types/marketplace';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockAuthState = vi.hoisted(() => ({
  user: {
    uid: 'user-1',
    displayName: 'Abraham Derry',
    email: 'abraham@st.usted.edu.gh',
  },
  profile: {
    uid: 'user-1',
    email: 'abraham@st.usted.edu.gh',
    displayName: 'Abraham Derry',
    role: 'student' as const,
    verifiedStudent: true,
    banned: false,
    createdAt: new Date('2026-01-10T10:00:00Z'),
  },
  isVerified: true,
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../../services/ordersService', () => ({
  confirmMoMoPaymentReceived: vi.fn(async () => {}),
  markLocalOrderShipped: vi.fn(async () => {}),
  rejectMoMoPaymentProof: vi.fn(async () => {}),
  reviewPaymentReceipt: vi.fn(async () => {}),
  updateOrderStatus: vi.fn(async () => {}),
  cancelOrderWithReason: vi.fn(async () => {}),
}));

vi.mock('../../services/usersService', () => ({
  updateUserMoMoPayoutSettings: vi.fn(async () => {}),
}));

vi.mock('../../services/listingsService', () => ({
  getListingById: vi.fn(async () => null),
}));

vi.mock('../../services/favoritesService', () => ({
  removeFavorite: vi.fn(async () => {}),
}));

import { BuyerDashboard } from '../../components/BuyerDashboard';
import { CategoryFilterSidebar } from '../../components/CategoryFilterSidebar';
import { ListingCard } from '../../components/ListingCard';
import { SellerDashboard } from '../../components/SellerDashboard';
import { SpotlightBillboard } from '../../components/SpotlightBillboard';

function makeSeedListing(overrides: Partial<Listing> = {}): Listing {
  const now = new Date('2026-12-01T10:00:00Z');
  return {
    id: 'lst-seed-polo',
    sellerId: 'user-1',
    sellerName: 'Abraham Derry',
    sellerVerifiedStudent: true,
    title: 'polo shirt',
    description: 'very affordable and fits nicely',
    pricePesewas: 23300,
    category: 'clothing',
    condition: 'good',
    images: ['https://cdn.example.com/polo.jpg'],
    status: 'active',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeSeedOrder(overrides: Partial<Order> = {}): Order {
  const now = new Date('2026-12-02T10:00:00Z');
  return {
    id: 'ord-seed-1',
    listingId: 'lst-seed-polo',
    listingTitle: 'polo shirt',
    buyerId: 'buyer-2',
    sellerId: 'user-1',
    amountPesewas: 23300,
    commissionPesewas: 0,
    commissionBps: 0,
    sellerAmountPesewas: 23300,
    currency: 'GHS',
    paystackReference: 'CM-SEED-001',
    paymentMethod: 'pay_on_meetup',
    receiptStatus: 'none',
    status: 'pending_payment',
    released: false,
    receiptSubmittedAt: null,
    buyerFlaggedPaidAt: null,
    paidAt: null,
    shippedAt: null,
    completedAt: null,
    releasedAt: null,
    cancelledAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  vi.restoreAllMocks();
});

describe('Title-case enforcement on seed data & zero console/DOM warnings', () => {
  it('renders unformatted lowercase seed titles as Title Case across cards, spotlight, buyer, and seller views', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const seedListing = makeSeedListing();
    const seedOrder = makeSeedOrder({
      buyerId: 'user-1',
      sellerId: 'seller-2',
      listingTitle: 'wireless mouse and pad',
    });
    const sellerOrder = makeSeedOrder({
      listingTitle: 'polo shirt',
      status: 'completed',
      completedAt: new Date('2026-12-03T10:00:00Z'),
    });

    act(() => {
      root.render(
        <MemoryRouter>
          <div>
            <ListingCard listing={seedListing} />
            <SpotlightBillboard listings={[seedListing]} />
            <BuyerDashboard
              userId="user-1"
              orders={[seedOrder]}
              favorites={[]}
              ordersLoading={false}
              favoritesLoading={false}
            />
            <SellerDashboard
              orders={[sellerOrder]}
              listings={[seedListing]}
              variant="full"
            />
          </div>
        </MemoryRouter>
      );
    });

    const text = container.textContent ?? '';
    expect(text).toContain('Polo Shirt');
    expect(text).not.toContain('polo shirt');
    expect(text).toContain('Wireless Mouse and Pad');
    expect(text).not.toContain('wireless mouse and pad');

    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('assigns unique DOM input IDs when desktop and mobile CategoryFilterSidebars mount together', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const categoryCounts = {
      textbooks: 1,
      electronics: 2,
      hostel_furniture: 0,
      dorm_essentials: 0,
      clothing: 1,
      services: 0,
      other: 0,
    };
    const conditionCounts = {
      new: 0,
      like_new: 1,
      good: 3,
      fair: 0,
    };

    act(() => {
      root.render(
        <div>
          <CategoryFilterSidebar
            idPrefix="desktop"
            selectedCategories={[]}
            categoryCounts={categoryCounts}
            totalMatchingCount={4}
            selectedConditions={[]}
            conditionCounts={conditionCounts}
            totalConditionMatchingCount={4}
            minPriceGhs=""
            maxPriceGhs=""
            hasActiveFilters={false}
            onToggleCategory={() => {}}
            onClearCategories={() => {}}
            onToggleCondition={() => {}}
            onClearConditions={() => {}}
            onMinPriceChange={() => {}}
            onMaxPriceChange={() => {}}
            onClearAll={() => {}}
          />
          <CategoryFilterSidebar
            idPrefix="mobile"
            selectedCategories={[]}
            categoryCounts={categoryCounts}
            totalMatchingCount={4}
            selectedConditions={[]}
            conditionCounts={conditionCounts}
            totalConditionMatchingCount={4}
            minPriceGhs=""
            maxPriceGhs=""
            hasActiveFilters={false}
            onToggleCategory={() => {}}
            onClearCategories={() => {}}
            onToggleCondition={() => {}}
            onClearConditions={() => {}}
            onMinPriceChange={() => {}}
            onMaxPriceChange={() => {}}
            onClearAll={() => {}}
          />
        </div>
      );
    });

    const elementsWithId = Array.from(container.querySelectorAll('[id]'));
    const ids = elementsWithId.map((el) => el.id);
    expect(ids.length).toBeGreaterThanOrEqual(4);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('desktop-sidebar-min-price');
    expect(ids).toContain('mobile-sidebar-min-price');
    expect(ids).toContain('desktop-sidebar-max-price');
    expect(ids).toContain('mobile-sidebar-max-price');

    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
