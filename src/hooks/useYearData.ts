import { useMemo } from 'react'
import { useBudgetsBetween } from './useBudgets'
import { useCategories } from './useCategories'
import { useMonthlyExpensesBetween } from './useExpenses'
import { useIncomesBetween } from './useIncomes'
import { usePaidDues, useRecurringCosts } from './useRecurring'
import { useSavingsOverview } from './useSavings'
import {
  currentMonthKey,
  incomeMonth,
  monthKeyOfDate,
  monthRange,
  roundMoney,
  type MonthKey,
} from '../lib/calculations'
import { typicalPay } from '../lib/forecast'
import { personIds } from '../lib/people'
import { historyMonths, planBaseline } from '../lib/planning'
import { isLeftover, monthSavingsFlow } from '../lib/allocations'
import {
  payMilestones,
  raiseEffect,
  yearForecast,
  yearIncome,
  type MonthActual,
} from '../lib/yearPlan'
import type { Person, YearPlan } from '../types'

/** Pay is "usual" over this many of the latest months with pay, so a recent raise counts. */
const BASE_PAY_MONTHS = 3

/**
 * Everything the year screen shows for `plan` (the saved one or a draft
 * being edited): loaded once, worked out again on every edit, so the numbers
 * follow the inputs as you type.
 */
export function useYearData(
  plan: Omit<YearPlan, 'updated_at'>,
  /** A month whose own plan is left out, so the forecast says what the year expects of it. */
  without?: MonthKey,
) {
  const { year } = plan
  const now = currentMonthKey()
  const history = historyMonths(now)
  const from = monthRange(history[0] < `${year}-01` ? history[0] : `${year}-01`).from
  const to = monthRange(`${year}-12` > now ? `${year}-12` : now).to

  const { data: allCategories, isLoading: categoriesLoading, error: categoryError } = useCategories()
  // what the history says: this chapter only, unless this phone lets past ones count
  const expenses = useMonthlyExpensesBetween(from, to, 'plan')
  const incomes = useIncomesBetween(from, to, false, 'plan')
  const recurring = useRecurringCosts()
  const paid = usePaidDues(year === Number(now.slice(0, 4)))
  const plans = useBudgetsBetween(`${year}-01`, `${year}-12`)
  const savings = useSavingsOverview()

  const loading =
    categoriesLoading ||
    expenses.isLoading ||
    incomes.isLoading ||
    recurring.isLoading ||
    paid.isLoading ||
    plans.isLoading ||
    savings.isLoading

  const categories = useMemo(
    () => (allCategories ?? []).filter((c) => !c.archived && c.kind !== 'project'),
    [allCategories],
  )

  const loaded = useMemo(() => {
    const exp = expenses.data ?? []
    const inc = incomes.data ?? []
    const inHistory = new Set(history)
    const baseline = planBaseline({ target: now, expenses: exp, incomes: inc, categories })
    const historyExpenses = exp.filter((e) => inHistory.has(monthKeyOfDate(e.expense_date)))

    const people = personIds()
    const basePay: Record<Person, number | null> = {}
    for (const p of people) basePay[p] = typicalPay(inc, p, now, BASE_PAY_MONTHS)

    // what has happened so far in the year's months
    const actuals: Record<MonthKey, MonthActual> = {}
    for (let m = 1; m <= 12; m++) {
      const month = `${year}-${String(m).padStart(2, '0')}`
      if (month > now) break
      const mine = exp.filter((e) => monthKeyOfDate(e.expense_date) === month)
      const byCategory: Record<string, number> = {}
      for (const e of mine) byCategory[e.category_id] = (byCategory[e.category_id] ?? 0) + e.amount
      const goalDeposits: Record<string, number> = {}
      for (const x of savings.movements) {
        if (x.kind !== 'deposit' || isLeftover(x) || !x.goal_id || x.loan_id || monthKeyOfDate(x.movement_date) !== month) continue
        goalDeposits[x.goal_id] = roundMoney((goalDeposits[x.goal_id] ?? 0) + x.amount)
      }
      const flow = monthSavingsFlow(savings.movements, month)
      actuals[month] = {
        goalDeposits,
        spent: roundMoney(mine.reduce((s, e) => s + e.amount, 0)),
        byCategory,
        income: roundMoney(inc.filter((i) => incomeMonth(i) === month).reduce((s, i) => s + i.amount, 0)),
        saved: roundMoney(flow.deposited - flow.withdrawn),
      }
    }
    return { baseline, historyExpenses, people, basePay, actuals, logged: inc }
    // `history` follows `now`, so it needn't be listed
  }, [expenses.data, incomes.data, categories, savings.movements, year, now])

  const computed = useMemo(() => {
    const { baseline, historyExpenses, people, basePay, actuals, logged } = loaded
    const income = yearIncome({ year, people, basePay, logged, steps: plan.income_steps, facts: plan.people })
    const raise = raiseEffect({
      year,
      people,
      basePay,
      steps: plan.income_steps,
      facts: plan.people,
      logged,
      saveShare: plan.raise_save_share,
    })
    const forecast = yearForecast({
      year,
      now,
      categories,
      baseline,
      historyExpenses,
      recurring: recurring.data?.costs ?? [],
      paid: paid.data?.paid,
      plans: (plans.data ?? []).filter((p) => p.month !== without),
      income: income.total,
      raisePerMonth: raise.perMonth,
      raiseSaveShare: plan.raise_save_share,
      goals: savings.goals,
      adjustments: plan.adjustments,
      dismissed: plan.dismissed,
      inflation: plan.inflation,
      actuals,
    })
    const milestones = payMilestones(year, plan.people, plan.income_steps, income)
    return { income, raise, forecast, milestones }
  }, [loaded, plan, year, now, categories, recurring.data, paid.data, plans.data, savings.goals, without])

  return {
    loading,
    error: categoryError ?? expenses.error ?? incomes.error ?? recurring.error ?? paid.error ?? plans.error ?? savings.error,
    categories,
    people: loaded.people,
    basePay: loaded.basePay,
    historyCount: loaded.baseline.months.length,
    ...computed,
  }
}
