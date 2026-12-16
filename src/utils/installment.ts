import { type InstallmentPlan, type SelectedInstallmentPlan } from '../contracts/index.js';

/** Tenures offered across the store (months). */
export const DEFAULT_TENURES: readonly number[] = [9, 10, 11, 12];

/** Step used by the advance slider (Rs). */
export const ADVANCE_STEP = 500;

/** The highest advance a customer may choose, as a share of the plan total. */
const MAX_ADVANCE_RATIO = 0.5;

const roundUpTo = (value: number, step: number): number => Math.ceil(value / step) * step;
const roundDownTo = (value: number, step: number): number => Math.floor(value / step) * step;

/** Markup rule: a base percent plus a percent per month of tenure (edited in Admin > Settings). */
export interface MarkupRule {
  basePercent: number;
  perMonthPercent: number;
}

export const DEFAULT_MARKUP: MarkupRule = { basePercent: 7, perMonthPercent: 1.5 };

/** Markup charged for paying over `tenureMonths` (0.25 = 25%). */
export const markupFor = (tenureMonths: number, rule: MarkupRule = DEFAULT_MARKUP): number =>
  (rule.basePercent + tenureMonths * rule.perMonthPercent) / 100;

/** Builds the plans for a product (mock data and the admin "auto-calculate" helper). */
export function buildInstallmentPlans(
  price: number,
  advance: number,
  tenures: readonly number[] = DEFAULT_TENURES,
  popularTenure = 12,
  rule: MarkupRule = DEFAULT_MARKUP,
): InstallmentPlan[] {
  return tenures.map((tenureMonths) => {
    const financed = price * (1 + markupFor(tenureMonths, rule)) - advance;
    const monthly = roundUpTo(financed / tenureMonths, 10);
    return {
      tenureMonths,
      advance,
      monthly,
      total: advance + monthly * tenureMonths,
      isPopular: tenureMonths === popularTenure,
    };
  });
}

/** The plan shown on product cards: the popular one, otherwise the lowest monthly. */
export function featuredPlan(plans: readonly InstallmentPlan[]): InstallmentPlan {
  return plans.find((plan) => plan.isPopular) ?? [...plans].sort((a, b) => a.monthly - b.monthly)[0];
}

export function maxAdvanceFor(plan: InstallmentPlan): number {
  return Math.max(plan.advance, roundDownTo(plan.total * MAX_ADVANCE_RATIO, ADVANCE_STEP));
}

/**
 * Re-spreads a plan for a custom advance: the total stays the same and a
 * bigger advance lowers the monthly installment.
 */
export function customizePlan(plan: InstallmentPlan, advance: number): SelectedInstallmentPlan {
  const safeAdvance = Math.min(Math.max(advance, plan.advance), maxAdvanceFor(plan));
  if (safeAdvance === plan.advance) {
    const { tenureMonths, monthly, total } = plan;
    return { tenureMonths, advance: plan.advance, monthly, total };
  }
  const monthly = roundUpTo((plan.total - safeAdvance) / plan.tenureMonths, 10);
  return {
    tenureMonths: plan.tenureMonths,
    advance: safeAdvance,
    monthly,
    total: safeAdvance + monthly * plan.tenureMonths,
  };
}

export function discountPercent(price: number, oldPrice?: number): number {
  if (!oldPrice || oldPrice <= price) {
    return 0;
  }
  return Math.round(((oldPrice - price) / oldPrice) * 100);
}
