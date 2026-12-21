import { CalendarDots, CalendarPlus, CaretRight, NotePencil } from '@phosphor-icons/react'
import { useFeatures } from '../hooks/usePrefs'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BudgetPlanner } from '../components/budget/BudgetPlanner'
import { GoalProgress } from '../components/GoalProgress'
import { MonthSwitcher } from '../components/MonthSwitcher'
import { Screen } from '../components/Screen'
import { SummaryBars } from '../components/SummaryBars'
import { AlertList } from '../components/alerts/AlertList'
import { AskLink } from '../components/AskLink'
import { MonthReviewCard } from '../components/budget/MonthReviewCard'
import { HealthCard } from '../components/budget/HealthCard'
import { RegularCostsCard } from '../components/regular/RegularCostsCard'
import { PaycheckCard } from '../components/budget/PaycheckCard'
import { ProjectsCard } from '../components/projects/ProjectsCard'
import { useProjectSummaries } from '../hooks/useProjectSummaries'
import { SavingsSummaryCard } from '../components/savings/SavingsSummaryCard'
import { useSavingsOverview } from '../hooks/useSavings'
import { useBudget, useMonthCategories } from '../hooks/useBudgets'
import { useBudgetAlerts } from '../hooks/useBudgetAlerts'
import { useMonthlyExpenses } from '../hooks/useExpenses'
import { useAddToGoal, useGoal } from '../hooks/useGoal'
import { useIncomesBetween } from '../hooks/useIncomes'
import { CURRENCY_SUFFIX, PLAN_AHEAD_MONTHS } from '../config'
import {
  currentMonthKey,
  daysInMonth,
  formatAmount,
  formatMoney,
  formatMoneyCompact,
  formatMonthName,
  monthRange,
  roundMoney,
  shiftMonth,
  sumByCategory,
  sumExpenses,
  type MonthKey,
} from '../lib/calculations'
import { elapsedDays } from '../lib/insights'
import { ownCategories } from '../lib/allowance'
import { useDeviceUser } from '../hooks/useDeviceUser'
import type { BudgetPlan, Category } from '../types'
import { t } from '../i18n'

/**
 * The month against its plan — or, for a month still to come, the plan
 * itself. Months differ, so each can have its own; one without a plan is
 * measured against the categories' default limits.
 */
export function Budget() {
  const current = currentMonthKey()
  const [month, setMonth] = useState(current)
  const [planning, setPlanning] = useState<MonthKey | null>(null)

  const { data: categories = [], plan, planLoading } = useMonthCategories(month)
  const next = shiftMonth(current, 1)
  const { data: nextPlan } = useBudget(next)
  const { data: goal } = useGoal()
  const addToGoal = useAddToGoal()
  const isFuture = month > current

  const savings = useSavingsOverview()
  const shows = useFeatures()
  // once savings accounts exist (migration 0007), goals live there
  const savingsSection = savings.available ? (
    <SavingsSummaryCard overview={savings} />
  ) : (
    goal && (
      <section>
        <SectionTitle>{t('forecast.goal', { name: goal.name })}</SectionTitle>
        <GoalProgress
          goal={goal}
          pending={addToGoal.isPending}
          onAdd={(delta) => addToGoal.mutate({ goalId: goal.id, delta })}
        />
      </section>
    )
  )
  const projects = useProjectSummaries()
  const goalSection = shows('savings') && (
    <>
      {savingsSection}
      {/* goals spent from, like a trip: outside the month's numbers */}
      <ProjectsCard projects={projects.open.filter((p) => p.spent > 0)} />
    </>
  )

  if (planning) {
    return <BudgetPlanner month={planning} onClose={() => setPlanning(null)} />
  }

  return (
    <Screen
      title={t('nav.budget')}
      wide
      action={
        <div className="flex items-center gap-2">
          <AskLink question={t('budget.askQuestion')} />
          <MonthSwitcher
            month={month}
            onChange={setMonth}
            max={shiftMonth(current, PLAN_AHEAD_MONTHS)}
          />
        </div>
      }
    >
      {isFuture ? (
        <FuturePlan
          month={month}
          plan={plan}
          categories={categories}
          loading={planLoading}
          onPlan={() => setPlanning(month)}
          aside={
            <>
              {plan && shows('paycheck') && <PaycheckCard month={month} plan={plan} overview={savings} />}
              {goalSection}
            </>
          }
        />
      ) : (
        <MonthStatus
          month={month}
          plan={plan}
          categories={categories}
          onPlan={() => setPlanning(month)}
          onOpenMonth={setMonth}
          aside={goalSection}
        >
          {plan && shows('paycheck') && <PaycheckCard month={month} plan={plan} overview={savings} />}
          {month === current && (
            <button
              type="button"
              data-tour="plan"
              onClick={() => setPlanning(next)}
              className="mb-6 flex w-full items-center gap-3 rounded-3xl bg-accent/10 p-4 text-left ring-1 ring-accent/25 transition hover:ring-accent/45 active:scale-[0.99]"
            >
              <CalendarPlus aria-hidden className="shrink-0 text-2xl text-accent-soft" />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-white">
                  {nextPlan
                    ? t('budget.nextPlanned', { month: formatMonthName(next) })
                    : t('budget.planMonth', { month: formatMonthName(next) })}
                </span>
                <span className="block text-sm text-slate-300">
                  {nextPlan
                    ? t('budget.nextSummary', {
                        spending: formatMoneyCompact(sumLimits(nextPlan)),
                        savings: formatMoneyCompact(nextPlan.savings),
                      })
                    : t('budget.nextHelp')}
                </span>
              </span>
              <CaretRight aria-hidden className="shrink-0 text-xl text-muted" />
            </button>
          )}
          {month === current && (
            <Link
              to="/year"
              data-tour="year"
              className="mb-6 flex w-full items-center gap-3 rounded-3xl bg-white/5 p-4 text-left ring-1 ring-white/10 transition hover:ring-white/25 active:scale-[0.99]"
            >
              <CalendarDots aria-hidden className="shrink-0 text-2xl text-accent-soft" />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-white">{t('year.cardTitle')}</span>
                <span className="block text-sm text-slate-300">{t('year.cardHelp')}</span>
              </span>
              <CaretRight aria-hidden className="shrink-0 text-xl text-muted" />
            </Link>
          )}
        </MonthStatus>
      )}
    </Screen>
  )
}

