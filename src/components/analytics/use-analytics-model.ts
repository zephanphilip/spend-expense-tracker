"use client";

import { format } from "date-fns";
import { useMemo } from "react";

import { type AnalyticsFilters, hasFilters } from "@/lib/analytics/dataset";
import { type BudgetCheck, buildInsights } from "@/lib/analytics/insights";
import type { DayPoint } from "@/lib/analytics/metrics";
import type { ResolvedPeriod } from "@/lib/analytics/period";
import { buildReport } from "@/lib/analytics/report";
import { budgetProgress, effectiveBudget } from "@/lib/finance/budget";
import { formatMonth, monthKey } from "@/lib/months";
import type { Budget } from "@/types";
import { useSession } from "@/providers/auth-provider";
import { useCategories } from "@/providers/categories-provider";
import { useFinance } from "@/providers/finance-provider";

import type { TrendPoint } from "./charts";
import { useAnalytics } from "./use-analytics";

/** Groups daily points into buckets (week/month) keeping order, for trend charts. */
function bucket(days: readonly DayPoint[], keyOf: (d: Date) => string, labelOf: (d: Date) => string, titleOf: (d: Date) => string) {
  const out: { key: string; label: string; title: string; total: number }[] = [];
  for (const d of days) {
    const key = keyOf(d.date);
    const last = out.at(-1);
    if (last?.key === key) last.total += d.total;
    else out.push({ key, label: labelOf(d.date), title: titleOf(d.date), total: d.total });
  }
  return out;
}

export type TrendGranularity = "day" | "week" | "month";

/** Groupings that make sense for a span of `days` days (≤ ~150 bars, ≥ 2 buckets). */
export function granularitiesFor(days: number): TrendGranularity[] {
  const out: TrendGranularity[] = [];
  if (days <= 92) out.push("day");
  if (days >= 14) out.push("week");
  if (days >= 45) out.push("month");
  return out.length ? out : ["day"];
}

export function autoGranularity(days: number): TrendGranularity {
  return days <= 62 ? "day" : days <= 190 ? "week" : "month";
}

export function trendPoints(cur: DayPoint[], prev: DayPoint[], granularity: TrendGranularity = autoGranularity(cur.length)): { points: TrendPoint[]; granularity: TrendGranularity } {
  const group = (days: DayPoint[]) =>
    granularity === "day"
      ? days.map((d) => ({ key: d.key, label: format(d.date, "d"), title: format(d.date, "EEE d MMM"), total: d.total }))
      : granularity === "week"
        ? bucket(days, (d) => format(d, "RRRR-II"), (d) => format(d, "d MMM"), (d) => `Week of ${format(d, "d MMM")}`)
        : bucket(days, (d) => format(d, "yyyy-MM"), (d) => format(d, "MMM"), (d) => format(d, "MMMM yyyy"));
  const c = group(cur);
  const p = group(prev);
  return { granularity, points: c.map((x, i) => ({ key: x.key, label: x.label, title: x.title, current: x.total, previous: p[i]?.total })) };
}

/**
 * Budget vs actual for a single calendar month (the only period a monthly budget describes),
 * using the same shared budget maths as the Budgets screen. Null for other periods or filtered views.
 */
export function budgetCheck(period: ResolvedPeriod, budgets: readonly Budget[], byCategory: Record<string, number>, total: number): BudgetCheck | null {
  if (!period.preset.startsWith("month:")) return null;
  const month = monthKey(period.from);
  const budget = effectiveBudget(budgets, month)?.budget;
  if (!budget) return null;
  const categories = Object.entries(budget.categories ?? {})
    .filter(([, limit]) => limit > 0)
    .map(([categoryId, limit]) => ({ categoryId, progress: budgetProgress(limit, byCategory[categoryId] ?? 0) }))
    .sort((a, b) => b.progress.ratio - a.progress.ratio);
  const overall = budget.overall ? budgetProgress(budget.overall, total) : null;
  if (!overall && !categories.length) return null;
  return { monthLabel: formatMonth(month), overall, categories };
}

export function useAnalyticsModel(period: ResolvedPeriod, filters: AnalyticsFilters, compare: boolean) {
  const { currency } = useSession();
  const data = useAnalytics(period);
  const finance = useFinance();
  const { getCategory } = useCategories();

  const model = useMemo(() => {
    const report = buildReport(data.expenses, period, filters);
    const filtered = hasFilters(filters);
    const budget = filtered ? null : budgetCheck(period, finance.budgets.data ?? [], report.current.byCategory, report.current.total);
    const insights = buildInsights({
      currency,
      report,
      periodLabel: period.phrase,
      previousLabel: period.previous.label,
      compare,
      categoryName: (id) => getCategory(id).name,
      budget,
    });
    return { ...report, filtered, budget, insights };
  }, [data.expenses, period, filters, compare, finance.budgets.data, getCategory, currency]);

  return { ...data, model };
}
