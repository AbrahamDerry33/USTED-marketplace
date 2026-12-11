// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Listing } from '../../types/marketplace';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const authState = vi.hoisted(() => ({
  user: {
    uid: 'student-1',
    displayName: 'Kwame Boateng',
    email: 'kwame@st.usted.edu.gh',
    emailVerified: true,
  },
  profile: {
    uid: 'student-1',
    displayName: 'Kwame Boateng',
    role: 'student' as const,
    verifiedStudent: true,
    banned: false,
    createdAt: new Date('2026-01-10T10:00:00Z'),
  },
  isVerified: true,
  loading: false,
  signOut: vi.fn(async () => {}),
}));

const sampleListings: Listing[] = [
  {
    id: 'lst-1',
    sellerId: 'seller-1',
    sellerName: 'Abena Mensah',
    sellerVerifiedStudent: true,
    title: 'organic chemistry textbook',
    description: 'Clean fourth edition textbook with zero highlights.',
    pricePesewas: 9500,
    category: 'textbooks',
    condition: 'like_new',
    images: ['https://cdn.example.com/chem.jpg'],
    status: 'active',
    pickupNote: 'USTED Library',
    createdAt: new Date('2026-12-08T10:00:00Z'),
    updatedAt: new Date('2026-12-08T10:00:00Z'),
  },
  {
    id: 'lst-2',
    sellerId: 'seller-2',
    sellerName: 'Kofi Owusu',
    sellerVerifiedStudent: false,
    title: 'hp elitebook 840 laptop',
    description: '16GB RAM, 512GB SSD, great battery for CS coursework.',
    pricePesewas: 320000,
    category: 'electronics',
    condition: 'good',
    images: ['https://cdn.example.com/laptop.jpg'],
    status: 'active',
    pickupNote: 'Commonwealth Hall Hostel',
    createdAt: new Date('2026-12-09T10:00:00Z'),
    updatedAt: new Date('2026-12-09T10:00:00Z'),
  },
  {
    id: 'lst-3',
    sellerId: 'seller-3',
    sellerName: 'Ama Serwaa',
    sellerVerifiedStudent: true,
    title: 'study desk lamp',
    description: 'Rechargeable warm LED study lamp for dorm desks.',
    pricePesewas: 4500,
    category: 'dorm_essentials',
    condition: 'new',
    images: ['https://cdn.example.com/lamp.jpg'],
    status: 'active',
    pickupNote: 'Opoku Ware Hall',
    createdAt: new Date('2026-12-07T10:00:00Z'),
    updatedAt: new Date('2026-12-07T10:00:00Z'),
  },
];

const toggleFavoriteSpy = vi.fn(async () => {});

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => authState,
}));

vi.mock('../../context/SavedItemsContext', () => ({
  useSavedItems: () => ({
    savedCount: 1,
    favoriteIds: new Set(['lst-1']),
    favoritesError: '',
    isFavorite: (id: string) => id === 'lst-1',
    isPending: () => false,
    toggleFavorite: toggleFavoriteSpy,
  }),
}));

vi.mock('../../hooks/useFavorites', () => ({
  useFavorites: () => ({
    favoriteIds: new Set(['lst-1']),
    favoritesError: '',
    isFavorite: (id: string) => id === 'lst-1',
    isPending: () => false,
    toggleFavorite: toggleFavoriteSpy,
  }),
}));

vi.mock('../../services/listingsService', () => ({
  subscribeActiveListings: (onData: (items: Listing[]) => void) => {
    onData(sampleListings);
    return () => {};
  },
  recordSpotlightImpression: vi.fn(async () => {}),
  recordSpotlightClick: vi.fn(async () => {}),
}));

vi.mock('../../services/notificationsService', () => ({
  subscribeUserNotifications: (_uid: string, onData: (items: unknown[]) => void) => {
    onData([]);
    return () => {};
  },
  markNotificationAsRead: vi.fn(async () => {}),
  markAllNotificationsAsRead: vi.fn(async () => {}),
}));

vi.mock('../../services/usersService', () => ({
  getUserPublicProfile: vi.fn(async () => null),
}));

import { Navbar } from '../../components/Navbar';
import { BrowsePage, QUICK_CATEGORY_OPTIONS } from '../../pages/BrowsePage';

