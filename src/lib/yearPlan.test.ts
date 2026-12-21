import { describe, expect, it } from 'vitest'
import type { IncomeStep, YearPersonFacts } from '../types'
import { payInMonth, payMilestones, raiseEffect, yearIncome, yearMonths } from './yearPlan'

const step = (person: string, from: string, net: number, reason: IncomeStep['reason'] = 'raise'): IncomeStep => ({
  person,
  from,
  net,
  reason,
  note: null,
})

describe('yearMonths', () => {
  it('lists January to December', () => {
    const m = yearMonths(2027)
    expect(m).toHaveLength(12)
    expect(m[0]).toBe('2027-01')
    expect(m[11]).toBe('2027-12')
  })
})

describe('payInMonth', () => {
  it('uses the usual pay until a step, then the latest step', () => {
    const steps = [step('a', '2027-03', 6000), step('a', '2027-10', 5400, 'turns_26')]
    expect(payInMonth('a', '2027-02', 5000, steps)).toBe(5000)
    expect(payInMonth('a', '2027-03', 5000, steps)).toBe(6000)
    expect(payInMonth('a', '2027-12', 5000, steps)).toBe(5400)
  })

  it('takes a step from before the year, and the later-entered of two in a month', () => {
    const steps = [step('a', '2026-06', 4000), step('a', '2027-05', 4500), step('a', '2027-05', 4600)]
    expect(payInMonth('a', '2027-01', null, steps)).toBe(4000)
    expect(payInMonth('a', '2027-05', null, steps)).toBe(4600)
  })

  it("ignores other people's steps and counts no history as nothing", () => {
    expect(payInMonth('b', '2027-05', null, [step('a', '2027-01', 9000)])).toBe(0)
  })
})

describe('yearIncome', () => {
  it('adds up per person and for the household', () => {
    const r = yearIncome({
      year: 2027,
      people: ['a', 'b'],
      basePay: { a: 5000, b: 2000 },
      steps: [step('a', '2027-07', 6000)],
    })
    expect(r.byPerson.a[5]).toBe(5000)
    expect(r.byPerson.a[6]).toBe(6000)
    expect(r.total[0]).toBe(7000)
    expect(r.yearTotal).toBe(6 * 7000 + 6 * 8000)
  })
})

describe('raiseEffect', () => {
  it('splits the extra a raise brings by the share saved', () => {
    const r = raiseEffect({
      year: 2027,
      people: ['a'],
      basePay: { a: 5000 },
      steps: [step('a', '2027-04', 6000)],
      saveShare: 50,
    })
    expect(r.perMonth.slice(0, 3)).toEqual([0, 0, 0])
    expect(r.extra).toBe(9 * 1000)
    expect(r.toSave).toBe(4500)
    expect(r.toSpend).toBe(4500)
  })

  it('counts only what a later cut leaves of the raise', () => {
    // raise to 6000 in April, then pay after turning 26 is 5400 from October:
    // the later step sets pay outright, so from October the raise adds nothing
    // over the pay without it (which is the same 5400 step)
    const r = raiseEffect({
      year: 2027,
      people: ['a'],
      basePay: { a: 5000 },
      steps: [step('a', '2027-04', 6000), step('a', '2027-10', 5400, 'turns_26')],
      saveShare: 100,
    })
    expect(r.extra).toBe(6 * 1000)
    expect(r.toSave).toBe(6000)
    expect(r.toSpend).toBe(0)
  })
})

describe('payMilestones', () => {
  const facts = (f: Partial<YearPersonFacts> & { person: string }): YearPersonFacts => ({
    turns26: null,
    studentUntil: null,
    contract: null,
    ...f,
  })

  it('a student on a contract of mandate who finishes in June and turns 26 in September', () => {
    const m = payMilestones(2027, [facts({ person: 'me', contract: 'mandate', studentUntil: '2027-06', turns26: '2027-09' })], [])
    expect(m.map((x) => [x.kind, x.month])).toEqual([
      ['zus_starts', '2027-07'],
      ['pit_relief_ends', '2027-10'],
    ])
    expect(m.every((x) => x.needsStep && !x.covered)).toBe(true)
  })

  it('on a contract of employment, the end of studies changes nothing, turning 26 does', () => {
    const m = payMilestones(2027, [facts({ person: 'me', contract: 'employment', studentUntil: '2027-06', turns26: '2027-09' })], [])
    expect(m.map((x) => [x.kind, x.month, x.needsStep])).toEqual([
      ['student_ends_no_change', '2027-07', false],
      ['pit_relief_ends', '2027-10', true],
    ])
  })

  it('the student exemption ends at 26 even while still studying', () => {
    const m = payMilestones(2027, [facts({ person: 'w', contract: 'mandate', studentUntil: '2029-06', turns26: '2027-03' })], [])
    expect(m.map((x) => [x.kind, x.month])).toEqual([
      ['zus_starts', '2027-04'],
      ['pit_relief_ends', '2027-04'],
    ])
  })

  it('nothing for someone still studying and under 26 all year, or on B2B', () => {
    expect(
      payMilestones(2027, [
        facts({ person: 'w', contract: 'mandate', studentUntil: '2029-06', turns26: '2028-11' }),
        facts({ person: 'x', contract: 'b2b', turns26: '2027-05' }),
      ], []),
    ).toEqual([])
  })

  it('is covered once a step for that person is entered near the month', () => {
    const m = payMilestones(
      2027,
      [facts({ person: 'me', contract: 'employment', turns26: '2027-09' })],
      [step('me', '2027-09', 5400, 'turns_26'), step('other', '2027-10', 1)],
    )
    expect(m[0].covered).toBe(true)
  })

  it('a birthday in December moves the change into January, outside the year', () => {
    expect(payMilestones(2027, [facts({ person: 'me', contract: 'employment', turns26: '2027-12' })], [])).toEqual([])
  })
})
