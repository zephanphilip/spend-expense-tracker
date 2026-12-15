import { describe, expect, it } from "vitest";

import { freelanceStats } from "@/lib/finance/income";
import type { Income } from "@/types";

const NOW = new Date(2026, 11, 15, 12); // 15 Dec 2026

let n = 0;
const inc = (amount: number, receivedAt: Date, note = "", source: Income["source"] = "freelance"): Income => ({
  id: `i${++n}`,
  amount,
  source,
  note,
  receivedAt,
  forMonth: `${receivedAt.getFullYear()}-${String(receivedAt.getMonth() + 1).padStart(2, "0")}`,
  expectedAt: null,
  recurringId: null,
  type: "INCOME",
  accountId: null,
  createdAt: receivedAt,
  updatedAt: receivedAt,
});

describe("freelance stats", () => {
  const rows = [
    inc(2000000, new Date(2026, 11, 10), " acme "), // newest first, as the history query returns them
    inc(5000000, new Date(2026, 11, 3), "Acme"),
    inc(3000000, new Date(2026, 5, 1), "Globex"),
    inc(1000000, new Date(2026, 1, 1)),
    inc(9900000, new Date(2025, 11, 20), "Acme"), // last year
    inc(8000000, new Date(2026, 11, 1), "Salary", "salary"), // not freelance
    inc(4000000, new Date(2026, 11, 20), "Future"), // dated after today
  ];
  const s = freelanceStats(rows, NOW);

  it("totals this month and this year from freelance payments received so far", () => {
    expect(s.thisMonth).toBe(7000000);
    expect(s.thisYear).toBe(11000000);
    expect(s.countThisYear).toBe(4);
    expect(s.monthlyAverage).toBe(916700); // ₹9,166.67 → ₹9,167
  });

  it("groups this year's payments by client, ignoring case and spaces", () => {
    expect(s.clients).toEqual([
      { name: "Acme", total: 7000000, count: 2 },
      { name: "Globex", total: 3000000, count: 1 },
      { name: "Unnamed client", total: 1000000, count: 1 },
    ]);
  });

  it("keeps the first-written client name when payments share a date", () => {
    const d = new Date(2026, 11, 1, 10);
    const first = { ...inc(100, d, "Acme"), createdAt: new Date(2026, 11, 1, 10, 0, 1) };
    const second = { ...inc(100, d, "acme"), createdAt: new Date(2026, 11, 1, 10, 0, 2) };
    expect(freelanceStats([second, first], NOW).clients[0].name).toBe("Acme");
  });

  it("is empty-safe", () => {
    expect(freelanceStats([], NOW)).toEqual({ thisMonth: 0, thisYear: 0, countThisYear: 0, monthlyAverage: 0, clients: [] });
  });
});
