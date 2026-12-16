import { type Category } from '../../src/contracts/index.js';
import { MOCK_PRODUCTS } from './products/index.js';

const productsOf = (slug: string) => MOCK_PRODUCTS.filter((p) => p.categorySlug === slug);

type CategorySeed = Omit<Category, 'id' | 'image' | 'productCount' | 'priceRange' | 'sortOrder'>;

const SEEDS: CategorySeed[] = [
  {
    slug: 'mobiles',
    name: 'Mobile Phones',
    shortName: 'Mobiles',
    description:
      'Latest PTA approved smartphones from Samsung, Infinix, Tecno, Xiaomi, Vivo and Oppo on easy installments.',
    featuredBrands: ['Samsung', 'Infinix', 'Tecno', 'Xiaomi', 'Vivo', 'Oppo'],
    isHot: true,
  },
  {
    slug: 'laptops',
    name: 'Laptops',
    shortName: 'Laptops',
    description: 'Laptops for students, professionals and gamers from HP, Dell, Lenovo, Asus, Acer and Apple.',
    featuredBrands: ['HP', 'Dell', 'Lenovo', 'Asus', 'Acer', 'Apple'],
  },
  {
    slug: 'led-tvs',
    name: 'LED TVs',
    shortName: 'LED TVs',
    description: 'Smart, 4K and QLED televisions from Samsung, TCL, Haier, Sony and more on monthly installments.',
    featuredBrands: ['Samsung', 'TCL', 'Haier', 'Sony', 'Hisense', 'Ecostar'],
  },
  {
    slug: 'refrigerators',
    name: 'Refrigerators',
    shortName: 'Refrigerators',
    description: 'Inverter and glass door refrigerators from Dawlance, Haier, PEL, Orient and Samsung.',
    featuredBrands: ['Dawlance', 'Haier', 'PEL', 'Orient', 'Gree', 'Samsung'],
  },
  {
    slug: 'washing-machines',
    name: 'Washing Machines',
    shortName: 'Washing Machines',
    description: 'Twin tub, top load and front load washing machines from Haier, Dawlance, Super Asia and Samsung.',
    featuredBrands: ['Haier', 'Dawlance', 'Super Asia', 'Kenwood', 'Boss', 'Samsung'],
  },
  {
    slug: 'kitchen-appliances',
    name: 'Kitchen Appliances',
    shortName: 'Kitchen',
    description: 'Air fryers, microwaves, blenders, ovens and more from Anex, West Point, Dawlance and Philips.',
    featuredBrands: ['Anex', 'West Point', 'Dawlance', 'Haier', 'Philips', 'Kenwood'],
  },
  {
    slug: 'fans',
    name: 'Fans',
    shortName: 'Fans',
    description: 'Ceiling, pedestal, bracket and energy-saving inverter fans from GFC, Pak Fan, Royal and Younas.',
    featuredBrands: ['GFC', 'Pak Fan', 'Royal Fan', 'Younas', 'Super Asia', 'Millat'],
  },
  {
    slug: 'room-coolers',
    name: 'Room Coolers',
    shortName: 'Room Coolers',
    description: 'Air coolers and inverter room coolers from Super Asia, Boss, GFC and Gree for the hot summer.',
    featuredBrands: ['Super Asia', 'Boss', 'GFC', 'Gree', 'Pak Fan', 'Royal Fan'],
  },
];

export const MOCK_CATEGORIES: readonly Category[] = SEEDS.map((seed, index) => {
  const prices = productsOf(seed.slug).map((p) => p.price);
  return {
    ...seed,
    id: `cat-${index + 1}`,
    image: `assets/images/categories/${seed.slug}.svg`,
    productCount: prices.length,
    priceRange: { min: Math.min(...prices), max: Math.max(...prices) },
    sortOrder: index + 1,
  };
});
