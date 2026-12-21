import { Link } from 'react-router-dom'
import { t } from '../../i18n'
import { formatMoney as money, formatMonth, formatMonthShort } from '../../lib/calculations'
import { personLabel } from '../../lib/people'
import { alternativeDeadline, paymentGap } from '../../lib/yearFunding'
import { contractAt, type YearDraft, type YearForecast, type YearIncome } from '../../lib/yearPlan'

export function YearFunding({ draft, forecast, income }: {
  draft: YearDraft
  forecast: YearForecast
  income: YearIncome
}) {
  const { funding, months } = forecast
  const alternatives = funding.map((g) => alternativeDeadline(months, g))
  const gap = funding.reduce((s, g) => s + (g.nextPace === null ? g.gap : 0), 0)
  const pace = funding.reduce((s, g) => s + (g.nextPace ?? 0), 0)
  const invoices = draft.income_steps.flatMap((step, index) => {
    const facts = draft.people.find((p) => p.person === step.person)
    if (!facts || contractAt(facts, draft.income_steps, step.from) !== 'b2b') return []
    if (draft.income_steps.slice(index + 1).some((s) => s.person === step.person && s.from === step.from)) return []
    const i = months.findIndex((m) => m.month === step.from && m.status !== 'past')
    if (i < 0) return []
    const entry = income.entries.find((e) => e.month === step.from && e.person === step.person)
    const gap = entry?.pay != null || months[i].planned
      ? null
      : paymentGap(months, i, income.byPerson[step.person][i] - (entry?.extra ?? 0))
    const review = !step.invoice && !step.homeNetConfirmed
    return review || gap ? [{ step, gap, review }] : []
  })
  if (!funding.length && !invoices.length) return null
  return (
    <section className="grid gap-4 rounded-3xl bg-white/5 p-4 ring-1 ring-white/10">
      {invoices.map(({ step, gap, review }) => (
        <div key={step.person + step.from} className="grid gap-1 rounded-2xl bg-white/5 p-3 text-sm">
          <h3 className="font-semibold text-white">B2B · {personLabel(step.person)} · {formatMonth(step.from)}</h3>
          {review && <a className="text-amber-200 underline" href="#year-pay">{t('year.checkB2b')}</a>}
          {gap && (
            <p className="text-slate-300">{t('year.paymentGap', {
              need: money(gap.need), gap: money(gap.uncovered),
            })}</p>
          )}
        </div>
      ))}
      {funding.length > 0 && (
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold text-white">{t('year.fundingTitle')}</h2>
            <span className={gap > 0 ? 'text-amber-200' : 'text-positive'}>
              {gap > 0 ? t('year.fundingGap', { amount: money(gap) }) : t('year.fundingOK')}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">{t('year.goalFundingHint')}</p>
          {funding.map((g, index) => (
            <details key={g.id} className="mt-3 border-t border-white/10 pt-3 text-sm">
              <summary className="cursor-pointer text-white">
                {g.name} · {formatMonth(g.due)}
                <span className="ml-1 text-slate-300">{t('year.funded', { amount: money(g.funded) })}</span>
                {g.gap > 0 && (
                  <span className={g.nextPace === null ? 'block text-amber-200' : 'block text-xs text-slate-300'}>
                    {g.nextPace === null ? t('year.fundingGap', { amount: money(g.gap) })
                      : t('year.nextPace', { gap: money(g.gap), amount: money(g.nextPace) })}
                  </span>
                )}
                {g.nextPace === null && g.gap > 0 && (
                  <span className="block text-xs text-slate-300">
                    {alternatives[index]
                      ? t('year.alternativeDeadline', { month: formatMonth(alternatives[index]) })
                      : t('year.noAlternative')}
                  </span>
                )}
              </summary>
              <div className="my-3 flex flex-wrap gap-2 text-xs tabular-nums">
                {g.contributions.map((v, i) => v > 0 && (
                  <span key={i} className="rounded-lg bg-white/5 p-2">{formatMonthShort(months[i].month)} · {money(v)}</span>
                ))}
              </div>
              <Link to={'/savings/goal/' + g.id} className="text-accent-soft">{t('year.openGoal')}</Link>
            </details>
          ))}
          {pace > 0 && <p className="mt-4 text-sm text-slate-300">{t('year.combinedPace', { amount: money(pace) })}</p>}
        </div>
      )}
    </section>
  )
}
