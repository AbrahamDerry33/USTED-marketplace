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

describe('SpotlightBillboard rendering & fallback behavior', () => {
  it('renders boosted listings with Campus Spotlight header, GHS price, and pickup note', () => {
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const boosted = makeListing({
      id: 'lst-boosted',
      boostTier: '3d_campus',
      boostStatus: 'active',
      boostStartedAt: new Date(),
      boostExpiresAt: future,
    });

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SpotlightBillboard listings={[boosted]} />
      </MemoryRouter>
    );

    expect(html).toContain('data-spotlight-mode="boosted"');
    expect(html).toContain('Campus Spotlight');
    expect(html).toContain('Boosted');
    expect(html).toContain('Dell Latitude 7490 Laptop');
    expect(html).toContain('GHS 3,200.00');
    expect(html).toContain('Commonwealth Hall Porter Lodge');
    expect(html).toContain('spotlight-marquee-track');
    expect(html).toContain('spotlight-marquee-clone');
  });

  it('falls back to Featured on Campus recent listings when no boosted listings exist', () => {
    const recent = makeListing({
      id: 'lst-recent',
      title: 'Organic Chemistry Textbook 4th Ed',
      pricePesewas: 9500,
      category: 'textbooks',
      pickupNote: undefined,
    });

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SpotlightBillboard listings={[recent]} />
      </MemoryRouter>
    );

    expect(html).toContain('data-spotlight-mode="fallback"');
    expect(html).toContain('Featured on Campus');
    expect(html).toContain('Spotlight');
    expect(html).toContain('Organic Chemistry Textbook 4th Ed');
    expect(html).toContain('GHS 95.00');
    expect(html).toContain('Campus Meetup · Books');
  });

  it('renders clean invitation state instead of breaking when zero active listings exist', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SpotlightBillboard listings={[]} />
      </MemoryRouter>
    );

    expect(html).toContain('Featured on Campus');
    expect(html).toContain('Post &amp; Boost Listing');
  });
});
