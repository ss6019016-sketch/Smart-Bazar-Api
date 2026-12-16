import { type AboutContent, type FaqGroup, type InfoPageContent, type InfoPageKey } from '../../src/contracts/index.js';

/**
 * Seed text for the editable content pages (Pages manager in the admin panel).
 * Placeholder content: replace with legally reviewed text before launch.
 */

export const SEED_ABOUT: AboutContent = {
  intro:
    'We make quality electronics affordable for every Pakistani home, with simple monthly installments and honest pricing.',
  story: [
    'Smart Bazar started with a simple idea: a family should not have to wait months to save for a refrigerator before summer, or a student for the laptop they need today. Banks ask for statements, cards and paperwork that many people simply do not have.',
    'So we built an installment store that only needs your CNIC and a short phone call. You choose the product, pick a plan that fits your budget, and we deliver it free to your door. You pay the advance on delivery and a fixed amount every month after that. No hidden charges, no surprises.',
    'Today we deliver mobiles, LED TVs, laptops and home appliances from the brands Pakistan trusts, all 100% genuine and backed by official warranty.',
  ],
  stats: [
    { value: '50,000+', label: 'Happy customers' },
    { value: '25+', label: 'Cities served' },
    { value: '80+', label: 'Products on installments' },
    { value: '4.8/5', label: 'Average rating' },
  ],
};

export const SEED_FAQS: FaqGroup[] = [
  {
    title: 'Installments',
    items: [
      {
        q: 'How do installments work at Smart Bazar?',
        a: 'Choose a product and a plan (9 to 12 months). You pay the advance when the product is delivered and then a fixed monthly installment. The total payable is shown before you order.',
      },
      {
        q: 'Do I need a bank account or credit card?',
        a: 'No. You can pay the advance in cash on delivery and pay monthly installments in cash, by bank transfer or through mobile wallets such as JazzCash and Easypaisa.',
      },
      {
        q: 'Can I pay a bigger advance to lower my monthly installment?',
        a: 'Yes. Use the installment calculator on any product page to raise the advance and see your new monthly amount instantly.',
      },
      {
        q: 'Can I pay off the remaining amount early?',
        a: 'Yes, you can settle the remaining balance at any time. Contact our team for the exact settlement amount.',
      },
    ],
  },
  {
    title: 'Verification',
    items: [
      {
        q: 'What documents do I need?',
        a: 'Only your valid CNIC. In some cases we may ask for a utility bill or a reference. There are no documentation charges.',
      },
      {
        q: 'How long does verification take?',
        a: 'Usually less than 2 working hours. Our team calls you, confirms your details and approves your plan on the same day.',
      },
    ],
  },
  {
    title: 'Delivery & returns',
    items: [
      {
        q: 'How long does delivery take?',
        a: 'Delivery takes 2 to 4 working days after approval in major cities, and up to 7 days elsewhere. Delivery is free.',
      },
      {
        q: 'Are the products genuine and under warranty?',
        a: 'Yes. All products are 100% original and come with the official brand or PTA warranty shown on the product page.',
      },
      {
        q: 'What if my product arrives damaged?',
        a: 'Check the product at delivery. If anything is wrong, tell the rider or contact us within 7 days and we will replace it under our refund policy.',
      },
    ],
  },
];

