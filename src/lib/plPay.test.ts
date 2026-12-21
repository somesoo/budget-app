import { describe, expect, it } from 'vitest'
import { grossFromNet, netSchedule, type PersonPayFacts } from './plPay'

const year = (g: number) => Array(12).fill(g)
const adult = (contract: 'employment' | 'mandate'): PersonPayFacts => ({ contract, turns26: '2010-01', studentUntil: null, pit2: true })

describe('netSchedule', () => {
  it('a contract of employment, 5,000 gross, over 26: the textbook 3,738.19 net', () => {
    const m = netSchedule(2026, year(5000), adult('employment'))[0]
    expect(m.social).toBe(685.5)
    expect(m.health).toBe(388.31)
    expect(m.tax).toBe(188)
    expect(m.net).toBe(3738.19)
  })

  it('a contract of mandate, 5,000 gross, over 26, no sickness contribution', () => {
    const m = netSchedule(2026, year(5000), adult('mandate'))[0]
    expect(m.social).toBe(563)
    expect(m.health).toBe(399.33)
    // base 4,437 − 20% = 3,549.60 → 3,550; 12% = 426 − 300 = 126
    expect(m.tax).toBe(126)
    expect(m.net).toBe(3911.67)
  })

  it('a student under 26 on a contract of mandate keeps the whole gross', () => {
    const f: PersonPayFacts = { contract: 'mandate', turns26: '2027-09', studentUntil: '2027-06', pit2: true }
    const s = netSchedule(2027, year(5000), f)
    expect(s[0].net).toBe(5000)
    expect(s[5].net).toBe(5000)
    // July: ZUS and health start, the relief for the young still covers PIT
    expect(s[6]).toMatchObject({ social: 563, health: 399.33, tax: 0, net: 4037.67 })
    // October: 26, taxed
    expect(s[9].net).toBe(3911.67)
  })

  it('the relief for the young stops at 85,528 zł in the year, birthday or not', () => {
    const f: PersonPayFacts = { contract: 'mandate', turns26: '2027-12', studentUntil: '2027-12', pit2: true }
    const s = netSchedule(2027, year(11_367), f)
    // seven months are 79,569; August crosses the limit, so part of it is taxed
    expect(s[6].tax).toBe(0)
    expect(s[7].tax).toBeGreaterThan(0)
    expect(s[7].tax).toBeLessThan(s[8].tax)
    // still a student: no ZUS, but the excess is taxed
    expect(s[8].social).toBe(0)
  })

  it('32% above 120,000 zł of tax base in the year', () => {
    const s = netSchedule(2026, year(20_000), adult('employment'))
    expect(s[0].tax).toBeLessThan(s[11].tax)
  })

  it('pension and disability stop at the yearly cap', () => {
    const s = netSchedule(2026, year(30_000), adult('employment'))
    // 282,600 is reached in October
    expect(s[0].social).toBeGreaterThan(s[11].social)
    expect(s[11].social).toBe(735) // sickness only
  })
})

describe('grossFromNet', () => {
  it('finds the gross behind a net pay', () => {
    expect(grossFromNet(3738.19, '2026-01', adult('employment'))).toBe(5000)
    const student: PersonPayFacts = { contract: 'mandate', turns26: '2027-09', studentUntil: '2027-06', pit2: true }
    expect(grossFromNet(11_367, '2026-12', student)).toBe(11_367)
  })
})
