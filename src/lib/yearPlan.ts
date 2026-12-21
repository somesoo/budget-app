import type {
  BudgetPlan,
  Category,
  Expense,
  IncomeStep,
  Person,
  RecurringCost,
  YearAdjustment,
  YearPersonFacts,
  YearPlan,
} from '../types'
import { monthKeyOfDate, roundMoney, shiftMonth, type MonthKey } from './calculations'
import { annualBills, isSeasonal, normalizeNote, quantile } from './patterns'
import { isCalculable, netSchedule, type MonthPay, type PersonPayFacts } from './plPay'
import { sameCalendarMonth, type PlanBaseline } from './planning'
import { addMonths } from './recurring'
import { monthsBetween, type GoalSummary } from './savings'

/*
 * Planning a calendar year. Like the rest of lib/, arithmetic only: the year
 * screen shows these numbers, and none of them comes from the AI.
 *
 * Pay comes in two ways. With a gross monthly figure on a contract of
 * employment or of mandate, the net pay of every month is worked out by Polish
 * rules (lib/plPay.ts): ZUS and health contribution, costs of earning, PIT
 * 12%/32%, the relief for the young up to 85,528 zł and up to the month of the
 * 26th birthday, and the student on mandate paying no contributions. Without
 * gross (or on B2B) pay is taken net, as entered, and the app only says *when*
 * Polish pay changes, so it can ask for the new figure at the right month:
 *
 * - Turning 26 ends the PIT relief for the young (zerowy PIT, "ulga dla
 *   młodych"): pay received after the birthday is taxed. It covers a contract
 *   of employment and of mandate, not business income (B2B).
 * - A student under 26 on a contract of mandate (umowa zlecenie) pays no ZUS
 *   or health contribution. When the student status ends, or at 26, whichever
 *   comes first, they start: net pay drops by a good part. On a contract of
 *   employment the student status changes nothing.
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
  /**
   * Per person, the month's pay worked out from gross (lib/plPay), or null
   * for a month whose net was entered as it is. Null for the whole person
   * when none of their months is worked out.
   */
  computed: Record<Person, (MonthPay | null)[] | null>
  /** The household's net pay per month. */
  total: number[]
  /** The household's net pay over the year. */
  yearTotal: number
}

/**
 * Net pay month by month for the year, per person and together.
 *
 * A person with a gross pay and a contract the calculator knows has their
 * net worked out from it for each month, with the yearly limits building up
 * from January; a step with a gross changes the gross from its month. A
 * step with only a net sets the net outright from its month, as does
 * everything for someone without a gross (their usual pay from history
 * until then).
 */
