import type { ContractKind } from '../types'

/*
 * Net pay from gross under Polish rules, month by month through a year.
 * The year plan uses it to say what pay becomes when someone turns 26, stops
 * being a student, crosses a yearly limit or gets a raise, instead of asking
 * for the new net figure.
 *
 * What it covers, per month of pay:
 *
 * - Social contributions (ZUS) paid by the person: pension 9.76%, disability
 *   1.5%, sickness 2.45% on a contract of employment. On a contract of
 *   mandate sickness is voluntary and left out. Pension and disability stop
 *   for the rest of the year once the year's pay reaches the cap (30 times
 *   the average wage).
 * - Health contribution: 9% of gross minus social contributions. Not
 *   deductible from PIT.
 * - PIT advance: taxable base = gross − social − costs of earning (250 zł a
 *   month on a contract of employment, 20% of gross − social on a contract
 *   of mandate), rounded to whole złoty; 12%, 32% above 120,000 zł of base in
 *   the year; minus 300 zł a month with PIT-2 filed; rounded to whole złoty.
 * - The PIT relief for the young: pay up to and including the 26th
 *   birthday is exempt, up to 85,528 zł earned in the year; above that it's
 *   taxed. Pay counts in the month it's for, and the birthday's month is
 *   still exempt.
 * - A student under 26 on a contract of mandate pays no ZUS and no health
 *   contribution, through the month their status ends (or they turn 26).
 *
 * Not covered: business income (B2B), commuting costs (300 zł), bonuses,
 * benefits in kind, PPK, the yearly tax return. It's an estimate to plan
 * with; the payslip is the truth.
 */

export interface PayRules {
  pension: number
  disability: number
  sickness: number
  health: number
  /** Costs of earning a month on a contract of employment. */
  employmentCosts: number
  /** Costs of earning on a contract of mandate, share of gross − social. */
  mandateCosts: number
  /** Yearly tax base taxed at the lower rate. */
  threshold: number
  lowRate: number
  highRate: number
  /** Tax-reducing amount a month with PIT-2 (30,000 zł × 12% ÷ 12). */
  monthlyRelief: number
  /** Pay exempt under the relief for the young, a year. */
  youngLimit: number
  /** Pay a year on which pension and disability contributions are due. */
  zusCap: number
}

/**
 * The rules by year. A year that isn't listed uses the latest one; add the
 * new cap (announced each autumn) when it's known.
 */
export const PAY_RULES: Record<number, PayRules> = {
  2026: {
    pension: 0.0976,
    disability: 0.015,
    sickness: 0.0245,
    health: 0.09,
    employmentCosts: 250,
    mandateCosts: 0.2,
    threshold: 120_000,
    lowRate: 0.12,
    highRate: 0.32,
    monthlyRelief: 300,
    youngLimit: 85_528,
    zusCap: 282_600,
  },
}

export function rulesFor(year: number): PayRules {
  const known = Object.keys(PAY_RULES).map(Number).sort((a, b) => a - b)
  const use = known.filter((y) => y <= year).pop() ?? known[0]
  return PAY_RULES[use]
}

/** Contracts the calculator understands. */
export const isCalculable = (c: ContractKind | null): c is 'employment' | 'mandate' =>
  c === 'employment' || c === 'mandate'

export interface PersonPayFacts {
  contract: 'employment' | 'mandate'
  /** YYYY-MM of the 26th birthday; null when not known (taken as already 26). */
  turns26: string | null
  /** YYYY-MM the student status ends; null: not a student. */
  studentUntil: string | null
  /** PIT-2 filed with the employer: the tax-reducing amount each month. */
  pit2: boolean
}

export interface MonthPay {
  gross: number
  social: number
  health: number
  tax: number
  net: number
}

const r2 = (x: number) => Math.round(x * 100) / 100

/** Before or in the birthday's month: the relief for the young still applies. */
const young = (f: PersonPayFacts, month: string) => f.turns26 !== null && month <= f.turns26
/** A student under 26 on a contract of mandate: no ZUS, no health contribution. */
const studentExempt = (f: PersonPayFacts, month: string) =>
  f.contract === 'mandate' && f.studentUntil !== null && month <= f.studentUntil && young(f, month)

/**
 * Net pay for each month of `year` from the gross for each month (an array
 * of twelve). The yearly limits (relief, ZUS cap, tax threshold) build up
 * from January, also across a change of contract: `contracts` gives a month
 * its own contract (from a change in pay), else `f.contract` holds.
 */
export function netSchedule(
  year: number,
  gross: number[],
  facts: PersonPayFacts,
  contracts?: ('employment' | 'mandate' | null)[],
): MonthPay[] {
  const R = rulesFor(year)
  let zusBase = 0
  let exemptSoFar = 0
  let taxBaseSoFar = 0
  return gross.map((g, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`
    const own = contracts?.[i]
    const f = own ? { ...facts, contract: own } : facts
    if (g <= 0) return { gross: 0, social: 0, health: 0, tax: 0, net: 0 }

    let social = 0
    let health = 0
    if (!studentExempt(f, month)) {
      // pension and disability only on pay up to the year's cap
      const capped = Math.max(Math.min(g, R.zusCap - zusBase), 0)
      zusBase += g
      social = r2(capped * (R.pension + R.disability) + (f.contract === 'employment' ? g * R.sickness : 0))
      health = r2((g - social) * R.health)
    }

    // the part of the pay the relief for the young still covers
    let exempt = 0
    if (young(f, month)) {
      exempt = Math.min(g, Math.max(R.youngLimit - exemptSoFar, 0))
      exemptSoFar += exempt
    }
    const taxedShare = (g - exempt) / g
    let tax = 0
    if (taxedShare > 0) {
      const afterSocial = (g - social) * taxedShare
      const costs = f.contract === 'employment' ? R.employmentCosts * taxedShare : afterSocial * R.mandateCosts
      const base = Math.max(Math.round(afterSocial - costs), 0)
      const low = Math.max(Math.min(base, R.threshold - taxBaseSoFar), 0)
      taxBaseSoFar += base
      const due = low * R.lowRate + (base - low) * R.highRate - (f.pit2 ? R.monthlyRelief : 0)
      tax = Math.max(Math.round(due), 0)
    }
    return { gross: g, social, health, tax, net: r2(g - social - health - tax) }
  })
}

/**
 * The gross that gives `net` in `month`, for someone in the situation they
 * are in then, at the start of a year (no yearly limit reached yet). For
 * turning today's net pay into the gross the calculator works from.
 */
export function grossFromNet(net: number, month: string, f: PersonPayFacts): number {
  if (net <= 0) return 0
  const year = Number(month.slice(0, 4))
  const index = Number(month.slice(5)) - 1
  const netAt = (g: number) => netSchedule(year, Array.from({ length: 12 }, (_, i) => (i === index ? g : 0)), f)[index].net
  let lo = net
  let hi = net * 2 + 1000
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2
    if (netAt(mid) < net) lo = mid
    else hi = mid
  }
  return Math.round(hi)
}
