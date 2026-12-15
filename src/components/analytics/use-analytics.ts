"use client";

import { useMemo } from "react";

import { useLiveQuery } from "@/hooks/use-live-query";
import type { ResolvedPeriod } from "@/lib/analytics/period";
import { loadSpan } from "@/lib/analytics/report";
import { subscribeToExpenses } from "@/lib/services/expense.service";
import { useSession } from "@/providers/auth-provider";
import type { Expense } from "@/types";

/** Safety cap on records read for one view; flagged in the UI if reached. */
export const RAW_LIMIT = 10000;

/**
 * Live expense records covering the period, its comparison period and the 12-month window.
 * Every analytics number is computed from these records (no stored aggregates), so the page
 * always agrees with the expense list.
 */
export function useAnalytics(period: ResolvedPeriod) {
  const { user } = useSession();
  const uid = user.uid;
  const span = useMemo(() => loadSpan(period), [period]);
  const key = `analytics:${uid}:${span.from.getTime()}:${span.to.getTime()}`;
  const raw = useLiveQuery<{ items: Expense[]; hasMore: boolean }>(key, (ok, fail) =>
    subscribeToExpenses(uid, { from: span.from, to: span.to, limit: RAW_LIMIT }, (items, meta) => ok({ items, hasMore: meta.hasMore }), fail),
  );
  const expenses = useMemo(() => raw.data?.items ?? [], [raw.data]);
  return {
    status: raw.status,
    error: raw.error,
    retry: raw.retry,
    expenses,
    truncated: Boolean(raw.data?.hasMore),
  };
}
