import { describe, expect, it } from "vitest";

import { budgetCheck } from "@/components/analytics/use-analytics-model";
import { NO_FILTERS, spendFromExpenses } from "@/lib/analytics/dataset";
import { buildInsights, THRESHOLDS } from "@/lib/analytics/insights";
import { breakdown, change, dailySeries } from "@/lib/analytics/metrics";
import { isMonthAligned, resolvePeriod, resolveSelection } from "@/lib/analytics/period";
import { buildReport, expensesForCategory, loadSpan, monthWindow, sortExpenses } from "@/lib/analytics/report";
import type { Expense } from "@/types";

const NOW = new Date(2026, 9, 7, 15, 0); // Wed 7 Oct 2026

let n = 0;
const ex = (amount: number, date: Date, patch: Partial<Expense> = {}): Expense => ({
  id: `e${++n}`,
  amount,
  categoryId: "food",
  paymentMethod: "upi",
  note: "",
  occurredAt: date,
  type: "EXPENSE",
  accountId: null,
  recurringId: null,
  occurrence: null,
  createdAt: date,
  updatedAt: date,
  ...patch,
});

describe("periods", () => {
  it("this month compares against the same elapsed days of last month", () => {
    const p = resolvePeriod("this-month", {}, NOW);
    expect(p.inProgress).toBe(true);
    expect(p.elapsedDays).toBe(7);
    expect(p.previous.from).toEqual(new Date(2026, 8, 1));
    expect(p.previous.to.getDate()).toBe(7);
    expect(p.previous.to.getMonth()).toBe(8);
  });

  it("completed months compare with the same number of months before", () => {
    const p = resolvePeriod("last-month", {}, NOW);
    expect(p.inProgress).toBe(false);
    expect(isMonthAligned(p)).toBe(true);
    expect(isMonthAligned(p.previous)).toBe(true);
    expect(p.previous.from).toEqual(new Date(2026, 7, 1));
    const q = resolvePeriod("3m", {}, NOW);
    expect(q.months).toEqual(["2026-08", "2026-09", "2026-10"]);
    expect(q.previous.from).toEqual(new Date(2026, 4, 1));
  });

  it("custom ranges compare with an equal-length span just before", () => {
    const p = resolvePeriod("custom", { from: new Date(2026, 8, 10), to: new Date(2026, 8, 19) }, NOW);
    expect(p.elapsedDays).toBe(10);
    expect(p.previous.from).toEqual(new Date(2026, 7, 31));
    expect(p.previous.to.getDate()).toBe(9);
  });
});

describe("dataset", () => {
  const rows = [
    ex(1000, new Date(2026, 7, 3), { categoryId: "food", paymentMethod: "credit", accountId: "card" }),
    ex(2500, new Date(2026, 7, 3), { categoryId: "bills" }),
    ex(700, new Date(2026, 8, 15), { categoryId: "food", paymentMethod: "cash" }),
    ex(300, new Date(2026, 8, 30, 23, 59), { categoryId: "fun" }),
  ];

  it("sums only records inside the span, inclusive of the last minute", () => {
    const span = { from: new Date(2026, 8, 1), to: new Date(2026, 8, 30, 23, 59, 59, 999) };
    expect(spendFromExpenses(rows, span)).toMatchObject({ total: 1000, count: 2, byCategory: { food: 700, fun: 300 } });
  });

  it("filters apply AND across dimensions", () => {
    const span = { from: new Date(2026, 7, 1), to: new Date(2026, 8, 30, 23, 59) };
    const f = { categoryIds: ["food"], accountIds: [], paymentMethods: ["cash" as const] };
    expect(spendFromExpenses(rows, span, f)).toMatchObject({ total: 700, count: 1 });
    expect(spendFromExpenses(rows, span, { ...NO_FILTERS, accountIds: ["_none"] }).total).toBe(3500);
  });
});

