import { type Product } from '../../../src/contracts/index.js';
import { FANS } from './fans.data.js';
import { KITCHEN_APPLIANCES } from './kitchen-appliances.data.js';
import { LAPTOPS } from './laptops.data.js';
import { LED_TVS } from './led-tvs.data.js';
import { MOBILES } from './mobiles.data.js';
import { REFRIGERATORS } from './refrigerators.data.js';
import { ROOM_COOLERS } from './room-coolers.data.js';
import { WASHING_MACHINES } from './washing-machines.data.js';

/** The full mock catalogue (the "products" table). */
export const MOCK_PRODUCTS: readonly Product[] = [
  ...MOBILES,
  ...LAPTOPS,
  ...LED_TVS,
  ...REFRIGERATORS,
  ...WASHING_MACHINES,
  ...KITCHEN_APPLIANCES,
  ...FANS,
  ...ROOM_COOLERS,
];