/** How long into a month the review of the one before stays up. */
const REVIEW_DAYS = 7

const sumLimits = (plan: BudgetPlan) =>
  roundMoney(Object.values(plan.limits).reduce((a, b) => a + b, 0))

/* ---------- a month that has started (or ended) ---------- */

function MonthStatus({
  month,
  plan,
  categories,
  onPlan,
  onOpenMonth,
  aside,
  children,
}: {
  month: MonthKey
  plan: BudgetPlan | null
  categories: Category[]
  onPlan: () => void
  onOpenMonth: (month: MonthKey) => void
  /** Under everything on a phone, under the month's numbers on a laptop. */
  aside?: ReactNode
  /** Goes between the month's numbers and its categories. */
  children?: ReactNode
}) {
  const { from, to } = monthRange(month)
  const { data: expenses = [] } = useMonthlyExpenses(month)
  const { data: incomes = [] } = useIncomesBetween(from, to)
  const { person: me } = useDeviceUser()

  const spent = sumExpenses(expenses)
  const byCategory = sumByCategory(expenses)
  const income = roundMoney(incomes.reduce((a, i) => a + i.amount, 0))
  // a hidden category still shows while it has spending this month
  const shown = categories.filter((c) => !c.archived || (byCategory[c.id] ?? 0) > 0)
  const limit = roundMoney(shown.reduce((a, c) => a + c.monthly_limit, 0))
  const shows = useFeatures()
  const left = roundMoney(limit - spent)
  const isCurrent = month === currentMonthKey()
  const { alerts, all: allAlerts, dismiss } = useBudgetAlerts()
  const alertsByCategory = isCurrent
    ? Object.fromEntries(allAlerts.filter((a) => a.category).map((a) => [a.category!.id, a]))
    : {}
  const daysLeft = isCurrent ? daysInMonth(month) - elapsedDays(month) + 1 : 0
  const saved = roundMoney(income - spent)
  const ratio = limit > 0 ? Math.min(spent / limit, 1) : 0

  return (
    <TwoColumns
      side={
        <>
          <section
            data-tour="budget-month"
            className="mb-6 rounded-3xl bg-white/5 p-4 ring-1 ring-white/10"
          >
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm text-muted">{t('common.spent')}</p>
              <PlanBadge plan={plan} onPlan={onPlan} />
            </div>
            <p className="text-4xl font-bold tabular-nums text-white">{formatMoney(spent)}</p>
            {limit > 0 && (
              <>
                <p className="mt-1 text-sm text-muted">
                  {t(plan ? 'budget.ofPlanned' : 'budget.ofDefaults', {
                    limit: formatMoneyCompact(limit),
                    percent: Math.round((spent / limit) * 100),
                  })}
                </p>
                <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full transition-[width] duration-500 ${left < 0 ? 'bg-red-500' : 'bg-slate-50'}`}
                    style={{ width: `${ratio * 100}%` }}
                  />
                </div>
                <p
                  className={`mt-2 text-sm font-medium ${left < 0 ? 'text-red-300' : 'text-white'}`}
                >
                  {left < 0
                    ? t('budget.overPlan', { amount: formatMoneyCompact(-left) })
                    : isCurrent && daysLeft > 0
                      ? t('budget.leftPerDay', {
                          amount: formatMoneyCompact(left),
                          perDay: `${formatAmount(Math.floor(left / daysLeft))} ${CURRENCY_SUFFIX}`,
                          count: daysLeft,
                        })
                      : t('budget.underPlan', { amount: formatMoneyCompact(left) })}
                </p>
              </>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
              <Figure
                label={t('entry.income')}
                value={formatMoneyCompact(income)}
                tone="positive"
                sub={
                  plan && plan.income > 0
                    ? t('budget.planned', { amount: formatMoneyCompact(plan.income) })
                    : undefined
                }
              />
              <Figure
                label={isCurrent ? t('budget.leftOverSoFar') : t('forecast.leftOver')}
                value={`${saved < 0 ? '−' : ''}${formatMoneyCompact(Math.abs(saved))}`}
                tone={saved < 0 ? 'negative' : undefined}
                sub={
                  plan && plan.savings > 0
                    ? t('budget.toSave', { amount: formatMoneyCompact(plan.savings) })
                    : undefined
                }
              />
            </div>

            {plan?.note && (
              <p className="mt-3 rounded-xl bg-white/5 px-3 py-2 text-sm text-slate-300">
                <NotePencil
                  aria-hidden
                  className="mr-1.5 inline-block align-[-0.15em] text-muted"
                />
                {plan.note}
              </p>
            )}
          </section>

          {/* the first week of a month is when last month's lessons are useful */}
          {isCurrent && elapsedDays(month) <= REVIEW_DAYS && (
            <MonthReviewCard
              month={shiftMonth(month, -1)}
              onPlan={plan ? undefined : onPlan}
              onOpen={() => onOpenMonth(shiftMonth(month, -1))}
            />
          )}

          {shows('health') && <HealthCard month={month} categories={shown} />}

          {isCurrent && shows('regular') && <RegularCostsCard />}

          {isCurrent && alerts.length > 0 && (
            <section className="mb-6" aria-label={t('settings.warnings.title')}>
              <SectionTitle>{t('budget.headsUp')}</SectionTitle>
              <AlertList alerts={alerts} onDismiss={dismiss} />
            </section>
          )}

          {children}
        </>
      }
      main={
        <section data-tour="budget-categories" className="mb-6">
          <SectionTitle>{t('settings.categories.title')}</SectionTitle>
          <SummaryBars
            categories={ownCategories(shown, me)}
            spentByCategory={byCategory}
            linkTo={(c) => `/category/${c.id}?month=${month}`}
            alerts={alertsByCategory}
          />
        </section>
      }
      aside={aside}
    />
  )
}

/**
 * Phone: one column. Laptop: the month's numbers (and whatever goes with them)
 * on the left, the categories on the right.
 */
function TwoColumns({
  side,
  main,
  aside,
}: {
  side: ReactNode
  main: ReactNode
  aside?: ReactNode
}) {
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-8">
      <div className="lg:sticky lg:top-8">
        {side}
        <div className="hidden lg:block">{aside}</div>
      </div>
      <div>{main}</div>
      <div className="lg:hidden">{aside}</div>
    </div>
  )
}

/* ---------- a month still to come ---------- */

function FuturePlan({
  month,
  plan,
  categories,
  loading,
  onPlan,
  aside,
}: {
  month: MonthKey
  plan: BudgetPlan | null
  categories: Category[]
  loading: boolean
  onPlan: () => void
  aside?: ReactNode
}) {
  if (loading) return <div className="mb-6 h-40 animate-pulse rounded-3xl bg-white/5" />

  if (!plan) {
    return (
      <div className="lg:max-w-xl">
        <section className="mb-6 rounded-3xl bg-white/5 p-6 text-center ring-1 ring-white/10">
          <p className="text-lg font-semibold text-white">
            {t('budget.notPlanned', { month: formatMonthName(month) })}
          </p>
          <p className="mt-1 text-sm text-muted">
            {t('budget.notPlannedHelp')}
          </p>
          <button
            type="button"
            onClick={onPlan}
            className="mt-4 w-full rounded-2xl bg-slate-50 py-3 text-sm font-bold text-ink active:scale-[0.99]"
          >
            {t('budget.planMonth', { month: formatMonthName(month) })}
          </button>
        </section>
        {aside}
      </div>
    )
  }

  const spending = sumLimits(plan)
  const unassigned = roundMoney(plan.income - plan.savings - spending)
  const active = categories.filter((c) => !c.archived)

  return (
    <TwoColumns
      aside={aside}
      side={
        <section className="mb-6 rounded-3xl bg-white/5 p-4 ring-1 ring-white/10">
          <div className="grid grid-cols-3 gap-2">
            <Figure label={t('entry.income')} value={formatMoneyCompact(plan.income)} tone="positive" />
            <Figure label={t('budget.spending')} value={formatMoneyCompact(spending)} />
            <Figure label={t('nav.savings')} value={formatMoneyCompact(plan.savings)} />
          </div>
          {plan.income > 0 && Math.abs(unassigned) >= 1 && (
            <p className={`mt-3 text-sm ${unassigned < 0 ? 'text-red-300' : 'text-amber-200'}`}>
              {unassigned < 0
                ? t('budget.overIncome', { amount: formatMoneyCompact(-unassigned) })
                : t('suggestions.checkUnassigned', { amount: formatMoneyCompact(unassigned) })}
            </p>
          )}
          {plan.note && (
            <p className="mt-3 rounded-xl bg-white/5 px-3 py-2 text-sm text-slate-300">
              <NotePencil aria-hidden className="mr-1.5 inline-block align-[-0.15em] text-muted" />
              {plan.note}
            </p>
          )}
          <button
            type="button"
            onClick={onPlan}
            className="mt-4 w-full rounded-2xl bg-slate-50 py-3 text-sm font-bold text-ink active:scale-[0.99]"
          >
            {t('budget.editPlan')}
          </button>
        </section>
      }
      main={
        <section className="mb-6">
          <SectionTitle>{t('planner.limits')}</SectionTitle>
          <ul className="divide-y divide-white/5 overflow-hidden rounded-2xl bg-white/[0.04] ring-1 ring-white/5">
            {active.map((c) => (
              <li key={c.id}>
                <Link
                  to={`/category/${c.id}?month=${month}`}
                  className="flex items-center gap-3 px-3 py-2.5 transition hover:bg-white/5 active:bg-white/10"
                >
                  <span
                    aria-hidden
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: c.color }}
                  />
                  <span className="flex-1 text-[15px] text-white">{c.name}</span>
                  <span className="text-[15px] font-semibold tabular-nums text-white">
                    {formatMoneyCompact(c.monthly_limit)}
                  </span>
                  <CaretRight aria-hidden className="shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      }
    />
  )
}

/* ---------- bits ---------- */

function PlanBadge({ plan, onPlan }: { plan: BudgetPlan | null; onPlan: () => void }) {
  return (
    <button
      type="button"
      onClick={onPlan}
      className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 active:opacity-70 ${
        plan ? 'text-accent-soft ring-accent/35' : 'text-amber-200 ring-amber-300/30'
      }`}
    >
      {plan ? t('budget.badgePlanned') : t('budget.badgeNone')}
    </button>
  )
}

function Figure({
  label,
  value,
  sub,
  tone,
}: {
  label: string
  value: string
  sub?: string
  tone?: 'positive' | 'negative'
}) {
  const color =
    tone === 'positive' ? 'text-positive' : tone === 'negative' ? 'text-red-300' : 'text-white'
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted">{label}</p>
      <p className={`truncate text-lg font-bold tabular-nums ${color}`}>{value}</p>
      {sub && <p className="truncate text-xs text-muted">{sub}</p>}
    </div>
  )
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-3 text-base font-semibold text-white">{children}</h2>
}
