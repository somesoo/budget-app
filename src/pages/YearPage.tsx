import { CaretLeft, CaretRight, Warning } from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { ChartCard, TooltipRow } from '../components/charts/ChartCard'
import { ColumnChart } from '../components/charts/ColumnChart'
import { Screen } from '../components/Screen'
import { Segments } from '../components/savings/fields'
import { EventsCard } from '../components/year/EventsCard'
import { PayCard } from '../components/year/PayCard'
import { useSaveYearPlan, useYearPlan } from '../hooks/useYearPlan'
import { useYearData } from '../hooks/useYearData'
import {
  currentMonthKey,
  formatMoneyWhole,
  formatMonthName,
  formatMonthShort,
} from '../lib/calculations'
import { personIds } from '../lib/people'
import type { YearPlan } from '../types'
import { t } from '../i18n'

type Draft = Omit<YearPlan, 'updated_at'>

/** From October on, the year being planned is the next one. */
const PLAN_NEXT_FROM_MONTH = 10
/** Expected inflation when a year is first planned, percent. */
const DEFAULT_INFLATION = 4
/** "Save half the raise". */
const DEFAULT_RAISE_SHARE = 50

/** The saved plan, or a fresh one; either way one entry per person in the budget. */
function draftOf(year: number, saved: YearPlan | null): Draft {
  const people = personIds().map(
    (person) =>
      saved?.people.find((p) => p.person === person) ?? {
        person,
        turns26: null,
        studentUntil: null,
        contract: null,
      },
  )
  return {
    year,
    inflation: saved?.inflation ?? DEFAULT_INFLATION,
    raise_save_share: saved?.raise_save_share ?? DEFAULT_RAISE_SHARE,
    people,
    income_steps: saved?.income_steps ?? [],
    adjustments: saved?.adjustments ?? [],
    note: saved?.note ?? null,
  }
}

const same = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b)

/**
 * A calendar year, planned: pay month by month as it will change (raises,
 * turning 26, the end of studies), what the year's months are likely to
 * cost, the bills and goals that fall in them, and where it comes up short.
 * The inputs are saved for both phones; the numbers are worked out from the
 * history every time.
 */
export function YearPage() {
  const now = currentMonthKey()
  const thisYear = Number(now.slice(0, 4))
  const [year, setYear] = useState(
    Number(now.slice(5)) >= PLAN_NEXT_FROM_MONTH ? thisYear + 1 : thisYear,
  )
  const saved = useYearPlan(year)
  const save = useSaveYearPlan()
  const [draft, setDraft] = useState<Draft | null>(null)
  /** The saved version the draft was last brought in line with. */
  const [base, setBase] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)

  const savedDraft = useMemo(
    () => (saved.data ? draftOf(year, saved.data.plan) : null),
    [saved.data, year],
  )
  // a fresh draft for each year; when the other phone saves, follow it unless
  // this one has edits of its own
  useEffect(() => {
    if (!savedDraft) return
    setDraft((d) => (!d || d.year !== savedDraft.year || !base || same(d, base) ? savedDraft : d))
    setBase(savedDraft)
    // `base` is read as it was before this change, on purpose
  }, [savedDraft])

  const current = draft && draft.year === year ? draft : savedDraft
  const dirty = !!current && !!savedDraft && !same(current, savedDraft)

  const yearSwitcher = (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => setYear(year - 1)}
        disabled={dirty || year <= thisYear - 1}
        aria-label={t('year.previous')}
        className="rounded-full px-2 py-1.5 text-lg text-muted active:bg-white/10 disabled:opacity-25"
      >
        <CaretLeft className="inline-block align-[-0.125em]" />
      </button>
      <span className="text-sm font-semibold text-white">{year}</span>
      <button
        type="button"
        onClick={() => setYear(year + 1)}
        disabled={dirty || year >= thisYear + 1}
        aria-label={t('year.next')}
        className="rounded-full px-2 py-1.5 text-lg text-muted active:bg-white/10 disabled:opacity-25"
      >
        <CaretRight className="inline-block align-[-0.125em]" />
      </button>
    </div>
  )

  return (
    <Screen title={t('year.title', { year })} wide action={yearSwitcher}>
      {saved.data && !saved.data.available ? (
        <p className="rounded-3xl bg-white/5 p-5 text-sm text-muted ring-1 ring-white/10">
          {t('errors.migration', { file: '0024_year_plans.sql', what: t('year.feature') })}
        </p>
      ) : saved.error ? (
        <p role="alert" className="rounded-2xl bg-red-500/10 p-3 text-sm text-red-300">
          {t('year.loadFailed', { error: (saved.error as Error).message })}
        </p>
      ) : !current ? (
        <Skeleton />
      ) : (
        <Body draft={current} onChange={setDraft} />
      )}

      {dirty && current && (
        <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] z-10 mt-6 flex items-center gap-3 rounded-3xl bg-slate-800/95 p-3 ring-1 ring-white/15 backdrop-blur lg:bottom-6">
          <p className="min-w-0 flex-1 text-sm text-slate-200">
            {error ?? t('year.unsaved')}
          </p>
          <button
            type="button"
            onClick={() => {
              setError(null)
              setDraft(savedDraft)
            }}
            className="rounded-full px-3 py-2 text-sm text-muted active:bg-white/10"
          >
            {t('year.discard')}
          </button>
          <button
            type="button"
            disabled={save.isPending}
            onClick={() => {
              setError(null)
              save.mutate(current, {
                onError: (err) => setError(t('year.notSaved', { error: (err as Error).message })),
              })
            }}
            className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white active:scale-[0.97] disabled:opacity-50"
          >
            {t('year.save')}
          </button>
        </div>
      )}
    </Screen>
  )
}

