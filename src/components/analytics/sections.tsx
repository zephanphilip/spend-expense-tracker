"use client";

import { format } from "date-fns";
import { AlertTriangle, ArrowRight, CheckCircle2, Info, Lightbulb, X } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useMemo, useState } from "react";

import { CategoryIcon } from "@/components/categories/category-icon";
import { Money } from "@/components/common/money";
import { Segmented } from "@/components/common/segmented";
import { ExpenseListItem } from "@/components/expenses/expense-list-item";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/common/progress-bar";
import { STATE_TONE } from "@/components/budgets/budget-progress-card";
import type { Insight } from "@/lib/analytics/insights";
import { change, type Change } from "@/lib/analytics/metrics";
import type { ResolvedPeriod } from "@/lib/analytics/period";
import { EXPENSE_SORT_LABELS, EXPENSE_SORTS, type ExpenseSort, expensesForCategory, sortExpenses } from "@/lib/analytics/report";
import { CATEGORY_COLORS } from "@/lib/constants/colors";
import { PAYMENT_METHOD_META } from "@/lib/constants/payment-methods";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useSession } from "@/providers/auth-provider";
import { useCategories } from "@/providers/categories-provider";
import type { Expense, PaymentMethod } from "@/types";

import { ChartCard } from "./chart-card";
import { BarList, ChangeChip, Donut, SimpleBars, TrendChart } from "./charts";
import { METHOD_COLORS, OTHER_COLOR } from "./palette";
import { autoGranularity, granularitiesFor, type TrendGranularity, trendPoints, type useAnalyticsModel } from "./use-analytics-model";

type Model = ReturnType<typeof useAnalyticsModel>["model"];
interface SectionProps {
  model: Model;
  period: ResolvedPeriod;
  compare: boolean;
}

const pct = (r: number) => `${Math.round(r * 100)}%`;

function Kpi({ label, value, change: c, hint }: { label: string; value: ReactNode; change?: Change | null; hint?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border bg-card p-3.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="text-xl font-semibold tracking-tight tabular-nums">{value}</span>
        {c ? <ChangeChip change={c} /> : null}
      </dd>
      {hint ? <dd className="mt-0.5 text-[11px] text-muted-foreground">{hint}</dd> : null}
    </div>
  );
}

function useCategoryColor() {
  const { getCategory } = useCategories();
  return (id: string) => (id === "__other__" ? OTHER_COLOR : CATEGORY_COLORS[getCategory(id).color].hex);
}

/** Headline numbers for the period. */
export function KpiGrid({ model: m, period, compare }: SectionProps) {
  const { getCategory } = useCategories();
  const big = m.top[0];
  return (
    <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      <Kpi
        label={m.filtered ? "Filtered spending" : "Total spending"}
        value={<Money amount={m.current.total} />}
        change={compare ? m.spending : null}
        hint={
          compare ? (
            <>
              vs <Money amount={m.previous.total} /> {period.previous.label}
              {m.later > 0 ? <> · incl. <Money amount={m.later} /> dated later</> : null}
            </>
          ) : m.later > 0 ? (
            <>incl. <Money amount={m.later} /> dated later</>
          ) : undefined
        }
      />
      <Kpi
        label="Average per day"
        value={<Money amount={m.avgPerDay} />}
        change={compare ? change(m.avgPerDay, m.prevAvgPerDay) : null}
        hint={`${period.elapsedDays} day${period.elapsedDays === 1 ? "" : "s"}${period.inProgress ? " so far" : ""}`}
      />
      <Kpi
        label="Expenses"
        value={m.current.count}
        change={compare ? change(m.current.count, m.previous.count) : null}
        hint={m.avgPerExpense !== null ? <><Money amount={m.avgPerExpense} /> on average</> : "None yet"}
      />
      <Kpi
        label="Largest expense"
        value={big ? <Money amount={big.amount} /> : "—"}
        hint={big ? `${getCategory(big.categoryId).name} · ${format(big.occurredAt, "d MMM")}` : "None yet"}
      />
    </dl>
  );
}

