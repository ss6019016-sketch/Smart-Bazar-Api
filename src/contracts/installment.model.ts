/** One installment option offered for a product (as returned by the API). */
export interface InstallmentPlan {
  /** Number of monthly installments after the advance, e.g. 9, 10, 11 or 12. */
  tenureMonths: number;
  /** Minimum amount paid on delivery (Rs). 0 means "No Advance". */
  advance: number;
  /** Monthly installment when paying the minimum advance (Rs). */
  monthly: number;
  /** Total payable over the plan: advance + monthly x tenure (Rs). */
  total: number;
  /** Highlight this plan in the UI ("Most popular"). */
  isPopular?: boolean;
}

/** A plan as chosen by the customer (may use a higher advance than the minimum). */
export interface SelectedInstallmentPlan {
  tenureMonths: number;
  advance: number;
  monthly: number;
  total: number;
}
