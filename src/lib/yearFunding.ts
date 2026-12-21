import type { BudgetPlan, PlanAllocation } from '../types'
import { roundMoney, shiftMonth } from './calculations'
import { monthsBetween, type GoalSummary } from './savings'
import type { YearMonth } from './yearPlan'

export interface GoalFunding {
  id: string
  name: string
  due: string
  contributions: number[]
  funded: number
  gap: number
  /** Required monthly pace from next January, or null if already due by then. */
  nextPace: number | null
}

/** Use cents throughout. Reserve saved monthly allocations before distributing
 * the rest by deadline. A purchase must be funded before its target month. */
export function fundYearGoals(months: YearMonth[], goals: GoalSummary[], plans: Map<string, BudgetPlan>) {
  if (!months.some((m) => m.status !== 'past')) return []
  const next = shiftMonth(months[months.length - 1].month, 1)
  const cents = (x: number) => Math.round(x * 100)
  const room = months.map((m) => m.status === 'past' || m.planned ? 0
    : Math.max(0, cents(m.income - m.spending - m.savings - m.buffer)))
  const targets = goals.filter((g) => !g.goal.archived && g.goal.target_date && g.remaining > 0)
    .sort((a, b) => a.goal.target_date!.localeCompare(b.goal.target_date!))
  const funding: GoalFunding[] = []
  for (const { goal, remaining } of targets) {
    const due = goal.target_date!.slice(0, 7)
    if (due < months[0].month) continue
    const contributions = months.map(() => 0)
    let left = cents(remaining)
    const eligible: number[] = []
    for (const [i, m] of months.entries()) {
      if (m.status === 'past' || m.month >= due) continue
      const plan = plans.get(m.month)
      if (!plan) {
        eligible.push(i)
        continue
      }
      const allocated = plan.allocations.filter((a) => !a.loan_id && a.goal_id === goal.id)
        .reduce((sum, a) => sum + a.amount, 0)
      const posted = m.actual?.goalDeposits?.[goal.id] ?? 0
      const credit = Math.min(left, Math.max(0, cents(allocated - posted)))
      contributions[i] = credit / 100
      left -= credit
    }

    // Only the pro rata share of multi-year goals belongs in this year.
    const later = Math.max(0, monthsBetween(next, due))
    let needed = Math.ceil(left * eligible.length / Math.max(1, eligible.length + later))
    const allocate = (i: number, requested: number) => {
      const used = Math.min(room[i], requested)
      contributions[i] = roundMoney(contributions[i] + used / 100)
      room[i] -= used
      needed -= used
      left -= used
    }
    eligible.forEach((i, k) => allocate(i, Math.ceil(needed / (eligible.length - k))))
    // If later months are too tight, use earlier spare capacity before
    // declaring a shortfall or funding a goal with a later deadline.
    for (const i of eligible) {
      if (!needed) break
      allocate(i, needed)
    }
    funding.push({
      id: goal.id, name: goal.name, due, contributions,
      funded: roundMoney(remaining - left / 100), gap: left / 100,
      nextPace: later ? Math.ceil(left / later) / 100 : null,
    })
  }
  return funding
}

/** One payment fails to arrive. Pause transfers that haven't happened yet.
 * Include prior surpluses and shortfalls, without assuming an account balance. */
export function paymentGap(months: YearMonth[], index: number, missed: number) {
  const m = months[index]
  const carried = months.slice(0, index).reduce((s, row) => s + (row.status === 'past' ? 0 : row.leftover), 0)
  const afterPause = roundMoney(m.income - missed - m.spending - (m.actual?.saved ?? 0))
  return {
    need: Math.max(0, -afterPause),
    uncovered: Math.max(0, roundMoney(-afterPause - carried)),
  }
}

/** Fill unassigned savings only. Existing splits and loan instalments take priority. */
export function addYearAllocations(
  row: YearMonth, index: number, funding: GoalFunding[], existing: PlanAllocation[],
  accountFor: (id: string) => string | null,
) {
  const allocations = [...existing]
  let free = roundMoney(row.savings - existing.reduce((sum, a) => sum + a.amount, 0))
  for (const goal of funding) {
    if (free <= 0) break
    if (existing.some((a) => !a.loan_id && a.goal_id === goal.id)) continue
    const amount = Math.min(free, roundMoney(goal.contributions[index] + (row.actual?.goalDeposits?.[goal.id] ?? 0)))
    if (amount <= 0) continue
    allocations.push({ goal_id: goal.id, account_id: accountFor(goal.id), amount })
    free = roundMoney(free - amount)
  }
  return allocations
}

/** What if just this deadline moves? Keep all other transfers, cover earlier
 * deficits, and leave the requested cash buffers untouched. */
export function alternativeDeadline(months: YearMonth[], goal: GoalFunding): string | null {
  if (!goal.gap || goal.nextPace !== null) return null
  let available = 0
  const ahead = months.filter((m) => m.status !== 'past')
  const balances = ahead.map((m) => {
    available = roundMoney(available + m.leftover - m.buffer)
    return available
  })
  // A later deficit may already need this surplus.
  for (const [i, m] of ahead.entries()) {
    if (m.month >= goal.due && Math.min(...balances.slice(i)) >= goal.gap) return shiftMonth(m.month, 1)
  }
  return null
}
