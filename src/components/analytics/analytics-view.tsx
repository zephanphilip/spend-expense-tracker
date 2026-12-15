"use client";

import { useMemo, useState } from "react";

import { ErrorState } from "@/components/common/error-state";
import { PageHeader } from "@/components/common/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { type AnalyticsFilters, NO_FILTERS } from "@/lib/analytics/dataset";
import { type PeriodSelection, resolveSelection } from "@/lib/analytics/period";
import { fromDateInputValue, toDateInputValue } from "@/lib/dates";

import { FilterButton, PeriodPicker, type PeriodState } from "./analytics-controls";
import { BudgetSection, CategorySection, InsightsSection, KpiGrid, MethodsSection, MonthlySection, TopExpensesSection, TrendSection } from "./sections";
import { RAW_LIMIT } from "./use-analytics";
import { useAnalyticsModel } from "./use-analytics-model";

export function AnalyticsView() {
  const [periodState, setPeriodState] = useState<PeriodState>(() => {
    const now = new Date();
    return {
      kind: "month",
      offsets: { week: 0, month: 0, year: 0 },
      range: "30d",
      custom: { from: toDateInputValue(new Date(now.getFullYear(), now.getMonth(), 1)), to: toDateInputValue(now) },
    };
  });
  const [filters, setFilters] = useState<AnalyticsFilters>(NO_FILTERS);
  const [compare, setCompare] = useState(true);

  const { kind, offsets, range, custom } = periodState;
  const offset = kind === "week" || kind === "month" || kind === "year" ? offsets[kind] : 0;
  const period = useMemo(() => {
    const selection: PeriodSelection =
      kind === "range"
        ? { kind, range }
        : kind === "custom"
          ? { kind, from: fromDateInputValue(custom.from), to: fromDateInputValue(custom.to) }
          : { kind, offset };
    return resolveSelection(selection);
  }, [kind, offset, range, custom.from, custom.to]);
  const { status, error, retry, model, truncated } = useAnalyticsModel(period, filters, compare);
  const props = { model, period, compare };

  return (
    <div className="space-y-4">
      <PageHeader title="Analytics" description={period.label} back={{ href: "/plan", label: "More" }} />

      <div className="space-y-3">
        <PeriodPicker value={periodState} onChange={setPeriodState} />
        <div className="flex flex-wrap items-center gap-2">
          <FilterButton value={filters} onChange={setFilters} compare={compare} onCompareChange={setCompare} />
        </div>
      </div>

      {status === "error" ? (
        <ErrorState error={error} onRetry={retry} />
      ) : status === "loading" ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading analytics">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-20 rounded-2xl" />
            ))}
          </div>
          <Skeleton className="h-64 rounded-3xl" />
          <Skeleton className="h-48 rounded-3xl" />
        </div>
      ) : (
        <div className="space-y-4">
          {truncated ? (
            <p role="status" className="rounded-xl bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
              This view reached the {RAW_LIMIT.toLocaleString()} expense limit; older months may be incomplete. Pick a shorter period.
            </p>
          ) : null}
          <KpiGrid {...props} />
          <TrendSection {...props} />
          <div className="grid gap-4 lg:grid-cols-2">
            <CategorySection {...props} />
            <InsightsSection insights={model.insights} />
          </div>
          <MonthlySection {...props} />
          <div className="grid gap-4 lg:grid-cols-2">
            <BudgetSection {...props} />
            <MethodsSection {...props} />
            <TopExpensesSection {...props} />
          </div>
          <p className="text-[11px] text-muted-foreground">
            Computed from your individual expenses. Only expenses count as spending — transfers, card bill payments and investments don&apos;t.
          </p>
        </div>
      )}
    </div>
  );
}