describe("metrics", () => {
  it("computes change with a null ratio from zero", () => {
    expect(change(150, 100)).toEqual({ current: 150, previous: 100, delta: 50, ratio: 0.5 });
    expect(change(10, 0).ratio).toBeNull();
  });

  it("folds the breakdown tail into Other", () => {
    const rows = breakdown({ a: 50, b: 20, c: 10, d: 10, e: 5, f: 5 }, { a: 25 }, 3);
    expect(rows.map((r) => r.key)).toEqual(["a", "b", "c", "__other__"]);
    expect(rows[3].total).toBe(20);
    expect(rows[0].change.ratio).toBe(1);
    expect(rows.reduce((s, r) => s + r.share, 0)).toBeCloseTo(1);
  });

  it("builds a daily series with empty days", () => {
    const span = { from: new Date(2026, 8, 28), to: new Date(2026, 9, 4, 23, 59) };
    const spend = spendFromExpenses([ex(100, new Date(2026, 8, 28)), ex(300, new Date(2026, 9, 3)), ex(500, new Date(2026, 9, 4))], span);
    expect(dailySeries(spend, span).map((d) => d.total)).toEqual([100, 0, 0, 0, 0, 300, 500]);
  });
});

describe("report (computed from expense records)", () => {
  const thisMonth = resolveSelection({ kind: "month", offset: 0 }, NOW);
  const rows = [
    ex(120000, new Date(2026, 9, 2, 9), { categoryId: "food", note: "Groceries" }),
    ex(80000, new Date(2026, 9, 7, 10), { categoryId: "transport", paymentMethod: "cash" }),
    ex(50000, new Date(2026, 9, 20), { categoryId: "bills" }), // dated later this month
    ex(30000, new Date(2026, 8, 5), { categoryId: "food" }), // inside "same point last month"
    ex(90000, new Date(2026, 8, 20), { categoryId: "food" }), // after the same point last month
    ex(10000, new Date(2025, 11, 31), { categoryId: "fun" }), // 10 months back
    ex(99999, new Date(2025, 9, 1), { categoryId: "fun" }), // outside the 12-month window
  ];
  const r = buildReport(rows, thisMonth, NO_FILTERS, NOW);

  it("totals everything dated in the period, like the Home screen and the expense list", () => {
    expect(r.current.total).toBe(250000);
    expect(r.current.count).toBe(3);
    expect(r.later).toBe(50000);
    expect(r.toDate).toBe(200000);
  });

  it("compares spend so far with the same point of the previous period", () => {
    expect(r.previous.total).toBe(30000);
    expect(r.spending).toMatchObject({ current: 200000, previous: 30000, delta: 170000 });
  });

  it("averages per day over the elapsed days only, and per expense over the count", () => {
    expect(thisMonth.elapsedDays).toBe(7);
    expect(r.avgPerDay).toBe(28600); // ₹2,857.14 → ₹2,860
    expect(r.prevAvgPerDay).toBe(4300); // ₹428.57 → ₹430
    expect(r.avgPerExpense).toBe(83300); // ₹833.33 → ₹833
  });

  it("the trend covers the whole period when future-dated entries exist, and adds up to the total", () => {
    expect(r.days).toHaveLength(31);
    expect(r.days.reduce((s, d) => s + d.total, 0)).toBe(r.current.total);
    const pastOnly = buildReport(rows.filter((e) => e.occurredAt < NOW), thisMonth, NO_FILTERS, NOW);
    expect(pastOnly.days).toHaveLength(7);
  });

  it("category and payment-method shares add up to the total", () => {
    expect(r.categories.map((c) => [c.key, c.total])).toEqual([
      ["food", 120000],
      ["transport", 80000],
      ["bills", 50000],
    ]);
    expect(r.categories.reduce((s, c) => s + c.total, 0)).toBe(r.current.total);
    expect(r.methods.reduce((s, c) => s + c.share, 0)).toBeCloseTo(1);
    expect(r.top.map((e) => e.amount)).toEqual([120000, 80000, 50000]);
  });

  it("spending by month covers 12 months and averages complete months since the first spend", () => {
    expect(r.months.map((m) => m.month)).toEqual(monthWindow(thisMonth, NOW));
    expect(r.months[0].month).toBe("2025-11");
    expect(r.months.at(-1)).toMatchObject({ month: "2026-10", total: 250000, complete: false });
    expect(r.months.find((m) => m.month === "2026-09")?.total).toBe(120000);
    // Dec 2025 → Sep 2026 = 10 complete months; 10000 + 120000 spent.
    expect(r.monthAverage).toEqual({ amount: 13000, months: 10 });
  });

  it("filters apply to every number", () => {
    const f = buildReport(rows, thisMonth, { ...NO_FILTERS, categoryIds: ["food"] }, NOW);
    expect(f.current.total).toBe(120000);
    expect(f.previous.total).toBe(30000);
    expect(f.months.find((m) => m.month === "2026-09")?.total).toBe(120000);
    expect(f.months.find((m) => m.month === "2025-12")?.total).toBe(0);
  });

  it("loads one span covering the period, its comparison and the month window", () => {
    const span = loadSpan(thisMonth, NOW);
    expect(span.from).toEqual(new Date(2025, 10, 1));
    expect(span.to).toEqual(thisMonth.to);
    const lastYear = resolveSelection({ kind: "year", offset: -1 }, NOW);
    expect(loadSpan(lastYear, NOW).from).toEqual(new Date(2024, 0, 1));
    expect(monthWindow(lastYear, NOW)).toHaveLength(12);
    expect(monthWindow(lastYear, NOW)[0]).toBe("2025-01");
  });

  it("is empty-safe", () => {
    const e = buildReport([], thisMonth, NO_FILTERS, NOW);
    expect(e).toMatchObject({ avgPerDay: 0, avgPerExpense: null, monthAverage: null, categories: [], top: [] });
  });
});