export const SEED_INFO_PAGES: Record<InfoPageKey, InfoPageContent> = {
  'verification-process': {
    title: 'Verification Process',
    intro:
      'Getting approved for an installment plan takes a few minutes. No bank account, credit card or documentation charges.',
    updated: '1 December 2026',
    sections: [
      {
        heading: 'Step 1: Place your order',
        paragraphs: [
          'Add a product to your cart, choose your tenure and advance, and submit your name, phone number and address.',
        ],
      },
      {
        heading: 'Step 2: Verification call',
        paragraphs: [
          'Within 2 working hours our team calls you to confirm your order and details. Keep your CNIC with you.',
        ],
      },
      {
        heading: 'Step 3: What we check',
        list: [
          'A valid CNIC in your name',
          'A working mobile number registered in your name or a family member’s name',
          'Your residential address for delivery',
          'In some cases, one reference (a relative or colleague)',
        ],
      },
      {
        heading: 'Step 4: Approval and delivery',
        paragraphs: [
          'Once approved, your order is dispatched. You pay the advance in cash when the product is delivered, and sign the installment agreement on the spot.',
        ],
      },
    ],
  },
  'delivery-policy': {
    title: 'Delivery Policy',
    intro: 'Free delivery across Pakistan, with installation for LED TVs and large appliances in major cities.',
    updated: '1 December 2026',
    sections: [
      {
        heading: 'Delivery time',
        list: [
          'Karachi, Lahore, Islamabad and Rawalpindi: 2 to 4 working days after approval',
          'Other cities: 4 to 7 working days after approval',
          'Remote areas may take longer; our team will confirm the date on the verification call',
        ],
      },
      {
        heading: 'Delivery charges',
        paragraphs: ['Delivery is free on all installment orders. There are no hidden handling charges.'],
      },
      {
        heading: 'At the time of delivery',
        paragraphs: [
          'Please check the product in front of the rider. Pay the advance only when you are satisfied that the product is correct and undamaged.',
        ],
      },
    ],
  },
  'terms-and-conditions': {
    title: 'Terms & Conditions',
    intro:
      'These terms apply to all purchases made on Smart Bazar. Please read them carefully before placing an order.',
    updated: '1 December 2026',
    sections: [
      {
        heading: 'Orders and approval',
        paragraphs: [
          'Placing an order is a request to purchase on installments. Every order is subject to verification and approval by Smart Bazar.',
        ],
      },
      {
        heading: 'Pricing and plans',
        list: [
          'Prices and installment plans shown on the website are in Pakistani Rupees and include all taxes',
          'The advance, monthly installment, tenure and total payable are confirmed before delivery',
          'Prices may change without notice, but confirmed orders keep their agreed plan',
        ],
      },
      {
        heading: 'Payments',
        paragraphs: [
          'Monthly installments are due on the same date each month. Late payments may result in a reminder call and, if continued, recovery as per the signed agreement.',
        ],
      },
      {
        heading: 'Ownership',
        paragraphs: [
          'Ownership of the product transfers to the customer once all installments have been paid in full.',
        ],
      },
    ],
  },
  'refund-policy': {
    title: 'Refund & Returns Policy',
    intro: 'We want you to be happy with every purchase. Here is how returns and replacements work.',
    updated: '1 December 2026',
    sections: [
      {
        heading: 'Damaged or wrong product',
        paragraphs: [
          'If you receive a damaged, defective or wrong product, tell the rider at delivery or contact us within 7 days. We will replace it at no cost.',
        ],
      },
      {
        heading: 'Change of mind',
        list: [
          'Unopened products can be returned within 7 days of delivery',
          'The advance is refunded after the product is inspected, minus any delivery cost',
          'Opened mobile phones and laptops can only be returned if faulty',
        ],
      },
      {
        heading: 'Warranty claims',
        paragraphs: [
          'Faults after 7 days are covered by the brand warranty. Our team will help you register the claim with the authorised service centre.',
        ],
      },
    ],
  },
  'privacy-policy': {
    title: 'Privacy Policy',
    intro: 'Your privacy matters to us. This policy explains what we collect and how we use it.',
    updated: '1 December 2026',
    sections: [
      {
        heading: 'Information we collect',
        list: [
          'Contact details: name, mobile number, email and delivery address',
          'Verification details: CNIC and references, only when you provide them',
          'Order history and installment payment records',
        ],
      },
      {
        heading: 'How we use it',
        paragraphs: [
          'We use your information to verify and deliver orders, collect installments, provide support and, with your consent, share offers.',
        ],
      },
      {
        heading: 'Sharing',
        paragraphs: ['We never sell your data. We share it only with delivery partners and when required by law.'],
      },
      {
        heading: 'Your choices',
        paragraphs: ['You can ask us to update or delete your information at any time by contacting our support team.'],
      },
    ],
  },
};
