import { describe, expect, it } from 'vitest';
import { campaignProductOffers } from '../src/modules/catalog/deals.js';

describe('campaign product offers', () => {
  it('includes products from every active campaign and prefers the first campaign on overlap', () => {
    const offers = campaignProductOffers([
      { badgeImage: 'early-sale.png', discountPercent: 20, products: [{ id: 'shared' }, { id: 'first' }] },
      { badgeImage: 'later-sale.png', discountPercent: 40, products: [{ id: 'second' }, { id: 'shared' }] },
    ]);

    expect([...offers.keys()]).toEqual(['shared', 'first', 'second']);
    expect(offers.get('shared')).toEqual({ badgeImage: 'early-sale.png', discountPercent: 20 });
    expect(offers.get('second')).toEqual({ badgeImage: 'later-sale.png', discountPercent: 40 });
  });
});
