import type { IncomeStep, Person, YearPersonFacts } from '../types'
import { roundMoney, shiftMonth, type MonthKey } from './calculations'

/*
 * Planning a calendar year. Like the rest of lib/, arithmetic only: the year
 * screen shows these numbers, and none of them comes from the AI.
 *
 * Pay is entered net, as it lands on the account. What the app knows about
 * Polish pay is only *when* it changes, so it can ask for the new figure at
 * the right month rather than let the year assume today's pay all through:
 *
 * - Turning 26 ends the PIT relief for the young (zerowy PIT, "ulga dla
 *   młodych"): pay received after the birthday is taxed. It covers a contract
 *   of employment and of mandate, not business income (B2B).
 * - A student under 26 on a contract of mandate (umowa zlecenie) pays no ZUS
 *   or health contribution. When the student status ends, or at 26, whichever
 *   comes first, they start: net pay drops by a good part. On a contract of
 *   employment the student status changes nothing.
 *
 * The relief also stops above 85,528 zł earned in the year; the year screen
 * says so, but with only net pay entered the app can't check it.
 */

/** The twelve months of a calendar year, January first. */
export function yearMonths(year: number): MonthKey[] {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
}

/** Steps in force order: by month, and in the same month the one entered later wins. */
const byMonth = (steps: IncomeStep[]) =>
  steps.map((s, i) => ({ s, i })).sort((a, b) => a.s.from.localeCompare(b.s.from) || a.i - b.i)

/**
 * A person's net pay in `month`: the latest step from that month or before,
 * else `base` (their usual pay from history; null when there is none, which
 * counts as nothing coming in).
 */
export function payInMonth(
  person: Person,
  month: MonthKey,
  base: number | null,
  steps: IncomeStep[],
): number {
  let pay = base ?? 0
  for (const { s } of byMonth(steps)) {
    if (s.person === person && s.from <= month) pay = s.net
  }
  return pay
}

export interface YearIncome {
  months: MonthKey[]
  /** Net pay per person, aligned with `months`. */
  byPerson: Record<Person, number[]>
  /** The household's net pay per month. */
  total: number[]
  /** The household's net pay over the year. */
  yearTotal: number
}

/** Net pay month by month for the year, per person and together. */
export function yearIncome(args: {
  year: number
  people: Person[]
  /** Each person's usual monthly pay before any step; null with no history. */
  basePay: Record<Person, number | null>
  steps: IncomeStep[]
}): YearIncome {
  const months = yearMonths(args.year)
  const byPerson: Record<Person, number[]> = {}
  for (const p of args.people) {
    byPerson[p] = months.map((m) => roundMoney(payInMonth(p, m, args.basePay[p] ?? null, args.steps)))
  }
  const total = months.map((_, i) => roundMoney(args.people.reduce((sum, p) => sum + byPerson[p][i], 0)))
  return { months, byPerson, total, yearTotal: roundMoney(total.reduce((a, b) => a + b, 0)) }
}

export interface RaiseEffect {
  /** What the raises add per month over pay without them, aligned with the year's months. */
  perMonth: number[]
  /** What they add over the year. */
  extra: number
  /** The part planned to be saved, and the rest. */
  toSave: number
  toSpend: number
}

/**
 * What the year's raises bring, and how it splits between saving and
 * spending. Pay is compared with and without the steps marked as a raise, so
 * a raise that a later step (turning 26) cuts into counts only what's left of
 * it. The "save half the raise" rule is the default share: spending that
 * grows with every raise is what keeps people from ever getting ahead.
 */
export function raiseEffect(args: {
  year: number
  people: Person[]
  basePay: Record<Person, number | null>
  steps: IncomeStep[]
  /** Percent of the extra to save, 0–100. */
  saveShare: number
}): RaiseEffect {
  const withRaise = yearIncome(args)
  const without = yearIncome({ ...args, steps: args.steps.filter((s) => s.reason !== 'raise') })
  const perMonth = withRaise.total.map((t, i) => roundMoney(t - without.total[i]))
  const extra = roundMoney(perMonth.reduce((a, b) => a + b, 0))
  const share = Math.min(Math.max(args.saveShare, 0), 100) / 100
  const toSave = Math.round(extra * share)
  return { perMonth, extra, toSave, toSpend: roundMoney(extra - toSave) }
}

export type MilestoneKind =
  /** Turned 26: pay after the birthday is taxed. */
  | 'pit_relief_ends'
  /** On a contract of mandate, ZUS and health contributions start. */
  | 'zus_starts'
  /** Studies end on a contract of employment: pay doesn't change because of it. */
  | 'student_ends_no_change'

export interface PayMilestone {
  person: Person
  kind: MilestoneKind
  /** The first month whose pay is affected. */
  month: MonthKey
  /** Whether new pay has to be entered for it. */
  needsStep: boolean
  /** A step for that person near the month (one month either way) is already entered. */
  covered: boolean
}

/** Close enough: pay for a month often arrives at the end of the month before or the start of the next. */
const near = (a: MonthKey, b: MonthKey) => a >= shiftMonth(b, -1) && a <= shiftMonth(b, 1)

/**
 * The months in `year` when someone's net pay changes because of their age
 * or the end of their studies, so the year screen can ask for the new pay.
 * A change counts from the month after the event: the birthday's own month is
 * mostly paid before it.
 */
export function payMilestones(year: number, facts: YearPersonFacts[], steps: IncomeStep[]): PayMilestone[] {
  const months = new Set(yearMonths(year))
  const out: PayMilestone[] = []
  const add = (person: Person, kind: MilestoneKind, month: MonthKey, needsStep: boolean) => {
    if (!months.has(month)) return
    const covered = steps.some((s) => s.person === person && near(s.from, month))
    out.push({ person, kind, month, needsStep, covered })
  }

  for (const f of facts) {
    const relief = f.contract !== 'b2b'
    if (f.turns26 && relief) add(f.person, 'pit_relief_ends', shiftMonth(f.turns26, 1), true)

    if (f.contract === 'mandate') {
      // the student exemption lasts to 26 at most
      const ends = [f.studentUntil, f.turns26].filter((m): m is string => !!m).sort()[0]
      if (ends) add(f.person, 'zus_starts', shiftMonth(ends, 1), true)
    } else if (f.contract === 'employment' && f.studentUntil) {
      add(f.person, 'student_ends_no_change', shiftMonth(f.studentUntil, 1), false)
    }
  }
  // in a month with both, ZUS first: it's the bigger change
  const order: MilestoneKind[] = ['zus_starts', 'pit_relief_ends', 'student_ends_no_change']
  return out.sort((a, b) => a.month.localeCompare(b.month) || order.indexOf(a.kind) - order.indexOf(b.kind))
}
