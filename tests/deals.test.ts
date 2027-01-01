import { describe, expect, it } from 'vitest';
import { campaignProductBadges } from '../src/modules/catalog/deals.js';

describe('campaign product badges', () => {
  it('includes products from every active campaign and prefers the first campaign on overlap', () => {
    const badges = campaignProductBadges([
      { badgeImage: 'early-sale.png', products: [{ id: 'shared' }, { id: 'first' }] },
      { badgeImage: 'later-sale.png', products: [{ id: 'second' }, { id: 'shared' }] },
    ]);

    expect([...badges.keys()]).toEqual(['shared', 'first', 'second']);
    expect(badges.get('shared')).toBe('early-sale.png');
    expect(badges.get('second')).toBe('later-sale.png');
  });
});
