import { describe, expect, it } from 'vitest';
import { formatListingPrice } from '../../utils/listingPrice';

describe('exact compact public vehicle price', () => {
  it.each([
    [1250000, 'Ksh 1.25M'],
    [1299000, 'Ksh 1.299M'],
    [1300000, 'Ksh 1.3M'],
    [1200000, 'Ksh 1.2M'],
    [1000000, 'Ksh 1M'],
    [850000, 'Ksh 850K'],
    [850500, 'Ksh 850,500'],
    [1250450, 'Ksh 1,250,450'],
  ])('shows exact %s without rounding', (price, expected) => {
    expect(formatListingPrice(price as number)).toBe(expected);
  });
});
