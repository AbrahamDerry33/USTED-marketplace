// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Listing, UserPublicProfile } from '../../types/marketplace';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockAuthState = vi.hoisted(() => ({
  user: {
    uid: 'buyer-1',
    displayName: 'Kwame Mensah',
    email: 'kwame@st.usted.edu.gh',
  },
  profile: {
    uid: 'buyer-1',
    email: 'kwame@st.usted.edu.gh',
    displayName: 'Kwame Mensah',
    role: 'student' as const,
    verifiedStudent: true,
    banned: false,
    createdAt: new Date('2026-01-10T10:00:00Z'),
  },
  isVerified: true,
}));

const sampleListingState = vi.hoisted(() => ({
  listing: {
    id: 'lst-polo-1',
    sellerId: 'seller-abraham',
    sellerName: 'Abraham Derry',
    sellerVerifiedStudent: true,
    title: 'Polo Shirt',
    description: 'Very affordable and fits well.',
    pricePesewas: 23300,
    category: 'clothing' as const,
    condition: 'good' as const,
    images: ['https://cdn.example.com/polo.jpg'],
    status: 'active' as const,
    createdAt: new Date('2026-12-01T10:00:00Z'),
    updatedAt: new Date('2026-12-01T10:00:00Z'),
  } as Listing,
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../../hooks/useFavorites', () => ({
  useFavorites: () => ({
    favoritesError: '',
    isFavorite: () => false,
    isPending: () => false,
    toggleFavorite: vi.fn(async () => {}),
  }),
}));

vi.mock('../../services/listingsService', () => ({
  getListingById: vi.fn(async () => sampleListingState.listing),
  updateListingStatus: vi.fn(async () => {}),
  getCategoryListingsLast30Days: vi.fn(async () => []),
  getListingsBySeller: vi.fn(async () => [sampleListingState.listing]),
  getActiveListingsBySeller: vi.fn(async () => [sampleListingState.listing]),
}));

vi.mock('../../services/ordersService', () => ({
  createLocalOrder: vi.fn(async () => ({ orderId: 'ord-1' })),
  createOrder: vi.fn(async () => ({
    orderId: 'ord-2',
    reference: 'ref-2',
    authorizationUrl: 'https://paystack.com/pay/ref-2',
  })),
  subscribeBuyerOrdersForReview: vi.fn((_uid: string, cb: (orders: unknown[]) => void) => {
    cb([]);
    return () => {};
  }),
}));

vi.mock('../../services/reviewsService', () => ({
  subscribeSellerReviews: vi.fn((_sellerId: string, cb: (reviews: unknown[]) => void) => {
    cb([]);
    return () => {};
  }),
}));

vi.mock('../../services/usersService', () => ({
  getUserPublicProfile: vi.fn(
    async (): Promise<UserPublicProfile> => ({
      uid: 'seller-abraham',
      displayName: 'Abraham Derry',
      verifiedStudent: true,
      role: 'student',
      banned: false,
      createdAt: new Date('2026-01-05T10:00:00Z'),
    })
  ),
}));

vi.mock('../../services/chatService', () => ({
  sendListingChatMessage: vi.fn(async () => {}),
  subscribeBuyerListingThread: vi.fn(
    (_listingId: string, _buyerId: string, cb: (thread: null) => void) => {
      cb(null);
      return () => {};
    }
  ),
  subscribeSellerListingThreads: vi.fn(
    (_listingId: string, _sellerId: string, cb: (threads: unknown[]) => void) => {
      cb([]);
      return () => {};
    }
  ),
  subscribeListingChatMessages: vi.fn(
    (
      _listingId: string,
      _buyerId: string,
      _viewerId: string,
      _role: string,
      cb: (messages: unknown[]) => void
    ) => {
      cb([]);
      return () => {};
    }
  ),
}));

import { ListingDetailPage } from '../../pages/ListingDetailPage';