function Skeleton() {
  return (
    <div className="space-y-4">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-40 animate-pulse rounded-3xl bg-white/5" />
      ))}
    </div>
  )
}

function Body({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  const data = useYearData(draft)
  if (data.loading) return <Skeleton />
  if (data.error) {
    return (
      <p role="alert" className="rounded-2xl bg-red-500/10 p-3 text-sm text-red-300">
        {t('year.loadFailed', { error: (data.error as Error).message })}
      </p>
    )
  }
  const { forecast, raise } = data
  const { totals } = forecast
  const avgIncome = Math.round(totals.income / 12)
  const priciest = forecast.months.reduce((a, b) => (b.spending > a.spending ? b : a))

  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <div className="grid gap-4">
        {!data.hasHistory && (
          <p className="rounded-3xl bg-white/5 p-4 text-sm text-slate-300 ring-1 ring-white/10">
            {t('year.noHistory')}
          </p>
        )}

        <section className="rounded-3xl bg-white/5 p-4 ring-1 ring-white/10">
          <dl className="grid grid-cols-2 gap-3">
            <Figure label={t('year.income')} value={formatMoneyWhole(totals.income)} />
            <Figure
              label={t('year.spending')}
              value={formatMoneyWhole(totals.spending)}
              help={
                totals.spendingHigh > totals.spending
                  ? t('year.spendingHigh', { amount: formatMoneyWhole(totals.spendingHigh) })
                  : undefined
              }
            />
            <Figure label={t('year.savings')} value={formatMoneyWhole(totals.savings)} />
            <Figure
              label={totals.leftover < 0 ? t('year.short') : t('year.leftover')}
              value={formatMoneyWhole(totals.leftover)}
              tone={totals.leftover < 0 ? 'bad' : 'good'}
            />
          </dl>
          {forecast.short.length > 0 && (
            <p className="mt-3 flex items-start gap-2 rounded-2xl bg-amber-500/10 p-3 text-sm text-amber-200">
              <Warning aria-hidden className="mt-0.5 shrink-0" />
              <span>
                {t('year.shortMonths', {
                  months: forecast.short.map((m) => formatMonthName(m)).join(', '),
                })}
              </span>
            </p>
          )}
        </section>

        <ChartCard
          title={t('year.chartTitle')}
          headline={t('year.chartHeadline', {
            month: formatMonthName(priciest.month),
            amount: formatMoneyWhole(priciest.spending),
          })}
          table={{
            head: [
              t('year.colMonth'),
              t('year.income'),
              t('year.spending'),
              t('year.savings'),
              t('year.colLeft'),
              t('year.colRunning'),
            ],
            rows: forecast.months.map((m) => [
              `${formatMonthShort(m.month)}${m.planned ? ' ✓' : ''}${m.status === 'past' ? ' •' : ''}`,
              formatMoneyWhole(m.income),
              m.spendingHigh > m.spending
                ? `${formatMoneyWhole(m.spending)}–${formatMoneyWhole(m.spendingHigh)}`
                : formatMoneyWhole(m.spending),
              formatMoneyWhole(m.savings),
              formatMoneyWhole(m.leftover),
              formatMoneyWhole(m.cumulative),
            ]),
          }}
        >
          <ColumnChart
            ariaLabel={t('year.chartTitle')}
            emphasize={priciest.month}
            reference={{ value: avgIncome, label: t('year.avgIncome') }}
            columns={forecast.months.map((m) => ({
              key: m.month,
              label: formatMonthShort(m.month),
              value: m.spending,
              tooltip: (
                <>
                  <TooltipRow label={t('year.income')} value={formatMoneyWhole(m.income)} />
                  <TooltipRow label={t('year.spending')} value={formatMoneyWhole(m.spending)} />
                  <TooltipRow label={t('year.savings')} value={formatMoneyWhole(m.savings)} />
                  <TooltipRow label={t('year.colLeft')} value={formatMoneyWhole(m.leftover)} />
                </>
              ),
            }))}
          />
          <p className="mt-2 text-xs text-muted">{t('year.chartNote')}</p>
        </ChartCard>

        <EventsCard
          year={draft.year}
          events={forecast.events}
          categories={data.categories}
          adjustments={draft.adjustments}
          onAdjustments={(adjustments) => onChange({ ...draft, adjustments })}
        />
      </div>

      <div className="grid gap-4">
        <PayCard draft={draft} onChange={onChange} data={data} />

        <section className="rounded-3xl bg-white/5 p-4 ring-1 ring-white/10">
          <h2 className="text-base font-semibold text-white">{t('year.raiseTitle')}</h2>
          {raise.extra > 0 ? (
            <>
              <p className="mt-1 text-sm text-slate-300">
                {t('year.raiseExtra', { amount: formatMoneyWhole(raise.extra) })}
              </p>
              <div className="mt-3">
                <Segments
                  value={String(draft.raise_save_share)}
                  onChange={(v) => onChange({ ...draft, raise_save_share: Number(v) })}
                  options={['0', '25', '50', '75', '100'].map((v) => ({ value: v, label: `${v}%` }))}
                />
              </div>
              <p className="mt-3 text-sm text-slate-200">
                {t('year.raiseSplit', {
                  save: formatMoneyWhole(raise.toSave),
                  spend: formatMoneyWhole(raise.toSpend),
                })}
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm text-muted">{t('year.raiseNone')}</p>
          )}
          <p className="mt-3 text-xs text-muted">{t('year.raiseRule')}</p>
        </section>

        <section className="grid gap-3 rounded-3xl bg-white/5 p-4 ring-1 ring-white/10">
          <h2 className="text-base font-semibold text-white">{t('year.assumptions')}</h2>
          <label className="grid gap-1.5">
            <span className="text-sm text-muted">{t('year.inflation')}</span>
            <input
              type="number"
              inputMode="decimal"
              min={-20}
              max={50}
              step={0.5}
              value={draft.inflation}
              onChange={(e) => {
                const v = Number(e.target.value)
                if (Number.isFinite(v)) onChange({ ...draft, inflation: Math.min(Math.max(v, -20), 50) })
              }}
              className="w-28 rounded-xl bg-white/5 px-2.5 py-1.5 text-right text-sm tabular-nums text-white ring-1 ring-white/10 focus:outline-none focus:ring-white/40"
            />
            <span className="text-xs text-muted">{t('year.inflationHelp')}</span>
          </label>
          <label className="grid gap-1.5">
            <span className="text-sm text-muted">{t('year.note')}</span>
            <textarea
              value={draft.note ?? ''}
              onChange={(e) => onChange({ ...draft, note: e.target.value || null })}
              rows={3}
              placeholder={t('year.notePlaceholder')}
              className="rounded-xl bg-white/5 px-3 py-2 text-sm text-white ring-1 ring-white/10 placeholder:text-muted focus:outline-none focus:ring-white/40"
            />
          </label>
        </section>
      </div>
    </div>
  )
}

function Figure({
  label,
  value,
  help,
  tone,
}: {
  label: string
  value: string
  help?: string
  tone?: 'good' | 'bad'
}) {
  const color = tone === 'bad' ? 'text-red-300' : tone === 'good' ? 'text-emerald-300' : 'text-white'
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`text-xl font-semibold tabular-nums ${color}`}>{value}</dd>
      {help && <dd className="text-xs text-muted">{help}</dd>}
    </div>
  )
}
