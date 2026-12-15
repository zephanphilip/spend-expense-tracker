import type { BudgetProgress } from "@/lib/finance/budget";
import { formatMoney } from "@/lib/money";
import type { CurrencyCode } from "@/types";

import type { SpendingReport } from "./report";

export type InsightTone = "positive" | "neutral" | "warning";

export interface Insight {
  id: string;
  tone: InsightTone;
  title: string;
  /** The numbers behind it, in plain language. */
  detail: string;
  /** Higher sorts first. */
  priority: number;
  href?: string;
}

export interface BudgetCheck {
  /** "December 2026". */
  monthLabel: string;
  overall: BudgetProgress | null;
  categories: { categoryId: string; progress: BudgetProgress }[];
}

export interface InsightInput {
  currency: CurrencyCode;
  report: SpendingReport;
  /** In-sentence name of the period, e.g. "this month", "August 2025". */
  periodLabel: string;
  /** e.g. "same point last month", "previous 30 days". */
  previousLabel: string;
  /** False when the comparison is switched off. */
  compare: boolean;
  categoryName: (id: string) => string;
  /** Budget for a single-month view (null otherwise). */
  budget: BudgetCheck | null;
}

/** Thresholds are explicit so every insight can be explained. */
export const THRESHOLDS = {
  /** Total spending change worth mentioning. */
  spendingChange: 0.1,
  spendingChangeMinMinor: 50000, // ₹500
  /** Category change worth mentioning (absolute). */
  categoryChangeMinMinor: 50000,
} as const;

const pct = (r: number) => `${Math.round(Math.abs(r) * 100)}%`;

/** A short list of plain, verifiable observations — each one quotes the numbers it is based on. */
export function buildInsights({ currency, report, periodLabel, previousLabel, compare, categoryName, budget }: InsightInput): Insight[] {
  const m = (v: number) => formatMoney(v, currency);
  const out: Insight[] = [];
  const { current, spending } = report;
  if (current.total === 0 && (!compare || spending.previous === 0)) return out;

  // 1. Total spending vs the comparison period.
  if (compare && spending.ratio !== null && Math.abs(spending.ratio) >= THRESHOLDS.spendingChange && Math.abs(spending.delta) >= THRESHOLDS.spendingChangeMinMinor) {
    const up = spending.delta > 0;
    out.push({
      id: "spending-change",
      tone: up ? "warning" : "positive",
      title: `Spending ${up ? "up" : "down"} ${pct(spending.ratio)} vs ${previousLabel}`,
      detail: `${m(spending.current)} so far in ${periodLabel} against ${m(spending.previous)} — ${m(Math.abs(spending.delta))} ${up ? "more" : "less"}.`,
      priority: up ? 90 : 60,
    });
  }

  // 2. Biggest category.
  const top = report.categories.find((r) => r.key !== "__other__");
  if (top && current.total > 0) {
    out.push({
      id: "largest-category",
      tone: "neutral",
      title: `${categoryName(top.key)} is your biggest category`,
      detail: `${m(top.total)} — ${pct(top.share)} of the ${m(current.total)} you spent in ${periodLabel}.`,
      priority: 50,
    });
  }

  // 3. Category that changed the most vs the comparison period (by amount).
  if (compare) {
    const rows = report.categories.filter((r) => r.key !== "__other__");
    // Include categories that dropped to zero this period.
    for (const [key, prev] of Object.entries(report.previous.byCategory)) {
      if (!rows.some((r) => r.key === key) && prev > 0) rows.push({ key, total: 0, share: 0, previous: prev, change: { current: 0, previous: prev, delta: -prev, ratio: -1 } });
    }
    const rise = [...rows].sort((a, b) => b.change.delta - a.change.delta)[0];
    if (rise && rise.change.delta >= THRESHOLDS.categoryChangeMinMinor) {
      out.push({
        id: `category-up-${rise.key}`,
        tone: "warning",
        title: `${categoryName(rise.key)} up ${m(rise.change.delta)}`,
        detail: `${m(rise.total)} in ${periodLabel} vs ${m(rise.previous)} (${previousLabel}).`,
        priority: 80,
      });
    }
    const drop = [...rows].sort((a, b) => a.change.delta - b.change.delta)[0];
    if (drop && -drop.change.delta >= THRESHOLDS.categoryChangeMinMinor) {
      out.push({
        id: `category-down-${drop.key}`,
        tone: "positive",
        title: `${categoryName(drop.key)} down ${m(-drop.change.delta)}`,
        detail: `${m(drop.total)} in ${periodLabel} vs ${m(drop.previous)} (${previousLabel}).`,
        priority: 55,
      });
    }
  }

  // 4. Budget (single-month views).
  if (budget) {
    if (budget.overall?.state === "over") {
      out.push({
        id: "overall-over",
        tone: "warning",
        title: `Over your ${budget.monthLabel} budget by ${m(-budget.overall.remaining)}`,
        detail: `${m(budget.overall.spent)} spent of ${m(budget.overall.limit)} (${budget.overall.percent}%).`,
        priority: 95,
        href: "/budgets",
      });
    }
    for (const c of budget.categories.filter((x) => x.progress.state === "over").slice(0, 3)) {
      out.push({
        id: `over-budget-${c.categoryId}`,
        tone: "warning",
        title: `${categoryName(c.categoryId)} over budget by ${m(-c.progress.remaining)}`,
        detail: `${m(c.progress.spent)} spent against a ${m(c.progress.limit)} limit in ${budget.monthLabel} (${c.progress.percent}%).`,
        priority: 85,
        href: "/budgets",
      });
    }
  }

  return out.sort((a, b) => b.priority - a.priority);
}
