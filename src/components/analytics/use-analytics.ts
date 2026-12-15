"use client";

import { useEffect, useMemo, useState } from "react";

import type { ResolvedPeriod } from "@/lib/analytics/period";
import { loadSpan } from "@/lib/analytics/report";
import { monthKey, monthsBetween } from "@/lib/months";
import { subscribeMonthExpenses } from "@/lib/services/expense.service";
import { useSession } from "@/providers/auth-provider";
import type { Expense, MonthKey } from "@/types";

type MonthState = { status: "loading" } | { status: "success"; items: Expense[] } | { status: "error"; error: Error };

/**
 * Live expense records covering the period, its comparison period and the 12-month window —
 * one small query per calendar month (the same no-limit month query Quick Add uses), so no
 * single listener has to return a year or more of records at once. Every analytics number is
 * computed from these records, so the page always agrees with the expense list.
 */
export function useAnalytics(period: ResolvedPeriod) {
  const { user } = useSession();
  const uid = user.uid;
  const months = useMemo(() => {
    const span = loadSpan(period);
    return monthsBetween(monthKey(span.from), monthKey(span.to));
  }, [period]);
  const monthsKey = months.join(",");
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string; byMonth: Record<MonthKey, MonthState> }>({ key: "", byMonth: {} });
  const key = `${uid}:${monthsKey}:${attempt}`;

  useEffect(() => {
    const list = monthsKey.split(",");
    const set = (month: MonthKey, value: MonthState) =>
      setState((s) => (s.key === key ? { key, byMonth: { ...s.byMonth, [month]: value } } : { key, byMonth: { [month]: value } }));
    const unsubscribers = list.map((month) =>
      subscribeMonthExpenses(
        uid,
        month,
        (items) => set(month, { status: "success", items }),
        (error) => set(month, { status: "error", error }),
      ),
    );
    return () => unsubscribers.forEach((u) => u());
  }, [uid, monthsKey, key]);

  const byMonth = state.key === key ? state.byMonth : {};
  const states = months.map((m) => byMonth[m] ?? ({ status: "loading" } as const));
  const failed = states.find((s): s is Extract<MonthState, { status: "error" }> => s.status === "error");
  const ready = states.every((s) => s.status === "success");
  const expenses = useMemo(
    () => (ready ? states.flatMap((s) => (s.status === "success" ? s.items : [])) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `states` is derived from byMonth/months
    [ready, byMonth, monthsKey],
  );

  return {
    status: failed ? ("error" as const) : ready ? ("success" as const) : ("loading" as const),
    error: failed?.error ?? null,
    retry: () => setAttempt((a) => a + 1),
    expenses,
  };
}
