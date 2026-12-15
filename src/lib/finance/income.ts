import { differenceInCalendarDays } from "date-fns";

import { dayInMonth, monthKey } from "@/lib/months";
import type { Income, MonthKey, RecurringIncome } from "@/types";

/** Deterministic id so a recurring income can only be recorded once per month. */
export function recurringIncomeId(recurringId: string, month: MonthKey): string {
  return `${recurringId}_${month}`;
}

export interface ExpectedIncome {
  template: RecurringIncome;
  month: MonthKey;
  expectedAt: Date;
}

/** Active recurring incomes for `month` that haven't been recorded yet. */
export function pendingRecurring(
  templates: readonly RecurringIncome[],
  incomes: readonly Income[],
  month: MonthKey,
): ExpectedIncome[] {
  const recorded = new Set(
    incomes.filter((i) => i.recurringId && i.forMonth === month).map((i) => i.recurringId),
  );
  return templates
    .filter((t) => t.active && t.startMonth <= month && !recorded.has(t.id))
    .map((template) => ({ template, month, expectedAt: dayInMonth(month, template.dayOfMonth) }))
    .sort((a, b) => a.expectedAt.getTime() - b.expectedAt.getTime());
}

export interface SalaryMonth {
  month: MonthKey;
  total: number;
  records: Income[];
  expectedAt: Date | null;
  receivedAt: Date;
  /** Positive = days late, negative = early, null if no expected date. */
  daysLate: number | null;
}

export interface SalaryStats {
  months: SalaryMonth[];
  latest: SalaryMonth | null;
  average: number;
  /** Change vs the previous month's salary, as a ratio (0.1 = +10%). */
  changeFromPrevious: number | null;
  /** Change from the earliest to the latest recorded month. */
  growthOverall: number | null;
}

/** Aggregates salary incomes by the month they're for, newest first. */
export function salaryStats(incomes: readonly Income[]): SalaryStats {
  const byMonth = new Map<MonthKey, Income[]>();
  for (const income of incomes) {
    if (income.source !== "salary") continue;
    const list = byMonth.get(income.forMonth) ?? [];
    list.push(income);
    byMonth.set(income.forMonth, list);
  }
  const months: SalaryMonth[] = [...byMonth.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([month, records]) => {
      const sorted = [...records].sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
      const first = sorted[0];
      const expectedAt = sorted.find((r) => r.expectedAt)?.expectedAt ?? null;
      return {
        month,
        records: sorted,
        total: sorted.reduce((s, r) => s + r.amount, 0),
        expectedAt,
        receivedAt: first.receivedAt,
        daysLate: expectedAt ? differenceInCalendarDays(first.receivedAt, expectedAt) : null,
      };
    });

  const ratio = (to: number, from: number) => (from > 0 ? (to - from) / from : null);
  const latest = months[0] ?? null;
  return {
    months,
    latest,
    average: months.length ? Math.round(months.reduce((s, m) => s + m.total, 0) / months.length) : 0,
    changeFromPrevious: months.length > 1 ? ratio(months[0].total, months[1].total) : null,
    growthOverall: months.length > 1 ? ratio(months[0].total, months[months.length - 1].total) : null,
  };
}

export interface FreelanceClient {
  /** Display name: the note as first written ("Unnamed client" when blank). */
  name: string;
  total: number;
  count: number;
}

export interface FreelanceStats {
  thisMonth: number;
  thisYear: number;
  /** Payments received this calendar year. */
  countThisYear: number;
  /** Average per month over this year's months so far (Jan → current month), in whole units. */
  monthlyAverage: number;
  /** This year's freelance income per client/project (from the note), biggest first. */
  clients: FreelanceClient[];
}

/** Freelance totals by received date, in the user's local time. */
export function freelanceStats(incomes: readonly Income[], now: Date = new Date()): FreelanceStats {
  const month = monthKey(now);
  const year = now.getFullYear();
  let thisMonth = 0;
  let thisYear = 0;
  let countThisYear = 0;
  const clients = new Map<string, FreelanceClient>();
  // Oldest first, so each client keeps the name as first written.
  const sorted = [...incomes].sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime() || a.createdAt.getTime() - b.createdAt.getTime());
  for (const i of sorted) {
    if (i.source !== "freelance" || i.receivedAt > now) continue;
    if (monthKey(i.receivedAt) === month) thisMonth += i.amount;
    if (i.receivedAt.getFullYear() !== year) continue;
    thisYear += i.amount;
    countThisYear += 1;
    const name = i.note.trim();
    const key = name.toLowerCase();
    const c = clients.get(key) ?? { name: name || "Unnamed client", total: 0, count: 0 };
    c.total += i.amount;
    c.count += 1;
    clients.set(key, c);
  }
  return {
    thisMonth,
    thisYear,
    countThisYear,
    // Whole currency units.
    monthlyAverage: Math.round(thisYear / (now.getMonth() + 1) / 100) * 100,
    clients: [...clients.values()].sort((a, b) => b.total - a.total),
  };
}
