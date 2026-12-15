import { isAfter, isBefore } from "date-fns";

import { dayKey } from "@/lib/dates";
import { NO_ACCOUNT, type Counter } from "@/lib/stats/monthly";
import type { Expense, PaymentMethod } from "@/types";

import type { Span } from "./period";

export interface AnalyticsFilters {
  categoryIds: string[];
  accountIds: string[];
  paymentMethods: PaymentMethod[];
}

export const NO_FILTERS: AnalyticsFilters = { categoryIds: [], accountIds: [], paymentMethods: [] };

export const hasFilters = (f: AnalyticsFilters) => f.categoryIds.length + f.accountIds.length + f.paymentMethods.length > 0;

/** Spending in a span, in the same shape whether built from aggregates or raw expenses. */
export interface SpendData {
  total: number;
  count: number;
  byCategory: Counter;
  byPaymentMethod: Counter;
  byAccount: Counter;
  /** "yyyy-MM-dd" → total. */
  daily: Counter;
}

export const emptySpend = (): SpendData => ({ total: 0, count: 0, byCategory: {}, byPaymentMethod: {}, byAccount: {}, daily: {} });

const add = (c: Counter, k: string, v: number) => {
  c[k] = (c[k] ?? 0) + v;
};

export function matchesFilters(e: Pick<Expense, "categoryId" | "accountId" | "paymentMethod">, f: AnalyticsFilters): boolean {
  return (
    (f.categoryIds.length === 0 || f.categoryIds.includes(e.categoryId)) &&
    (f.accountIds.length === 0 || f.accountIds.includes(e.accountId ?? NO_ACCOUNT)) &&
    (f.paymentMethods.length === 0 || f.paymentMethods.includes(e.paymentMethod))
  );
}

/** Spending in a span, straight from the expense records (the source of truth). */
export function spendFromExpenses(expenses: readonly Expense[], span: Span, filters: AnalyticsFilters = NO_FILTERS): SpendData {
  const out = emptySpend();
  for (const e of expenses) {
    if (isBefore(e.occurredAt, span.from) || isAfter(e.occurredAt, span.to)) continue;
    if (!matchesFilters(e, filters)) continue;
    out.total += e.amount;
    out.count += 1;
    add(out.byCategory, e.categoryId, e.amount);
    add(out.byPaymentMethod, e.paymentMethod, e.amount);
    add(out.byAccount, e.accountId ?? NO_ACCOUNT, e.amount);
    add(out.daily, dayKey(e.occurredAt), e.amount);
  }
  return out;
}
