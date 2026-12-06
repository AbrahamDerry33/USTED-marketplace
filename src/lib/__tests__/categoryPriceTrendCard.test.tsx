import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../services/listingsService', () => ({
  getCategoryListingsLast30Days: vi.fn(async () => []),
}));

import { CategoryPriceTrendCard } from '../../components/CategoryPriceTrendCard';
import type { Listing } from '../../types/marketplace';

function makeRecentClothingListing(
  id: string,
  pricePesewas: number,
  daysAgo: number
): Listing {
  const created = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return {
    id,
    sellerId: 'seller-1',
    sellerName: 'Abraham Derry',
    title: 'Polo Shirt',
    description: 'Clean cotton polo shirt worn once.',
    pricePesewas,
    category: 'clothing',
    condition: 'good',
    images: ['https://example.com/polo.jpg'],
    status: 'active',
    createdAt: created,
    updatedAt: created,
  };
}

describe('CategoryPriceTrendCard threshold behavior', () => {
  it('shows comparison unlock notice and hides average/chart when fewer than 3 listings exist', () => {
    const oneListingHtml = renderToStaticMarkup(
      <CategoryPriceTrendCard
        category="clothing"
        currentListingId="lst-1"
        currentPricePesewas={23300}
        initialListings={[makeRecentClothingListing('lst-1', 23300, 1)]}
      />
    );

    expect(oneListingHtml).toContain('data-trend-state="insufficient"');
    expect(oneListingHtml).toContain(
      'Category price comparisons unlock once more listings are added'
    );
    expect(oneListingHtml).toContain('currently 1 active listing');
    expect(oneListingHtml).not.toContain('30d Category Avg');
    expect(oneListingHtml).not.toContain('role="img"');

    const twoListingsHtml = renderToStaticMarkup(
      <CategoryPriceTrendCard
        category="clothing"
        currentListingId="lst-1"
        currentPricePesewas={23300}
        initialListings={[
          makeRecentClothingListing('lst-1', 23300, 1),
          makeRecentClothingListing('lst-2', 18000, 3),
        ]}
      />
    );

    expect(twoListingsHtml).toContain('data-trend-state="insufficient"');
    expect(twoListingsHtml).toContain('currently 2 active listings');
    expect(twoListingsHtml).not.toContain('30d Category Avg');
    expect(twoListingsHtml).not.toContain('role="img"');
  });

  it('renders 30d Category Avg and D3 trend chart when 3 or more recent listings exist', () => {
    const sufficientHtml = renderToStaticMarkup(
      <CategoryPriceTrendCard
        category="clothing"
        currentListingId="lst-1"
        currentPricePesewas={23300}
        initialListings={[
          makeRecentClothingListing('lst-1', 23300, 1),
          makeRecentClothingListing('lst-2', 18000, 3),
          makeRecentClothingListing('lst-3', 20000, 5),
        ]}
      />
    );

    expect(sufficientHtml).not.toContain('data-trend-state="insufficient"');
    expect(sufficientHtml).toContain('30d Category Avg');
    expect(sufficientHtml).toContain('role="img"');
    expect(sufficientHtml).toContain('Category daily avg');
  });
});
