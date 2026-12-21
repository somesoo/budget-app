import { CalendarDots, CaretRight } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import { useYearData } from '../../hooks/useYearData'
import { useYearPlan } from '../../hooks/useYearPlan'
import { t } from '../../i18n'
import { currentMonthKey, formatMoneyWhole, formatMonthName } from '../../lib/calculations'
import { personIds } from '../../lib/people'
import { cashOutlook, planningYear, yearDraftOf } from '../../lib/yearPlan'
import type { YearPlan } from '../../types'

export function YearBudgetCard() {
  const year = planningYear(currentMonthKey())
  const { data } = useYearPlan(year)
  return (
    <Link
      to="/year"
      data-tour="year"
      className="mb-6 flex w-full items-center gap-3 rounded-3xl bg-white/5 p-4 text-left ring-1 ring-white/10 transition hover:ring-white/25 active:scale-[0.99]"
    >
      <CalendarDots aria-hidden className="shrink-0 text-2xl text-accent-soft" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-white">
          {data?.plan ? t('year.title', { year }) : t('year.cardTitle')}
        </span>
        <span className="block text-sm text-slate-300">
          {data?.plan ? <SavedSummary plan={data.plan} /> : t('year.cardHelp')}
        </span>
      </span>
      <CaretRight aria-hidden className="shrink-0 text-xl text-muted" />
    </Link>
  )
}

function SavedSummary({ plan }: { plan: YearPlan }) {
  const { forecast, loading, error } = useYearData(yearDraftOf(plan.year, plan, personIds()))
  if (loading || error) return t('year.cardHelp')
  const gap = forecast.funding.reduce((sum, g) => sum + (g.nextPace === null ? g.gap : 0), 0)
  const { deficits, reserve } = cashOutlook(forecast.months)
  return (
    <>
      {t('year.cardSummary', { amount: formatMoneyWhole(forecast.totals.leftover) })}
      {gap > 0 && <span className="block text-amber-200">{t('year.fundingGap', { amount: formatMoneyWhole(gap) })}</span>}
      {deficits.length > 0 && (
        <span className="block text-amber-200">
          {t('year.firstShort', {
            month: formatMonthName(deficits[0].month),
            amount: formatMoneyWhole(-deficits[0].leftover),
          })}
          {reserve > 0 && ' · ' + t('year.cardReserve', { amount: formatMoneyWhole(reserve) })}
        </span>
      )}
    </>
  )
}