describe("budget check", () => {
  const budgets = [{ month: "2026-08", overall: 200000, categories: { food: 100000, fun: 50000 }, updatedAt: NOW }];

  it("uses the budget in effect for a single calendar month", () => {
    const p = resolveSelection({ kind: "month", offset: 0 }, NOW);
    const b = budgetCheck(p, budgets, { food: 150000, fun: 10000 }, 260000)!;
    expect(b.overall).toMatchObject({ limit: 200000, spent: 260000, remaining: -60000, state: "over" });
    expect(b.categories.map((c) => [c.categoryId, c.progress.state])).toEqual([
      ["food", "over"],
      ["fun", "ok"],
    ]);
  });

  it("does not apply to weeks, years or ranges", () => {
    expect(budgetCheck(resolveSelection({ kind: "week", offset: 0 }, NOW), budgets, {}, 0)).toBeNull();
    expect(budgetCheck(resolveSelection({ kind: "year", offset: 0 }, NOW), budgets, {}, 0)).toBeNull();
    expect(budgetCheck(resolveSelection({ kind: "range", range: "30d" }, NOW), budgets, {}, 0)).toBeNull();
  });
});

describe("insights", () => {
  const p = resolveSelection({ kind: "month", offset: 0 }, NOW);
  const input = (rows: Expense[], extra: Partial<Parameters<typeof buildInsights>[0]> = {}) => ({
    currency: "INR" as const,
    report: buildReport(rows, p, NO_FILTERS, NOW),
    periodLabel: "this month",
    previousLabel: "same point last month",
    compare: true,
    categoryName: (id: string) => id.charAt(0).toUpperCase() + id.slice(1),
    budget: null,
    ...extra,
  });

  it("says nothing without spending", () => {
    expect(buildInsights(input([]))).toEqual([]);
  });

  it("reports the biggest category with its real share", () => {
    const insights = buildInsights(input([ex(300000, new Date(2026, 9, 2)), ex(100000, new Date(2026, 9, 3), { categoryId: "fun" })]));
    const top = insights.find((i) => i.id === "largest-category")!;
    expect(top.title).toBe("Food is your biggest category");
    expect(top.detail).toContain("75%");
  });

  it("flags a spending increase and the category behind it, with the numbers", () => {
    const insights = buildInsights(input([ex(500000, new Date(2026, 9, 2)), ex(300000, new Date(2026, 8, 2))]));
    const s = insights.find((i) => i.id === "spending-change")!;
    expect(s.title).toBe("Spending up 67% vs same point last month");
    expect(s.detail).toContain("₹5,000");
    expect(s.detail).toContain("₹3,000");
    expect(insights.find((i) => i.id === "category-up-food")?.title).toBe("Food up ₹2,000");
  });

  it("ignores small changes and respects the comparison switch", () => {
    const rows = [ex(100000, new Date(2026, 9, 2)), ex(95000, new Date(2026, 8, 2))];
    expect(buildInsights(input(rows)).map((i) => i.id)).toEqual(["largest-category"]);
    const big = [ex(500000, new Date(2026, 9, 2)), ex(100000, new Date(2026, 8, 2))];
    expect(buildInsights(input(big, { compare: false })).some((i) => i.id === "spending-change")).toBe(false);
    expect(THRESHOLDS.spendingChange).toBeGreaterThan(0);
  });

  it("notes categories that dropped to zero", () => {
    const insights = buildInsights(input([ex(10000, new Date(2026, 9, 2)), ex(200000, new Date(2026, 8, 2), { categoryId: "fun" })]));
    expect(insights.find((i) => i.id === "category-down-fun")?.title).toBe("Fun down ₹2,000");
  });

  it("warns about budgets that are over", () => {
    const budget = budgetCheck(p, [{ month: "2026-10", overall: 100000, categories: { food: 50000 }, updatedAt: NOW }], { food: 120000 }, 120000);
    const insights = buildInsights(input([ex(120000, new Date(2026, 9, 2))], { budget }));
    expect(insights[0].title).toMatch(/^Over your October( 2026)? budget by ₹200$/);
    expect(insights.find((i) => i.id === "over-budget-food")?.title).toBe("Food over budget by ₹700");
  });
});