describe('ListingDetailPage chat action streamlining & mobile clearance', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    mockAuthState.user.uid = 'buyer-1';
    sampleListingState.listing = {
      ...sampleListingState.listing,
      status: 'active',
    };

    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn(() => ({
        matches: false,
        media: '',
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  async function renderDetailPage(initialEntry = '/listings/lst-polo-1') {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/listings/:id" element={<ListingDetailPage />} />
          </Routes>
        </MemoryRouter>
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
  }

  it('eliminates duplicate Chat anchor for buyers, smoothly scrolls to Message Abraham, and focuses its textarea', async () => {
    await renderDetailPage();

    // No duplicate top "Chat" link alongside Reviews · Seller
    const anchors = Array.from(container.querySelectorAll('a'));
    const chatAnchors = anchors.filter(
      (anchor) => anchor.getAttribute('href') === '#listing-chat' || anchor.textContent?.trim() === 'Chat'
    );
    expect(chatAnchors).toHaveLength(0);

    // Single "Ask Seller / Negotiate Price" button exists
    const buttons = Array.from(container.querySelectorAll('button'));
    const askSellerButtons = buttons.filter((btn) =>
      btn.textContent?.includes('Ask Seller / Negotiate Price')
    );
    expect(askSellerButtons).toHaveLength(1);

    const chatSection = container.querySelector('#listing-chat');
    expect(chatSection).not.toBeNull();
    expect(chatSection?.textContent).toContain('Message Abraham');
    expect(chatSection?.className).toContain('scroll-mt-24');

    const scrollSpy = vi.fn();
    if (chatSection) {
      chatSection.scrollIntoView = scrollSpy;
    }

    const chatTextarea = container.querySelector(
      '#chat-message-input-lst-polo-1'
    ) as HTMLTextAreaElement | null;
    expect(chatTextarea).not.toBeNull();
    const focusSpy = vi.spyOn(chatTextarea!, 'focus');

    await act(async () => {
      askSellerButtons[0].click();
    });

    expect(scrollSpy).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'start',
    });
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(chatTextarea);
  });

  it('respects prefers-reduced-motion when scrolling to Message Abraham', async () => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn(() => ({
        matches: true,
        media: '(prefers-reduced-motion: reduce)',
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    await renderDetailPage();

    const chatSection = container.querySelector('#listing-chat') as HTMLElement;
    const scrollSpy = vi.fn();
    chatSection.scrollIntoView = scrollSpy;

    const askButton = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Ask Seller / Negotiate Price')
    );
    expect(askButton).toBeDefined();

    await act(async () => {
      askButton!.click();
    });

    expect(scrollSpy).toHaveBeenCalledWith({
      behavior: 'auto',
      block: 'start',
    });
  });

  it('provides Ask Seller / Negotiate Price on reserved listings without duplicating top Chat links', async () => {
    sampleListingState.listing = {
      ...sampleListingState.listing,
      status: 'reserved',
    };

    await renderDetailPage();

    const askButtons = Array.from(container.querySelectorAll('button')).filter((btn) =>
      btn.textContent?.includes('Ask Seller / Negotiate Price')
    );
    expect(askButtons).toHaveLength(1);

    const chatTextarea = container.querySelector(
      '#chat-message-input-lst-polo-1'
    ) as HTMLTextAreaElement;
    expect(chatTextarea).not.toBeNull();

    await act(async () => {
      askButtons[0].click();
    });
    expect(document.activeElement).toBe(chatTextarea);
  });

  it('keeps Buyer chats shortcut for listing owner and includes generous mobile bottom padding', async () => {
    mockAuthState.user.uid = 'seller-abraham';

    await renderDetailPage();

    const main = container.querySelector('main');
    expect(main).not.toBeNull();
    expect(main?.className).toContain('pb-28');
    expect(main?.className).toContain('sm:pb-24');

    const buyerChatsBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Buyer chats')
    );
    expect(buyerChatsBtn).toBeDefined();

    const askSellerButtons = Array.from(container.querySelectorAll('button')).filter((btn) =>
      btn.textContent?.includes('Ask Seller / Negotiate Price')
    );
    expect(askSellerButtons).toHaveLength(0);
  });
});
