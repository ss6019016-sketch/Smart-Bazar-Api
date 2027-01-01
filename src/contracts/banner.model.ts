export const BANNER_PLACEMENTS = ['hero', 'category'] as const;
export type BannerPlacement = (typeof BANNER_PLACEMENTS)[number];

export interface BannerLink {
  /** Router path, e.g. ['/shop', 'mobiles']. */
  commands: string[];
  queryParams?: Record<string, string>;
}

export interface Banner {
  id: string;
  placement: BannerPlacement;
  /** For category banners: the category this banner sits above. */
  categorySlug?: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  link: BannerLink;
  image: string;
  /** Optional image for screens narrower than 768px. */
  imageMobile?: string;
  imageAlt: string;
  /** Intrinsic image size, required to avoid layout shift. */
  imageWidth: number;
  imageHeight: number;
}

/** Banner as managed in the admin panel. */
export interface AdminBanner extends Banner {
  isActive: boolean;
  sortOrder: number;
  /** ISO date-times; null = no limit. */
  startsAt: string | null;
  endsAt: string | null;
}

export type BannerInput = Omit<AdminBanner, 'id'>;

/** A time-boxed sale shown with a countdown on the home page. */
export interface SaleCampaign {
  id: string;
  title: string;
  subtitle: string;
  /** ISO date-time when the sale ends. */
  endsAt: string;
  /** Link for the "View all deals" action. */
  link: BannerLink;
  /** "Up to X% off" label; 0 hides it. */
  discountPercent?: number;
  bannerImage?: string;
  /** Optional uploaded campaign mark shown in the countdown and deal cards. */
  badgeImage?: string;
}

/** Deal campaign as managed in the admin panel. */
export interface AdminCampaign extends SaleCampaign {
  startsAt: string;
  discountPercent: number;
  /** Products shown in the deals section (also returned for `tag=mega-deal`). */
  productIds: string[];
  bannerImage: string;
  badgeImage: string;
  isActive: boolean;
}

export type CampaignInput = Omit<AdminCampaign, 'id' | 'link'>;