export function yearIncome(args: {
  year: number
  people: Person[]
  /** Each person's usual monthly pay before any step; null with no history. */
  basePay: Record<Person, number | null>
  steps: IncomeStep[]
  facts?: YearPersonFacts[]
}): YearIncome {
  const months = yearMonths(args.year)
  const byPerson: Record<Person, number[]> = {}
  const computed: Record<Person, (MonthPay | null)[] | null> = {}
  const ordered = byMonth(args.steps)
  for (const p of args.people) {
    const f = args.facts?.find((x) => x.person === p) ?? null
    // the contract may change with a step; the calculator needs only the dates and PIT-2
    const calc: PersonPayFacts | null = f
      ? { contract: 'employment', turns26: f.turns26, studentUntil: f.studentUntil, pit2: f.pit2 }
      : null
    const gross = months.map(() => 0)
    const contracts: ('employment' | 'mandate' | null)[] = months.map(() => null)
    const manual = months.map((m, i) => {
      let contract = f?.contract ?? null
      let state: { gross: number } | { net: number } =
        f?.gross && isCalculable(contract) ? { gross: f.gross } : { net: args.basePay[p] ?? 0 }
      for (const { s } of ordered) {
        if (s.person !== p || s.from > m) continue
        if (s.contract) contract = s.contract
        if (s.gross && isCalculable(contract)) state = { gross: s.gross }
        else if (!s.gross || s.net > 0) state = { net: s.net }
      }
      if ('gross' in state && calc && isCalculable(contract)) {
        gross[i] = state.gross
        contracts[i] = contract
        return null
      }
      // gross carried onto B2B with no net given (the form asks for net there): the best guess left
      return 'net' in state ? state.net : state.gross
    })
    const schedule = calc && gross.some((g) => g > 0) ? netSchedule(args.year, gross, calc, contracts) : null
    computed[p] = schedule ? schedule.map((x, i) => (manual[i] === null ? x : null)) : null
    byPerson[p] = months.map((_, i) => roundMoney(manual[i] ?? schedule?.[i].net ?? 0))
  }
  const total = months.map((_, i) => roundMoney(args.people.reduce((sum, p) => sum + byPerson[p][i], 0)))
  return { months, byPerson, computed, total, yearTotal: roundMoney(total.reduce((a, b) => a + b, 0)) }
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
  facts?: YearPersonFacts[]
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
  /** Still under 26, but the year's pay passed the relief's limit: taxed from here. */
  | 'relief_limit'

export interface PayMilestone {
  person: Person
  kind: MilestoneKind
  /** The first month whose pay is affected. */
  month: MonthKey
  /** Whether new pay has to be entered for it (not when it's worked out from gross). */
  needsStep: boolean
  /** Its new pay is known: worked out from gross, or a step entered near the month. */
  covered: boolean
  /** Net pay the month before and in it, when worked out from gross. */
  before: number | null
  after: number | null
}

/** The contract `person` is paid on in `month`: their own, or the latest change's. */
export function contractAt(facts: YearPersonFacts, steps: IncomeStep[], month: MonthKey) {
  let c = facts.contract
  for (const { s } of byMonth(steps)) if (s.person === facts.person && s.from <= month && s.contract) c = s.contract
  return c
}

/** Close enough: pay for a month often arrives at the end of the month before or the start of the next. */
const near = (a: MonthKey, b: MonthKey) => a >= shiftMonth(b, -1) && a <= shiftMonth(b, 1)

/**
 * The months in `year` when someone's net pay changes because of their age,
 * the end of their studies or the relief's yearly limit. A change counts from
 * the month after the event: the birthday's own month is still exempt.
 *
 * With `income`, a person whose pay is worked out from gross needs nothing
 * entered: the milestone says what net pay goes from and to.
 */
export function payMilestones(
  year: number,
  facts: YearPersonFacts[],
  steps: IncomeStep[],
  income?: YearIncome,
): PayMilestone[] {
  const months = yearMonths(year)
  const out: PayMilestone[] = []
  const add = (person: Person, kind: MilestoneKind, month: MonthKey, needsStep: boolean) => {
    const i = months.indexOf(month)
    if (i < 0) return
    const auto = income?.computed[person]?.[i] ?? null
    const pay = income?.byPerson[person]
    if (auto && pay) {
      out.push({ person, kind, month, needsStep: false, covered: true, before: i > 0 ? pay[i - 1] : null, after: pay[i] })
      return
    }
    const covered = steps.some((s) => s.person === person && near(s.from, month))
    out.push({ person, kind, month, needsStep, covered, before: null, after: null })
  }

  for (const f of facts) {
    const at = (m: MonthKey) => contractAt(f, steps, m)
    if (f.turns26 && at(shiftMonth(f.turns26, 1)) !== 'b2b') add(f.person, 'pit_relief_ends', shiftMonth(f.turns26, 1), true)

    if (f.studentUntil) {
      // the student exemption lasts to 26 at most
      const ends = [f.studentUntil, f.turns26].filter((m): m is string => !!m).sort()[0]
      // on mandate before and after: contributions start. A move to employment
      // that same month is a change of its own, already in the list.
      const before = at(ends)
      const after = at(shiftMonth(ends, 1))
      if (before === 'mandate' && after === 'mandate') add(f.person, 'zus_starts', shiftMonth(ends, 1), true)
      else if (before === 'employment' && after === 'employment')
        add(f.person, 'student_ends_no_change', shiftMonth(f.studentUntil, 1), false)
    }

    // the first month taxed while still under 26: the year's pay went past the limit
    const schedule = income?.computed[f.person]
    if (schedule && f.turns26) {
      const i = schedule.findIndex((x, k) => x !== null && x.tax > 0 && months[k] <= f.turns26!)
      if (i >= 0) add(f.person, 'relief_limit', months[i], false)
    }
  }
  // in a month with several, the bigger change first
  const order: MilestoneKind[] = ['zus_starts', 'relief_limit', 'pit_relief_ends', 'student_ends_no_change']
  return out.sort((a, b) => a.month.localeCompare(b.month) || order.indexOf(a.kind) - order.indexOf(b.kind))
}

/* ---------- the year, month by month ---------- */

/** The dates a regular cost falls due in `year`. */
export function dueDatesInYear(c: Pick<RecurringCost, 'due_on' | 'every_months'>, year: number): string[] {
  const first = `${year}-01-01`
  const last = `${year}-12-31`
  // step back from due_on to before the year, then forward through it
  const back = Math.ceil(Math.max(monthsBetween(`${year}-01`, c.due_on.slice(0, 7)), 0) / c.every_months) + 1
  const out: string[] = []
  for (let k = -back; ; k++) {
    const d = addMonths(c.due_on, k * c.every_months)
    if (d > last) break
    if (d >= first) out.push(d)
  }
  return out
}

export type YearEventKind =
  /** A regular cost paid less often than monthly, due that month. */
  | 'bill'
  /**
   * Paid in that calendar month a year ago and not since, not entered as a
   * regular cost: a question for the household ("will it come again?"), not
   * counted until answered: as a regular cost, or a one-off change.
   */
  | 'detected_bill'
  /** A savings goal's target date: the money is meant to be there, and often spent. */
  | 'goal'

export interface YearEvent {
  month: MonthKey
  kind: YearEventKind
  name: string
  amount: number
  categoryId: string | null
  /** The regular cost or the goal it comes from. */
  refId: string | null
  /** A detected bill's key, "<category>:<note>", for answering it. */
  key?: string
  /** A detected bill: the month it was paid last year. */
  seenIn?: MonthKey
}

export type MonthStatus = 'past' | 'current' | 'future'

/** What happened in a month of the year so far, for plan against actual. */
export interface MonthActual {
  spent: number
  byCategory: Record<string, number>
  /** Pay and one-offs logged for the month. */
  income: number
  /** Put into savings: deposits minus withdrawals. */
  saved: number
}

export interface YearMonth {
  month: MonthKey
  status: MonthStatus
  /** The month has a plan of its own, whose limits and income win over the forecast. */
  planned: boolean
  income: number
  /** Monthly categories and bills, as forecast (or as spent, in a past month). */
  spending: number
  /** The same in a pricier month: each category at its 75th percentile of the last six. */
  spendingHigh: number
  byCategory: Record<string, number>
  /** Known bills with no category, and adjustments not tied to one. */
  other: number
  /** Put aside: the month's plan, else what dated goals need plus the raise's share. */
  savings: number
  /** income − spending − savings; below zero the month comes up short. */
  leftover: number
  /** The year's leftovers added up to this month. */
  cumulative: number
  actual: MonthActual | null
}

export interface YearForecast {
  months: YearMonth[]
  events: YearEvent[]
  totals: { income: number; spending: number; spendingHigh: number; savings: number; leftover: number }
  /** Months whose leftover is below zero. */
  short: MonthKey[]
}

const whole = (x: number) => Math.round(x)
const median = (xs: number[]) => (xs.length ? quantile(xs, 0.5) : null)

/**
 * A category's usual month, robust to a single big bill: the middle of the
 * last three months, so a yearly payment that fell into one of them isn't
 * expected again. Known bills are added on their own months instead.
 */
function usual(history: number[]): number | null {
  return median(history.slice(-3))
}

/**
 * The year month by month. Each category's forecast is the larger of:
 *
 * - its usual month (see `usual`), grown by inflation since now, plus the
 *   bills known to fall due that month in it (regular costs paid less often
 *   than monthly, and yearly bills found in the history);
 * - what the same calendar month cost the last time, when that ran clearly
 *   above usual (December's presents): seasonality the bills don't explain.
 *
 * Taking the larger rather than the sum keeps a bill that made last
 * December pricey from counting twice. A month with its own plan uses the
 * plan's limits and income; past months use what was logged. Monthly
 * regular costs are part of their category's usual month already, so only
 * the rarer ones are added.
 */
export function yearForecast(args: {
  year: number
  now: MonthKey
  /** Monthly categories to forecast (projects are paid from savings). */
  categories: Category[]
  baseline: PlanBaseline
  /** Expenses of the baseline's complete months, for yearly bills. */
  historyExpenses: Expense[]
  recurring: RecurringCost[]
  plans: BudgetPlan[]
  /** Net pay per month, from yearIncome. */
  income: number[]
  /** What the raise adds per month, and the share of it to save (0–100). */
  raisePerMonth: number[]
  raiseSaveShare: number
  goals: GoalSummary[]
  adjustments: YearAdjustment[]
  /** Detected bills answered "a one-off": not asked about again. */
  dismissed?: string[]
  /** Percent a year. */
  inflation: number
  /** Logged so far, per month of the year up to now. */
  actuals: Record<MonthKey, MonthActual>
}): YearForecast {
  const { year, now, baseline } = args
  const months = yearMonths(year)
  const planOf = new Map(args.plans.map((p) => [p.month, p]))
  const histOf = new Map(baseline.categories.map((b) => [b.category.id, b]))
  const share = Math.min(Math.max(args.raiseSaveShare, 0), 100) / 100

  // the bills of the year; monthly ones without a category count in the
  // months' spending but aren't "big expenses of the year" worth listing
  const events: YearEvent[] = []
  const monthlyBills: YearEvent[] = []
  const rare = args.recurring.filter((c) => !c.archived && c.every_months > 1)
  for (const c of args.recurring) {
    if (c.archived) continue
    // a monthly one with a category is in that category's usual month already
    if (c.every_months === 1 && c.category_id) continue
    for (const d of dueDatesInYear(c, year)) {
      ;(c.every_months === 1 ? monthlyBills : events).push({ month: d.slice(0, 7), kind: 'bill', name: c.name, amount: c.amount, categoryId: c.category_id, refId: c.id })
    }
  }
  // a yearly bill shows up in one month of the history; one seen in several
  // (rent whose month is still running) is a regular expense, not a yearly one
  const monthsOfNote = new Map<string, Set<MonthKey>>()
  for (const e of args.historyExpenses) {
    if (!e.note) continue
    const key = `${e.category_id}:${normalizeNote(e.note)}`
    let set = monthsOfNote.get(key)
    if (!set) monthsOfNote.set(key, (set = new Set()))
    set.add(monthKeyOfDate(e.expense_date))
  }
  const once = (b: { categoryId: string; note: string }) =>
    (monthsOfNote.get(`${b.categoryId}:${normalizeNote(b.note)}`)?.size ?? 0) <= 1
  // a one-off purchase a year ago is mostly noise (shoes, a gift); only one
  // big next to a usual month is worth expecting again
  const histMonths = Math.max(baseline.months.length, 1)
  const usualMonth = args.historyExpenses.reduce((sum, e) => sum + e.amount, 0) / histMonths
  const bigEnough = (b: { amount: number }) => b.amount >= Math.max(DETECTED_MIN, usualMonth * DETECTED_MIN_SHARE)
  for (const m of months) {
    if (m < now) continue
    for (const b of annualBills(args.historyExpenses, m, baseline.months).filter((b) => once(b) && bigEnough(b))) {
      const known = rare.some(
        (c) =>
          dueDatesInYear(c, year).some((d) => d.startsWith(m)) &&
          (c.category_id === b.categoryId || normalizeNote(c.name) === normalizeNote(b.note)),
      )
      const key = `${b.categoryId}:${normalizeNote(b.note)}`
      // an answered one: a regular cost now (known), a change entered for it, or a one-off
      const answered =
        args.dismissed?.includes(key) ||
        args.adjustments.some((a) => a.month === m && a.note !== null && normalizeNote(a.note) === normalizeNote(b.note))
      if (!known && !answered)
        events.push({ month: m, kind: 'detected_bill', name: b.note, amount: b.amount, categoryId: b.categoryId, refId: null, key, seenIn: shiftMonth(m, -12) })
    }
  }
  for (const g of args.goals) {
    const d = g.goal.target_date
    if (!g.goal.archived && d && d.startsWith(String(year)) && g.goal.target_amount > 0) {
      events.push({ month: d.slice(0, 7), kind: 'goal', name: g.goal.name, amount: g.goal.target_amount, categoryId: null, refId: g.goal.id })
    }
  }
  events.sort((a, b) => a.month.localeCompare(b.month) || b.amount - a.amount)
  // only what's certain counts; a big month last year is still in the
  // same-calendar-month rule below
  const counted = [...events.filter((e) => e.kind === 'bill'), ...monthlyBills]

  // what dated goals need a month, from now until their date
  const goalNeed = (m: MonthKey) =>
    args.goals.reduce((sum, g) => {
      const st = g.status
      const d = g.goal.target_date
      if (g.goal.archived || !d || (st.kind !== 'on-track' && st.kind !== 'behind')) return sum
      return m >= now && m <= d.slice(0, 7) ? sum + st.neededPerMonth : sum
    }, 0)

  let cumulative = 0
  const out: YearMonth[] = months.map((m, i) => {
    const status: MonthStatus = m < now ? 'past' : m === now ? 'current' : 'future'
    const plan = planOf.get(m) ?? null
    const actual = args.actuals[m] ?? null
    const grow = Math.pow(1 + args.inflation / 100, Math.max(monthsBetween(now, m), 0) / 12)
    const monthEvents = counted.filter((e) => e.month === m && e.kind !== 'goal')

    const byCategory: Record<string, number> = {}
    let high = 0
    for (const c of args.categories) {
      const b = histOf.get(c.id)
      const history = b?.history ?? []
      const base = usual(history) ?? 0
      const p75 = history.length ? quantile(history.slice(-6), 0.75) : 0
      const known = monthEvents.filter((e) => e.categoryId === c.id).reduce((s, e) => s + e.amount, 0)
      const last = sameCalendarMonth(baseline.months, history, m)
      const seasonal = isSeasonal(last, b?.typical ?? null) ? last! * grow : 0
      const adjust = plan ? 0 : args.adjustments.filter((a) => a.month === m && a.category_id === c.id).reduce((s, a) => s + a.amount, 0)
      let value = Math.max(base * grow + known, seasonal) + adjust
      let valueHigh = Math.max(Math.max(base, p75) * grow + known, seasonal) + adjust
      // a month's plan is the commitment: its limit, or the category's default as everywhere else
      if (plan) value = valueHigh = plan.limits[c.id] ?? c.monthly_limit
      if (status === 'past' && actual) value = valueHigh = actual.byCategory[c.id] ?? 0
      else if (status === 'current' && actual) {
        value = Math.max(value, actual.byCategory[c.id] ?? 0)
        valueHigh = Math.max(valueHigh, value)
      }
      byCategory[c.id] = whole(Math.max(value, 0))
      high += Math.max(valueHigh, 0)
    }

    const known = new Set(args.categories.map((c) => c.id))
    const other =
      status === 'past'
        ? 0
        : whole(
            monthEvents.filter((e) => !e.categoryId || !known.has(e.categoryId)).reduce((s, e) => s + e.amount, 0) +
              (plan ? 0 : args.adjustments.filter((a) => a.month === m && (!a.category_id || !known.has(a.category_id))).reduce((s, a) => s + a.amount, 0)),
          )
    const categoriesTotal = Object.values(byCategory).reduce((a, b) => a + b, 0)
    // in a past month everything logged counts, categories outside the forecast too
    const spending = status === 'past' && actual ? whole(actual.spent) : categoriesTotal + other
    const spendingHigh = status === 'past' && actual ? spending : whole(high) + other

    const forecastIncome = args.income[i] ?? 0
    const income = whole(
      status === 'past' && actual ? actual.income : plan && plan.income > 0 ? plan.income : forecastIncome,
    )
    const savings = whole(
      status === 'past' && actual
        ? actual.saved
        : plan
          ? plan.savings
          : goalNeed(m) + Math.max(args.raisePerMonth[i] ?? 0, 0) * share,
    )
    const leftover = income - spending - savings
    cumulative += leftover
    return {
      month: m,
      status,
      planned: !!plan,
      income,
      spending,
      spendingHigh,
      byCategory,
      other,
      savings,
      leftover,
      cumulative,
      actual,
    }
  })

  const sum = (f: (x: YearMonth) => number) => out.reduce((s, x) => s + f(x), 0)
  return {
    months: out,
    events,
    totals: {
      income: sum((x) => x.income),
      spending: sum((x) => x.spending),
      spendingHigh: sum((x) => x.spendingHigh),
      savings: sum((x) => x.savings),
      leftover: sum((x) => x.leftover),
    },
    short: out.filter((x) => x.leftover < 0).map((x) => x.month),
  }
}

/* ---------- a plan to start from ---------- */

/** Expected inflation when a year is first planned, percent. */
/** A yearly bill found in history counts from this much, and from this share of a usual month's spending. */
export const DETECTED_MIN = 500
export const DETECTED_MIN_SHARE = 0.05

export const DEFAULT_INFLATION = 4
/** "Save half the raise". */
export const DEFAULT_RAISE_SHARE = 50

export type YearDraft = Omit<YearPlan, 'updated_at'>

/** The saved plan, or a fresh one; either way one entry per person in the budget. */
export function yearDraftOf(year: number, saved: YearPlan | null, people: Person[]): YearDraft {
  return {
    year,
    inflation: saved?.inflation ?? DEFAULT_INFLATION,
    raise_save_share: saved?.raise_save_share ?? DEFAULT_RAISE_SHARE,
    people: people.map(
      (person) =>
        saved?.people.find((p) => p.person === person) ?? {
          person,
          turns26: null,
          studentUntil: null,
          contract: null,
          gross: null,
          pit2: true,
        },
    ),
    income_steps: saved?.income_steps ?? [],
    adjustments: saved?.adjustments ?? [],
    dismissed: saved?.dismissed ?? [],
    note: saved?.note ?? null,
  }
}