describe('Campus Market Home Page redesign', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  function renderHome(initialEntry = '/') {
    return act(async () => {
      root.render(
        <MemoryRouter initialEntries={[initialEntry]}>
          <Navbar />
          <Routes>
            <Route path="/" element={<BrowsePage />} />
            <Route path="/sell" element={<div>Sell Page</div>} />
          </Routes>
        </MemoryRouter>
      );
    });
  }

  it('renders sticky navbar, compact hero, 7 category pills, 4-col grid cards, and 3-col safety strip without console warnings', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await renderHome('/');

    const text = container.textContent ?? '';

    // 1. Sticky Top Nav
    expect(text).toContain('Campus Market');
    expect(text).toContain('Sell an Item');
    expect(text).toContain('Kwame');
    const searchInput = container.querySelector('#navbar-search-desktop') as HTMLInputElement;
    expect(searchInput).not.toBeNull();
    expect(searchInput.placeholder).toBe('Search textbooks, electronics, hostels, or services...');
    expect(container.querySelector('button[aria-label*="Messages and notifications"]')).not.toBeNull();

    // 2. Compact Hero Banner
    expect(text).toContain('Buy, Sell & Trade Safely on Campus');
    expect(text).toContain(
      'Verified student marketplace for textbooks, gadgets, dorm essentials, and campus services.'
    );
    expect(text).toContain('Browse Listings');
    expect(text).toContain('Post an Item');
    const heroImg = container.querySelector(
      'section[aria-label="Campus Market hero banner"] img'
    ) as HTMLImageElement | null;
    expect(heroImg).not.toBeNull();
    expect(heroImg?.getAttribute('src')).toBe(
      '/src/assets/images/ghana_campus_meetup_hero_1796966388739.jpg'
    );
    expect(heroImg?.parentElement?.className).toContain('aspect-[4/3]');
    expect(heroImg?.parentElement?.className).toContain('lg:aspect-video');

    // 3. Quick Category Filter Bar
    for (const option of QUICK_CATEGORY_OPTIONS) {
      expect(text).toContain(option.label);
    }

    // 4. Featured & New Arrivals Grid cards
    expect(text).toContain('Featured & New Arrivals');
    expect(text).toContain('Latest');
    expect(text).toContain('Price: Low to High');
    expect(text).toContain('Organic Chemistry Textbook');
    expect(text).toContain('GH₵ 95.00');
    expect(text).toContain('Like New');
    expect(text).toContain('USTED Library');
    expect(text).toContain('Used · Good');
    expect(text).toContain('Commonwealth Hall Hostel');

    // 5. Campus Safety & Trust Strip
    expect(text).toContain('Verified Student Accounts');
    expect(text).toContain('Safe On-Campus Meetups');
    expect(text).toContain('Direct In-App Chat');

    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('filters by quick category pill, navbar search (including hall/hostel), sort toggle, and toggles wishlist heart', async () => {
    await renderHome('/');

    // Click Dorm & Furniture pill
    const dormPill = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.trim() === 'Dorm & Furniture'
    ) as HTMLButtonElement;
    await act(async () => {
      dormPill.click();
    });

    expect(container.textContent).toContain('Study Desk Lamp');
    expect(container.textContent).not.toContain('Hp Elitebook 840 Laptop');

    // Click All pill
    const allPill = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.trim() === 'All'
    ) as HTMLButtonElement;
    await act(async () => {
      allPill.click();
    });
    expect(container.textContent).toContain('Hp Elitebook 840 Laptop');

    // Toggle Price: Low to High
    const priceAscBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.trim() === 'Price: Low to High'
    ) as HTMLButtonElement;
    await act(async () => {
      priceAscBtn.click();
    });

    const cardHeadings = Array.from(container.querySelectorAll('article h3')).map((h) => h.textContent);
    expect(cardHeadings).toEqual([
      'Study Desk Lamp',
      'Organic Chemistry Textbook',
      'Hp Elitebook 840 Laptop',
    ]);
    expect(cardHeadings[0]).toBe('Study Desk Lamp');
    expect(cardHeadings[1]).toBe('Organic Chemistry Textbook');

    // Toggle wishlist heart on first card
    const saveHeartBtn = container.querySelector(
      'button[aria-label*="Save Study Desk Lamp to wishlist"]'
    ) as HTMLButtonElement;
    expect(saveHeartBtn).not.toBeNull();
    await act(async () => {
      saveHeartBtn.click();
    });
    expect(toggleFavoriteSpy).toHaveBeenCalledTimes(1);

    // Search by hostel/hall location via centered navbar search input
    const searchInput = container.querySelector('#navbar-search-desktop') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(searchInput, 'hostel');
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const filteredHeadings = Array.from(container.querySelectorAll('article h3')).map(
      (h) => h.textContent
    );
    expect(filteredHeadings).toHaveLength(1);
    expect(container.textContent).toContain('Commonwealth Hall Hostel');
  });
});
