import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { SpotlightBillboard } from '../../components/SpotlightBillboard';
import type { Listing } from '../../types/marketplace';

function makeListing(overrides: Partial<Listing> = {}): Listing {
  const now = new Date('2026-11-26T10:00:00.000Z');
  return {
    id: 'lst-sb-1',
    sellerId: 'seller-1',
    sellerName: 'Abena Mensah',
    title: 'Dell Latitude 7490 Laptop',
    description: 'Core i7, 16GB RAM, 512GB SSD in great condition.',
    pricePesewas: 320000,
    category: 'electronics',
    condition: 'good',
    images: ['https://firebasestorage.googleapis.com/v0/b/demo/o/laptop.jpg'],
    status: 'active',
    pickupNote: 'Commonwealth Hall Porter Lodge',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

describe('SpotlightBillboard deduplication, single-hero collapse & carousel behavior', () => {
  it('collapses into a single hero spotlight card without carousel when fewer than 3 boosted items exist', () => {
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const boosted = makeListing({
      id: 'lst-boosted-1',
      boostTier: '3d_campus',
      boostStatus: 'active',
      boostStartedAt: new Date(),
      boostExpiresAt: future,
    });
    const duplicate = { ...boosted };

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SpotlightBillboard listings={[boosted, duplicate]} />
      </MemoryRouter>
    );

    expect(html).toContain('data-spotlight-mode="boosted"');
    expect(html).toContain('data-spotlight-layout="single-hero"');
    expect(html).toContain('Campus Spotlight');
    expect(html).toContain('Boosted');
    expect(html).toContain('Dell Latitude 7490 Laptop');
    expect(html).toContain('GHS 3,200.00');
    expect(html).toContain('Commonwealth Hall Porter Lodge');
    expect(html).not.toContain('spotlight-marquee-clone');
    expect(html).not.toContain('Featured campus listings carousel');
    expect(countOccurrences(html, 'href="/listings/lst-boosted-1"')).toBe(1);
    expect(countOccurrences(html, '>Dell Latitude 7490 Laptop</h3>')).toBe(1);
  });

  it('collapses to a single hero card when 2 fallback items exist and hides carousel', () => {
    const item1 = makeListing({
      id: 'lst-recent-1',
      title: 'Organic Chemistry Textbook 4th Ed',
      pricePesewas: 9500,
      category: 'textbooks',
      pickupNote: undefined,
      createdAt: new Date('2026-11-27T10:00:00.000Z'),
    });
    const item2 = makeListing({
      id: 'lst-recent-2',
      title: 'Study Desk Lamp',
      pricePesewas: 6500,
      category: 'dorm_essentials',
      createdAt: new Date('2026-11-26T10:00:00.000Z'),
    });

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SpotlightBillboard listings={[item1, item2]} />
      </MemoryRouter>
    );

    expect(html).toContain('data-spotlight-mode="fallback"');
    expect(html).toContain('data-spotlight-layout="single-hero"');
    expect(html).toContain('Featured on Campus');
    expect(html).toContain('Spotlight');
    expect(html).toContain('Organic Chemistry Textbook 4th Ed');
    expect(html).toContain('GHS 95.00');
    expect(html).toContain('Campus Meetup · Books');
    expect(html).not.toContain('Study Desk Lamp');
    expect(html).not.toContain('Featured campus listings carousel');
  });

  it('renders deduplicated carousel where each active item appears only once when 3 or more items exist', () => {
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const items = [
      makeListing({
        id: 'b-1',
        title: 'MacBook Air M1',
        boostTier: '7d_feature',
        boostStatus: 'active',
        boostStartedAt: new Date('2026-12-01T10:00:00.000Z'),
        boostExpiresAt: future,
      }),
      makeListing({
        id: 'b-2',
        title: 'iPhone 13 Pro',
        boostTier: '3d_campus',
        boostStatus: 'active',
        boostStartedAt: new Date('2026-12-01T09:00:00.000Z'),
        boostExpiresAt: future,
      }),
      makeListing({
        id: 'b-3',
        title: 'Sony WH-1000XM4 Headphones',
        boostTier: '24h_spotlight',
        boostStatus: 'active',
        boostStartedAt: new Date('2026-12-01T08:00:00.000Z'),
        boostExpiresAt: future,
      }),
      // Duplicate entry should be ignored
      makeListing({
        id: 'b-1',
        title: 'MacBook Air M1',
        boostTier: '7d_feature',
        boostStatus: 'active',
        boostStartedAt: new Date('2026-12-01T10:00:00.000Z'),
        boostExpiresAt: future,
      }),
    ];

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SpotlightBillboard listings={items} />
      </MemoryRouter>
    );

    expect(html).toContain('data-spotlight-mode="boosted"');
    expect(html).toContain('data-spotlight-layout="carousel"');
    expect(html).toContain('Featured campus listings carousel');
    expect(html).not.toContain('spotlight-marquee-clone');
    expect(countOccurrences(html, 'href="/listings/b-1"')).toBe(1);
    expect(countOccurrences(html, 'href="/listings/b-2"')).toBe(1);
    expect(countOccurrences(html, 'href="/listings/b-3"')).toBe(1);
    expect(countOccurrences(html, '>MacBook Air M1</h3>')).toBe(1);
    expect(countOccurrences(html, '>iPhone 13 Pro</h3>')).toBe(1);
    expect(countOccurrences(html, '>Sony WH-1000XM4 Headphones</h3>')).toBe(1);
  });

  it('renders clean invitation state instead of breaking when zero active listings exist', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SpotlightBillboard listings={[]} />
      </MemoryRouter>
    );

    expect(html).toContain('data-spotlight-layout="empty"');
    expect(html).toContain('Featured on Campus');
    expect(html).toContain('Post &amp; Boost Listing');
  });
});
