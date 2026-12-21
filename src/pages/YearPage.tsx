import { CaretLeft, CaretRight } from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { MoneyInput } from '../components/budget/MoneyInput'
import { BudgetPlanner } from '../components/budget/BudgetPlanner'
import { CategoryPlan } from '../components/year/CategoryPlan'
import { YearFunding } from '../components/year/YearFunding'
import { YearOverview } from '../components/year/YearOverview'
import type { YearAdjustment } from '../types'
import { Screen } from '../components/Screen'
import { Segments } from '../components/savings/fields'
import { AdjustmentSheet, EventsCard } from '../components/year/EventsCard'
import { PayCard } from '../components/year/PayCard'
import { useSaveYearPlan, useYearPlan } from '../hooks/useYearPlan'
import { useYearData } from '../hooks/useYearData'
import { currentMonthKey, formatMoneyWhole } from '../lib/calculations'
import { personIds } from '../lib/people'
import { planningYear, pricierYear, yearDraftOf, type YearDraft } from '../lib/yearPlan'
import { t } from '../i18n'

type Draft = YearDraft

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
  const [year, setYear] = useState(planningYear(now))
  const [planning, setPlanning] = useState<string | null>(null)
  const saved = useYearPlan(year)
  const save = useSaveYearPlan()
  const [draft, setDraft] = useState<Draft | null>(null)
  /** The saved version the draft was last brought in line with. */
  const [base, setBase] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)

  const savedDraft = useMemo(
    () => (saved.data ? yearDraftOf(year, saved.data.plan, personIds()) : null),
    [saved.data, year],
  )
  // a fresh draft for each year; when the other phone saves, follow it unless
  // this one has edits of its own
  useEffect(() => {
    if (!savedDraft) return
    setError(null)
    setDraft((d) => (!d || d.year !== savedDraft.year || !base || same(d, base) ? savedDraft : d))
    setBase(savedDraft)
    // `base` is read as it was before this change, on purpose
  }, [savedDraft])

  const current = draft && draft.year === year ? draft : savedDraft
  const dirty = !!current && !!savedDraft && !same(current, savedDraft)

  if (planning) return <BudgetPlanner month={planning} onClose={() => setPlanning(null)} />

  const persist = () => {
    if (!current || save.isPending) return
    setError(null)
    save.mutate(current, {
      onError: (err) => setError(t('year.notSaved', { error: err.message })),
    })
  }
  const yearSwitcher = (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => setYear(year - 1)}
        disabled={dirty || save.isPending || year <= thisYear - 1}
        aria-label={t('year.previous')}
        className="rounded-full px-2 py-1.5 text-lg text-muted active:bg-white/10 disabled:opacity-25"
      >
        <CaretLeft className="inline-block align-[-0.125em]" />
      </button>
      <span className="text-sm font-semibold text-white">{year}</span>
      <button
        type="button"
        onClick={() => setYear(year + 1)}
        disabled={dirty || save.isPending || year >= thisYear + 1}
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
        <>
          {!dirty && error && (
            <p role="alert" className="mb-3 text-sm text-red-300">
              {error}
            </p>
          )}
          <Body
            key={year}
            draft={current}
            onChange={setDraft}
            onPlan={setPlanning}
            onStart={!dirty && !saved.data?.plan && year >= thisYear && !save.isPending ? persist : undefined}
          />
        </>
      )}

      {dirty && current && (
        <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] z-10 mt-6 flex items-center gap-3 rounded-3xl bg-slate-800/95 p-3 ring-1 ring-white/15 backdrop-blur lg:bottom-6">
          <p className="min-w-0 flex-1 text-sm text-slate-200">{error ?? t('year.unsaved')}</p>
          <button
            type="button"
            disabled={save.isPending}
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
            onClick={persist}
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

function Body({
  draft,
  onChange,
  onPlan,
  onStart,
}: {
  draft: Draft
  onChange: (d: Draft) => void
  onPlan: (month: string) => void
  onStart?: () => void
}) {
  const [high, setHigh] = useState(false)
  const [editing, setEditing] = useState<{ entry: YearAdjustment; index?: number } | null>(null)
  const data = useYearData(draft)
  if (data.loading) return <Skeleton />
  if (data.error) {
    return (
      <p role="alert" className="rounded-2xl bg-red-500/10 p-3 text-sm text-red-300">
        {t('year.loadFailed', { error: (data.error as Error).message })}
      </p>
    )
  }
  const { raise, categories } = data
  const forecast = high ? pricierYear(data.forecast) : data.forecast
  const editable = forecast.months.filter((m) => m.status !== 'past' && !m.planned).map((m) => m.month)
  const update = (adjustments: YearAdjustment[]) => onChange({ ...draft, adjustments })

  return (
    <div className="grid gap-4">
      <YearOverview
        forecast={forecast}
        categories={categories}
        adjustments={draft.adjustments}
        high={high}
        onHigh={setHigh}
        onPlan={onPlan}
        onAdd={(month) => setEditing({ entry: { month, amount: 0, note: null, category_id: null } })}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <p>
          {data.historyCount
            ? t('year.basis', { count: data.historyCount, inflation: draft.inflation })
            : t('year.noHistory')}
        </p>
        {onStart && (
          <button type="button" onClick={onStart} className="text-sm font-semibold text-accent-soft">
            {t('year.start')}
          </button>
        )}
      </div>
      <YearFunding draft={draft} forecast={forecast} income={data.income} />
      {editing && (
        <AdjustmentSheet
          {...editing}
          editing={editing.index !== undefined}
          editable={editable}
          categories={categories}
          onClose={() => setEditing(null)}
          onSubmit={(entry) => {
            const next = [...draft.adjustments]
            next[editing.index ?? next.length] = entry
            update(next)
            setEditing(null)
          }}
        />
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <CategoryPlan
          forecast={forecast}
          categories={categories}
          adjustments={draft.adjustments}
          onChange={update}
        />
        <EventsCard
          year={draft.year}
          events={forecast.events}
          categories={categories}
          editable={editable}
          onEdit={(entry, index) => setEditing({ entry, index })}
          adjustments={draft.adjustments}
          onAdjustments={update}
          dismissed={draft.dismissed}
          onDismissed={(dismissed) => onChange({ ...draft, dismissed })}
        />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <PayCard draft={draft} onChange={onChange} data={data} />

        <div className="grid gap-4">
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
                    extra: formatMoneyWhole(forecast.months.reduce((sum, m) => sum + m.raiseTopUp, 0)),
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
            {editable.length > 0 && (
              <div className="grid gap-1.5">
                <span className="text-sm text-muted">{t('year.cashBuffer')}</span>
                <div className="w-36">
                  <MoneyInput
                    label={t('year.cashBuffer')}
                    value={forecast.months.find((m) => m.month === editable[0])?.buffer ?? 0}
                    onChange={(amount) => update([
                      ...draft.adjustments.filter((a) => a.kind !== 'buffer' || !editable.includes(a.month)),
                      ...(amount > 0 ? editable.map((month) => ({
                        kind: 'buffer' as const, month, category_id: null, amount, note: null,
                      })) : []),
                    ])}
                  />
                </div>
                <p className="text-xs text-muted">{t('year.cashBufferHelp')}</p>
              </div>
            )}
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
    </div>
  )
}
