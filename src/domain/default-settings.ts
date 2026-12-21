import { type SiteSettings } from '../contracts/index.js';

/** Default site settings (same as the Angular app). Seeded into SiteSetting "site"; edited in Admin > Settings. */
export const DEFAULT_SETTINGS: SiteSettings = {
  storeName: 'Smart Bazar',
  tagline: 'Electronics on easy monthly installments',
  logoUrl: '',
  faviconUrl: '',
  phoneDisplay: '0311-1234567',
  phoneSecondary: '021-34567890',
  whatsappNumber: '923111234567',
  email: 'support@smartbazar.pk',
  address: 'Office 12, Main Shahrah-e-Faisal, Karachi, Pakistan',
  hours: 'Mon to Sat, 10:00 am to 8:00 pm',
  social: {
    facebook: 'https://facebook.com/',
    instagram: 'https://instagram.com/',
    tiktok: 'https://tiktok.com/',
    youtube: 'https://youtube.com/',
  },
  showRatings: false,
  announcement: {
    // Off until there is a real offer to announce.
    enabled: false,
    text: 'Year End Mega Sale: Rs 0 advance on selected mobiles. Free delivery nationwide.',
  },
  deliveryCities: [
    'Karachi',
    'Lahore',
    'Islamabad',
    'Rawalpindi',
    'Faisalabad',
    'Multan',
    'Hyderabad',
    'Peshawar',
    'Quetta',
    'Sialkot',
    'Gujranwala',
    'Sukkur',
  ]
    .map((name) => ({ name, charge: 0 }))
    .concat({ name: 'Other', charge: 1000 }),
  defaultTenures: [9, 10, 11, 12],
  defaultAdvancePercent: 15,
  markup: { basePercent: 7, perMonthPercent: 1.5 },
  lateFee: { enabled: true, type: 'FIXED', value: 500, graceDays: 3, maxAmount: 0, charity: false },
  seo: {
    title: 'Smart Bazar | Electronics on Easy Monthly Installments in Pakistan',
    description:
      'Buy mobiles, laptops, LED TVs, refrigerators, washing machines and home appliances on easy monthly installments. ' +
      'Easy verification, no bank account or card required, fast delivery across Pakistan.',
  },
  whatsappTemplates: {
    ORDER_RECEIVED:
      'Assalam o Alaikum {name}! Thank you for ordering from {storeName}. Your order {orderNumber} has been received. ' +
      'Our team will call you shortly for verification. Track it here: {trackUrl}',
    VERIFICATION_CALL:
      'Assalam o Alaikum {name}, this is {storeName}. We tried to call you to verify order {orderNumber}. ' +
      'Please reply with a good time to call.',
    APPROVED:
      'Good news {name}! Your installment plan for order {orderNumber} is approved: {advance} advance and {monthly} per month. ' +
      'We will dispatch it soon.',
    DISPATCHED:
      '{name}, your order {orderNumber} is on the way. Please keep the advance of {advance} ready for the rider.',
    DELIVERED:
      '{name}, your order {orderNumber} has been delivered. Your first installment of {monthly} is due on {dueDate}. ' +
      'Thank you for choosing {storeName}!',
    PAYMENT_REMINDER:
      'Assalam o Alaikum {name}, a friendly reminder that your installment of {amount} for order {orderNumber} ' +
      'is due on {dueDate}. You can pay in cash, by bank transfer, JazzCash or Easypaisa.',
  },
};
