import { differenceInCalendarDays, endOfMonth, format, isAfter, isBefore } from "date-fns";

import { monthKey, monthsBetween, shiftMonth } from "@/lib/months";
import type { Expense, MonthKey } from "@/types";

import { type AnalyticsFilters, matchesFilters, NO_FILTERS, type SpendData, spendFromExpenses } from "./dataset";
import { breakdown, type BreakdownRow, type Change, change, dailySeries, type DayPoint } from "./metrics";
import type { ResolvedPeriod, Span } from "./period";

/** Months shown in the "Spending by month" chart. */
export const MONTH_WINDOW = 12;

/** The 12 months ending with the period's last month (never past the current month). */
export function monthWindow(period: Pick<ResolvedPeriod, "to">, now: Date = new Date()): MonthKey[] {
  const end = [monthKey(period.to), monthKey(now)].sort()[0];
  return monthsBetween(shiftMonth(end, -(MONTH_WINDOW - 1)), end);
}

/** Everything the analytics page needs to read, as one span: the period, its comparison and the month window. */
export function loadSpan(period: ResolvedPeriod, now: Date = new Date()): Span {
  const months = monthWindow(period, now);
  const windowFrom = new Date(`${months[0]}-01T00:00:00`);
  const windowTo = endOfMonth(new Date(`${months.at(-1)}-01T00:00:00`));
  const from = [period.previous.from, period.from, windowFrom].reduce((a, b) => (isBefore(b, a) ? b : a));
  const to = [period.to, windowTo].reduce((a, b) => (isAfter(b, a) ? b : a));
  return { from, to };
}

export interface MonthTotal {
  month: MonthKey;
  label: string;
  title: string;
  total: number;
  count: number;
  /** The month has finished (only complete months go into the average). */
  complete: boolean;
}

export interface SpendingReport {
  /** Everything dated inside the period (matches the Home screen and the Expenses list). */
  current: SpendData;
  /** The comparison period (for an in-progress period: the same point of the previous one). */
  previous: SpendData;
  /** Spent from the period start through today — what the comparison and the daily average use. */
  toDate: number;
  /** Part of the total dated after today (planned/future-dated entries). */
  later: number;
  /** toDate vs the comparison period. */
  spending: Change;
  /** Days shown in the trend: through today, or the whole period when it has future-dated entries. */
  days: DayPoint[];
  prevDays: DayPoint[];
  /** toDate ÷ elapsed days (whole currency units). */
  avgPerDay: number;
  /** previous total ÷ its days (whole currency units). */
  prevAvgPerDay: number;
  /** total ÷ number of expenses, or null without expenses. */
  avgPerExpense: number | null;
  categories: BreakdownRow[];
  methods: BreakdownRow[];
  /** The largest expenses in the period, biggest first. */
  top: Expense[];
  /** Every expense in the period (filters applied), newest first. */
  items: Expense[];
  months: MonthTotal[];
  /** Average of the complete months since the first month with any spending, or null if none. */
  monthAverage: { amount: number; months: number } | null;
}

/** Averages are shown in whole currency units. */
const whole = (minor: number) => Math.round(minor / 100) * 100;

const daysIn = (span: Span) => Math.max(differenceInCalendarDays(span.to, span.from) + 1, 1);

/**
 * Builds the analytics report from individual expense records only — no stored aggregates —
 * so every number on the page adds up and matches the expense list.
 */
