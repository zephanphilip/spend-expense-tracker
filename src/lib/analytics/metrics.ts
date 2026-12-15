import { dayKey } from "@/lib/dates";
import type { Counter } from "@/lib/stats/monthly";

import type { SpendData } from "./dataset";
import { eachDay, type Span } from "./period";

export interface Change {
  current: number;
  previous: number;
  delta: number;
  /** delta / previous, or null when previous is 0. */
  ratio: number | null;
}

export function change(current: number, previous: number): Change {
  return { current, previous, delta: current - previous, ratio: previous !== 0 ? (current - previous) / Math.abs(previous) : null };
}

export interface BreakdownRow {
  key: string;
  total: number;
  share: number;
  previous: number;
  change: Change;
}

/**
 * Ranked breakdown of a counter with previous-period comparison. Rows beyond `top` fold into
 * a single "__other__" row so charts never need more than top + 1 colours.
 */
export function breakdown(current: Counter, previous: Counter = {}, top = 6): BreakdownRow[] {
  const total = Object.values(current).reduce((s, v) => s + v, 0);
  const rows = Object.entries(current)
    .filter(([, v]) => v !== 0)
    .map(([key, v]) => ({ key, total: v, share: total ? v / total : 0, previous: previous[key] ?? 0, change: change(v, previous[key] ?? 0) }))
    .sort((a, b) => b.total - a.total);
  if (rows.length <= top + 1) return rows;
  const head = rows.slice(0, top);
  const tail = rows.slice(top);
  const otherTotal = tail.reduce((s, r) => s + r.total, 0);
  const otherPrev = tail.reduce((s, r) => s + r.previous, 0);
  return [...head, { key: "__other__", total: otherTotal, share: total ? otherTotal / total : 0, previous: otherPrev, change: change(otherTotal, otherPrev) }];
}

export interface DayPoint {
  date: Date;
  key: string;
  total: number;
}

export function dailySeries(spend: SpendData, span: Span): DayPoint[] {
  return eachDay(span).map((date) => ({ date, key: dayKey(date), total: spend.daily[dayKey(date)] ?? 0 }));
}
