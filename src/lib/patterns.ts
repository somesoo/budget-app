import type { Expense } from '../types'
import { monthKeyOfDate, roundMoney, shiftMonth, type MonthKey } from './calculations'

/*
 * Patterns in past spending: what comes back every month for about the same
 * amount, what came once a year, which months cost more than usual. Used by
 * the month planner's suggestions and by the year plan, so both read the
 * history the same way. Arithmetic only.
 */

/** Months looked at for "keeps running over / under", and for a cost that comes every month. */
export const STREAK = 3
/** A bill counts as yearly from this size, or this share of a typical month. */
const ANNUAL_MIN = 100
const ANNUAL_MIN_SHARE = 0.2
/** Same month last year above typical by this much reads as seasonal. */
const SEASONAL_RATIO = 1.3
const SEASONAL_MIN = 100

/** The same month last year clearly above a typical one: December, holidays, a season. */
export const isSeasonal = (ly: number | null, typical: number | null) =>
  ly !== null && typical !== null && ly > typical * SEASONAL_RATIO && ly - typical >= SEASONAL_MIN

export const normalizeNote = (note: string) => note.trim().toLowerCase().replace(/\s+/g, ' ')

export function quantile(xs: number[], q: number): number {
  const sorted = [...xs].sort((a, b) => a - b)
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

export interface Bill {
  categoryId: string
  note: string
  amount: number
}

/**
 * Bills paid in the target's calendar month a year ago that haven't come
 * back since: insurance, a yearly subscription, gifts. Big enough to matter
 * and named (a note), so the suggestion can say what it was.
 */
export function annualBills(expenses: Expense[], target: MonthKey, months: MonthKey[]): Bill[] {
  const lastYear = shiftMonth(target, -12)
  const seenLater = new Set<string>()
  const byKey = new Map<string, Bill>()
  const typicalBy = new Map<string, number>()

  const monthCount = Math.max(months.length, 1)
  for (const e of expenses)
    typicalBy.set(e.category_id, (typicalBy.get(e.category_id) ?? 0) + e.amount / monthCount)

  for (const e of expenses) {
    if (!e.note) continue
    const key = `${e.category_id}:${normalizeNote(e.note)}`
    const m = monthKeyOfDate(e.expense_date)
    if (m === lastYear) {
      const bill = byKey.get(key) ?? { categoryId: e.category_id, note: e.note.trim(), amount: 0 }
      bill.amount = roundMoney(bill.amount + e.amount)
      byKey.set(key, bill)
    } else if (m > lastYear) {
      seenLater.add(key)
    }
  }

  return [...byKey.entries()]
    .filter(([key]) => !seenLater.has(key))
    .map(([, bill]) => bill)
    .filter(
      (bill) =>
        bill.amount >= ANNUAL_MIN &&
        bill.amount >= (typicalBy.get(bill.categoryId) ?? 0) * ANNUAL_MIN_SHARE,
    )
    .sort((a, b) => b.amount - a.amount)
}

export interface Recurring extends Bill {
  /** How many of the last months it showed up in. */
  months: number
}

/**
 * Payments that come once every month for about the same amount (a
 * subscription, a phone plan, rent): the part of a plan that's already certain.
 */
export function recurringCosts(expenses: Expense[], months: MonthKey[]): Recurring[] {
  const recent = months.slice(-STREAK)
  if (recent.length < STREAK) return []
  const inRecent = new Set(recent)

  const byKey = new Map<
    string,
    { bill: Bill; perMonth: Map<MonthKey, number>; count: Map<MonthKey, number> }
  >()
  for (const e of expenses) {
    const m = monthKeyOfDate(e.expense_date)
    if (!e.note || !inRecent.has(m)) continue
    const key = `${e.category_id}:${normalizeNote(e.note)}`
    let row = byKey.get(key)
    if (!row) {
      row = {
        bill: { categoryId: e.category_id, note: e.note.trim(), amount: 0 },
        perMonth: new Map(),
        count: new Map(),
      }
      byKey.set(key, row)
    }
    row.perMonth.set(m, (row.perMonth.get(m) ?? 0) + e.amount)
    row.count.set(m, (row.count.get(m) ?? 0) + 1)
  }

  const out: Recurring[] = []
  for (const { bill, perMonth, count } of byKey.values()) {
    if (perMonth.size < STREAK) continue
    // a bill is paid once a month; a shop visited now and then isn't one, even when the sums match
    if ([...count.values()].some((c) => c > 1)) continue
    const amounts = recent.map((m) => perMonth.get(m) ?? 0)
    const mid = quantile(amounts, 0.5)
    // "about the same": every month within 15% of the middle one
    if (mid <= 0 || amounts.some((x) => Math.abs(x - mid) > mid * 0.15)) continue
    out.push({ ...bill, amount: roundMoney(amounts[amounts.length - 1]), months: perMonth.size })
  }
  return out.sort((a, b) => b.amount - a.amount)
}