const TONE_ICON = { warning: AlertTriangle, positive: CheckCircle2, neutral: Info } as const;
const TONE_CLASS = {
  warning: "bg-amber-500/12 text-amber-700 dark:text-amber-300",
  positive: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  neutral: "bg-primary/10 text-primary",
} as const;

export function InsightsSection({ insights }: { insights: Insight[] }) {
  return (
    <section aria-labelledby="insights-title" className="rounded-3xl border bg-card p-4 md:p-5">
      <h3 id="insights-title" className="mb-3 font-semibold">
        Insights
      </h3>
      {insights.length ? (
        <ul className="space-y-3">
          {insights.map((i) => {
            const Icon = TONE_ICON[i.tone];
            const body = (
              <>
                <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", TONE_CLASS[i.tone])}>
                  <Icon className="size-4.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">
                    <span className="sr-only">{i.tone === "warning" ? "Attention: " : i.tone === "positive" ? "Good: " : "Note: "}</span>
                    {i.title}
                  </span>
                  <span className="block text-xs text-muted-foreground">{i.detail}</span>
                </span>
                {i.href ? <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden /> : null}
              </>
            );
            return (
              <li key={i.id}>
                {i.href ? (
                  <Link href={i.href} className="flex items-start gap-3 rounded-xl outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50">
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-start gap-3">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Lightbulb className="size-4 shrink-0" aria-hidden />
          No spending to report for this period yet.
        </p>
      )}
    </section>
  );
}

const GRANULARITY_LABELS: Record<TrendGranularity, string> = { day: "Day", week: "Week", month: "Month" };

/** Day / Week / Month grouping for the trend chart (only the ones that fit the period). */
function GranularityToggle({ options, value, onChange }: { options: TrendGranularity[]; value: TrendGranularity; onChange: (g: TrendGranularity) => void }) {
  if (options.length < 2) return null;
  return (
    <div role="group" aria-label="Group by" className="flex rounded-lg bg-muted p-0.5">
      {options.map((g) => (
        <button
          key={g}
          type="button"
          aria-pressed={value === g}
          onClick={() => onChange(g)}
          className={cn(
            "h-7 rounded-md px-2.5 text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            value === g ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {GRANULARITY_LABELS[g]}
        </button>
      ))}
    </div>
  );
}

export function TrendSection({ model: m, period, compare }: SectionProps) {
  const { currency } = useSession();
  const options = granularitiesFor(m.days.length);
  const [chosen, setChosen] = useState<TrendGranularity | null>(null);
  // A choice that doesn't fit a newly selected period falls back to the automatic one.
  const granularity = chosen && options.includes(chosen) ? chosen : autoGranularity(m.days.length);
  const trend = useMemo(() => trendPoints(m.days, m.prevDays, granularity), [m.days, m.prevDays, granularity]);
  const granularityLabel = granularity === "day" ? "per day" : granularity === "week" ? "per week" : "per month";
  return (
    <ChartCard
      title="Spending trend"
      subtitle={`${period.label} · ${granularityLabel}`}
      legend={compare ? [{ label: "This period", color: "var(--series-expense)" }, { label: `Previous (${period.previous.label})`, color: "var(--series-previous)", dashed: true }] : undefined}
      action={<GranularityToggle options={options} value={granularity} onChange={setChosen} />}
      table={{ columns: ["Period", "Spent", ...(compare ? ["Previous"] : [])], rows: trend.points.map((p) => [p.title, formatMoney(p.current, currency), ...(compare ? [p.previous === undefined ? "—" : formatMoney(p.previous, currency)] : [])]) }}
    >
      <TrendChart points={trend.points} showPrevious={compare} />
    </ChartCard>
  );
}

/** Total per calendar month for the 12 months ending with the selected period. */
export function MonthlySection({ model: m }: SectionProps) {
  const { currency } = useSession();
  const first = m.months[0];
  const last = m.months.at(-1)!;
  return (
    <ChartCard
      title="Spending by month"
      subtitle={
        m.monthAverage ? (
          <>
            {first.label} {first.month.slice(0, 4)} – {last.label} {last.month.slice(0, 4)} · average <Money amount={m.monthAverage.amount} />/month over {m.monthAverage.months} full month{m.monthAverage.months === 1 ? "" : "s"}
          </>
        ) : (
          `${first.label} ${first.month.slice(0, 4)} – ${last.label} ${last.month.slice(0, 4)}`
        )
      }
      table={{ columns: ["Month", "Spent", "Expenses"], rows: m.months.map((x) => [x.title, formatMoney(x.total, currency), x.count]) }}
    >
      <SimpleBars data={m.months.map((x) => ({ key: x.month, label: x.label, title: x.complete ? x.title : `${x.title} (so far)`, value: x.total }))} />
    </ChartCard>
  );
}

export function CategorySection({ model: m, period, compare }: SectionProps) {
  const { currency } = useSession();
  const { getCategory } = useCategories();
  const color = useCategoryColor();
  const catName = (k: string) => (k === "__other__" ? "Other" : getCategory(k).name);
  const [picked, setPicked] = useState<string | null>(null);
  // A category that has no spending in a newly chosen period closes the list.
  const selected = picked && m.categories.some((r) => r.key === picked) ? picked : null;
  return (
    <ChartCard
      title="Category breakdown"
      subtitle={compare ? `Change vs ${period.previous.label}` : period.label}
      table={{
        columns: ["Category", "Spent", "Share", ...(compare ? ["Previous", "Change"] : [])],
        rows: m.categories.map((r) => [
          catName(r.key),
          formatMoney(r.total, currency),
          pct(r.share),
          ...(compare ? [formatMoney(r.previous, currency), `${r.change.delta >= 0 ? "+" : "−"}${formatMoney(Math.abs(r.change.delta), currency)}`] : []),
        ]),
      }}
    >
      {m.categories.length ? (
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
          <Donut total={m.current.total} slices={m.categories.map((r) => ({ key: r.key, label: catName(r.key), value: r.total, color: color(r.key) }))} />
          <div className="w-full flex-1">
            <BarList
              onSelect={(key) => setPicked((k) => (k === key ? null : key))}
              selectedKey={selected}
              rows={m.categories.map((r) => ({
                key: r.key,
                label: catName(r.key),
                value: r.total,
                share: r.share,
                color: color(r.key),
                icon: r.key === "__other__" ? undefined : <CategoryIcon category={getCategory(r.key)} size="sm" />,
                change: compare ? r.change : undefined,
              }))}
            />
          </div>
        </div>
      ) : (
        <Empty />
      )}
      {m.categories.length ? (
        selected ? (
          <CategoryExpenses key={selected} name={catName(selected)} expenses={expensesForCategory(m, selected)} periodLabel={period.label} onClose={() => setPicked(null)} />
        ) : (
          <p className="mt-3 text-center text-xs text-muted-foreground">Tap a category to see its expenses.</p>
        )
      ) : null}
    </ChartCard>
  );
}

/** The expenses behind one category, sortable by date or amount; tap one to edit it. */
function CategoryExpenses({ name, expenses, periodLabel, onClose }: { name: string; expenses: Expense[]; periodLabel: string; onClose: () => void }) {
  const [sort, setSort] = useState<ExpenseSort>("newest");
  const sorted = useMemo(() => sortExpenses(expenses, sort), [expenses, sort]);
  const total = expenses.reduce((s, e) => s + e.amount, 0);
  return (
    <section aria-label={`${name} expenses`} className="mt-4 space-y-3 border-t pt-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="truncate font-semibold">{name}</h4>
          <p className="text-xs text-muted-foreground">
            {expenses.length} expense{expenses.length === 1 ? "" : "s"} · <Money amount={total} /> · {periodLabel}
          </p>
        </div>
        <Button type="button" variant="ghost" size="icon" className="size-9 shrink-0 rounded-full" onClick={onClose} aria-label={`Close ${name} expenses`}>
          <X aria-hidden />
        </Button>
      </div>
      <Segmented<ExpenseSort> name="category-sort" label="Sort expenses" value={sort} onChange={setSort} options={EXPENSE_SORTS.map((s) => ({ value: s, label: EXPENSE_SORT_LABELS[s] }))} />
      <ul className="-mx-3 space-y-0.5">
        {sorted.map((e) => (
          <ExpenseListItem key={e.id} expense={e} showDate />
        ))}
      </ul>
    </section>
  );
}

export function BudgetSection({ model: m }: SectionProps) {
  const { getCategory } = useCategories();
  const b = m.budget;
  if (!b) return null;
  return (
    <ChartCard title="Budget" subtitle={`${b.monthLabel} · spent vs limit`}>
      <ul className="space-y-3">
        {b.overall ? (
          <li className="space-y-1">
            <div className="flex justify-between gap-2 text-sm">
              <span className="font-medium">Overall</span>
              <span className={cn("tabular-nums", b.overall.state === "over" && "font-medium text-destructive")}>
                <Money amount={b.overall.spent} /> / <Money amount={b.overall.limit} />
              </span>
            </div>
            <ProgressBar value={b.overall.ratio} tone={STATE_TONE[b.overall.state]} size="sm" label="Overall budget used" />
            <p className="text-[11px] text-muted-foreground">
              {b.overall.remaining >= 0 ? <><Money amount={b.overall.remaining} /> left</> : <><Money amount={-b.overall.remaining} /> over</>} · {b.overall.percent}% used
            </p>
          </li>
        ) : null}
        {b.categories.map((c) => (
          <li key={c.categoryId} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="inline-flex min-w-0 items-center gap-2">
                <CategoryIcon category={getCategory(c.categoryId)} size="sm" />
                <span className="truncate">{getCategory(c.categoryId).name}</span>
              </span>
              <span className={cn("shrink-0 tabular-nums", c.progress.state === "over" && "font-medium text-destructive")}>
                <Money amount={c.progress.spent} /> / <Money amount={c.progress.limit} />
              </span>
            </div>
            <ProgressBar value={c.progress.ratio} tone={STATE_TONE[c.progress.state]} size="sm" label={`${getCategory(c.categoryId).name} budget used`} />
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}

export function MethodsSection({ model: m, compare }: SectionProps) {
  const { currency } = useSession();
  const label = (k: string) => PAYMENT_METHOD_META[k as PaymentMethod]?.label ?? k;
  return (
    <ChartCard title="Payment methods" table={{ columns: ["Method", "Spent", "Share"], rows: m.methods.map((r) => [label(r.key), formatMoney(r.total, currency), pct(r.share)]) }}>
      {m.methods.length ? (
        <BarList rows={m.methods.map((r) => ({ key: r.key, label: label(r.key), value: r.total, share: r.share, color: METHOD_COLORS[r.key as PaymentMethod] ?? OTHER_COLOR, change: compare ? r.change : undefined }))} />
      ) : (
        <Empty />
      )}
    </ChartCard>
  );
}

export function TopExpensesSection({ model: m }: SectionProps) {
  const { getCategory } = useCategories();
  return (
    <ChartCard title="Largest expenses">
      {m.top.length ? (
        <ol className="divide-y">
          {m.top.map((e) => (
            <li key={e.id} className="flex items-center gap-3 py-2.5">
              <CategoryIcon category={getCategory(e.categoryId)} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{e.note || getCategory(e.categoryId).name}</span>
                <span className="block text-xs text-muted-foreground">
                  {e.note ? `${getCategory(e.categoryId).name} · ` : ""}
                  {format(e.occurredAt, "d MMM yyyy")} · {PAYMENT_METHOD_META[e.paymentMethod]?.label ?? e.paymentMethod}
                </span>
              </span>
              <Money amount={e.amount} className="shrink-0 text-sm font-semibold" />
            </li>
          ))}
        </ol>
      ) : (
        <Empty />
      )}
    </ChartCard>
  );
}

function Empty() {
  return <p className="py-6 text-center text-sm text-muted-foreground">No spending in this period.</p>;
}