export function buildReport(
  expenses: readonly Expense[],
  period: ResolvedPeriod,
  filters: AnalyticsFilters = NO_FILTERS,
  now: Date = new Date(),
): SpendingReport {
  const current = spendFromExpenses(expenses, period, filters);
  const previous = spendFromExpenses(expenses, period.previous, filters);
  const elapsed = spendFromExpenses(expenses, { from: period.from, to: period.elapsedTo }, filters);
  const later = current.total - elapsed.total;

  const days = dailySeries(current, { from: period.from, to: later > 0 ? period.to : period.elapsedTo });
  const prevDays = dailySeries(previous, period.previous);

  const inPeriod = expenses.filter((e) => !isBefore(e.occurredAt, period.from) && !isAfter(e.occurredAt, period.to) && matchesFilters(e, filters));
  const items = [...inPeriod].sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
  const top = [...inPeriod].sort((a, b) => b.amount - a.amount || b.occurredAt.getTime() - a.occurredAt.getTime()).slice(0, 5);

  const currentMonth = monthKey(now);
  const byMonth = new Map<MonthKey, { total: number; count: number }>();
  for (const e of expenses) {
    if (!matchesFilters(e, filters)) continue;
    const m = monthKey(e.occurredAt);
    const entry = byMonth.get(m) ?? { total: 0, count: 0 };
    entry.total += e.amount;
    entry.count += 1;
    byMonth.set(m, entry);
  }
  const months = monthWindow(period, now).map((month) => {
    const d = new Date(`${month}-01T00:00:00`);
    const entry = byMonth.get(month);
    return { month, label: format(d, "MMM"), title: format(d, "MMMM yyyy"), total: entry?.total ?? 0, count: entry?.count ?? 0, complete: month < currentMonth };
  });
  const firstActive = months.findIndex((m) => m.count > 0);
  const averaged = firstActive < 0 ? [] : months.slice(firstActive).filter((m) => m.complete);
  const monthAverage = averaged.length ? { amount: whole(averaged.reduce((s, m) => s + m.total, 0) / averaged.length), months: averaged.length } : null;

  return {
    current,
    previous,
    toDate: elapsed.total,
    later,
    spending: change(elapsed.total, previous.total),
    days,
    prevDays,
    avgPerDay: whole(elapsed.total / period.elapsedDays),
    prevAvgPerDay: whole(previous.total / daysIn(period.previous)),
    avgPerExpense: current.count ? whole(current.total / current.count) : null,
    categories: breakdown(current.byCategory, previous.byCategory, 6),
    methods: breakdown(current.byPaymentMethod, previous.byPaymentMethod, 6),
    top,
    items,
    months,
    monthAverage,
  };
}

export const EXPENSE_SORTS = ["newest", "oldest", "highest", "lowest"] as const;
export type ExpenseSort = (typeof EXPENSE_SORTS)[number];
export const EXPENSE_SORT_LABELS: Record<ExpenseSort, string> = { newest: "Newest", oldest: "Oldest", highest: "Highest", lowest: "Lowest" };

/** Sorts by date or by amount; ties fall back to the other key so the order is stable. */
export function sortExpenses(expenses: readonly Expense[], sort: ExpenseSort): Expense[] {
  const byDate = (a: Expense, b: Expense) => a.occurredAt.getTime() - b.occurredAt.getTime();
  const byAmount = (a: Expense, b: Expense) => a.amount - b.amount;
  const cmp: Record<ExpenseSort, (a: Expense, b: Expense) => number> = {
    newest: (a, b) => byDate(b, a) || byAmount(b, a),
    oldest: (a, b) => byDate(a, b) || byAmount(b, a),
    highest: (a, b) => byAmount(b, a) || byDate(b, a),
    lowest: (a, b) => byAmount(a, b) || byDate(b, a),
  };
  return [...expenses].sort(cmp[sort]);
}

/**
 * The expenses behind one row of the category breakdown. "__other__" is every category
 * folded into Other (i.e. not among the breakdown's named rows).
 */
export function expensesForCategory(report: Pick<SpendingReport, "items" | "categories">, key: string): Expense[] {
  if (key !== "__other__") return report.items.filter((e) => e.categoryId === key);
  const named = new Set(report.categories.filter((r) => r.key !== "__other__").map((r) => r.key));
  return report.items.filter((e) => !named.has(e.categoryId));
}