describe("category drill-down", () => {
  const p = resolveSelection({ kind: "month", offset: 0 }, NOW);
  const rows = [
    ex(30000, new Date(2026, 9, 1, 9), { categoryId: "food", note: "a" }),
    ex(90000, new Date(2026, 9, 3, 9), { categoryId: "food", note: "b" }),
    ex(30000, new Date(2026, 9, 5, 9), { categoryId: "food", note: "c" }),
    ex(50000, new Date(2026, 9, 4, 9), { categoryId: "fun", note: "d" }),
    ex(70000, new Date(2026, 8, 4, 9), { categoryId: "food", note: "last month" }),
  ];
  const r = buildReport(rows, p, NO_FILTERS, NOW);

  it("lists only that category's expenses in the period, newest first", () => {
    expect(r.items.map((e) => e.note)).toEqual(["c", "d", "b", "a"]);
    expect(expensesForCategory(r, "food").map((e) => e.note)).toEqual(["c", "b", "a"]);
    expect(expensesForCategory(r, "food").reduce((s, e) => s + e.amount, 0)).toBe(r.current.byCategory.food);
  });

  it("sorts by date or amount, with a stable tie-break", () => {
    const food = expensesForCategory(r, "food");
    expect(sortExpenses(food, "newest").map((e) => e.note)).toEqual(["c", "b", "a"]);
    expect(sortExpenses(food, "oldest").map((e) => e.note)).toEqual(["a", "b", "c"]);
    expect(sortExpenses(food, "highest").map((e) => e.note)).toEqual(["b", "c", "a"]);
    expect(sortExpenses(food, "lowest").map((e) => e.note)).toEqual(["c", "a", "b"]);
  });

  it("Other holds every category folded out of the named rows", () => {
    const many = Array.from({ length: 9 }, (_, i) => ex(1000 * (10 - i), new Date(2026, 9, 2), { categoryId: `c${i}` }));
    const rep = buildReport(many, p, NO_FILTERS, NOW);
    expect(rep.categories.at(-1)?.key).toBe("__other__");
    const other = expensesForCategory(rep, "__other__");
    expect(other.map((e) => e.categoryId).sort()).toEqual(["c6", "c7", "c8"]);
    expect(other.reduce((s, e) => s + e.amount, 0)).toBe(rep.categories.at(-1)!.total);
  });
});
