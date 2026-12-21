import { CalendarCheck, MagnifyingGlass, Plus, Target, Trash } from '@phosphor-icons/react'
import { useState } from 'react'
import { MoneyInput } from '../budget/MoneyInput'
import { Segments, Select } from '../savings/fields'
import { MonthField } from './PayCard'
import { formatMoneyWhole, formatMonthName } from '../../lib/calculations'
import type { YearEvent } from '../../lib/yearPlan'
import type { Category, YearAdjustment } from '../../types'
import { t } from '../../i18n'

interface Props {
  year: number
  events: YearEvent[]
  categories: Category[]
  adjustments: YearAdjustment[]
  onAdjustments: (a: YearAdjustment[]) => void
}

const ICON = { bill: CalendarCheck, detected_bill: MagnifyingGlass, goal: Target }

/**
 * The big things of the year by month: the rarer regular bills, the yearly
 * ones found in last year's spending, the goals' dates; and the one-off
 * changes you know of that the history can't (a wedding, a new rent).
 */
export function EventsCard({ year, events, categories, adjustments, onAdjustments }: Props) {
  const [adding, setAdding] = useState<(YearAdjustment & { more: boolean }) | null>(null)
  const nameOf = (id: string | null) => categories.find((c) => c.id === id)?.name ?? null
  const months = [...new Set([...events.map((e) => e.month), ...adjustments.map((a) => a.month)])].sort()

  const [order, setOrder] = useState<'biggest' | 'month'>('biggest')

  const eventRow = (e: YearEvent, i: number, withMonth: boolean) => {
    const Icon = ICON[e.kind]
    const category = nameOf(e.categoryId)
    return (
      <li key={`${e.kind}-${e.refId ?? e.name}-${i}`} className="flex items-start gap-2 text-sm">
        <Icon aria-hidden className="mt-0.5 shrink-0 text-muted" />
        <span className="min-w-0 flex-1">
          <span className="text-white">{e.name}</span>
          <span className="block text-xs text-muted">
            {withMonth ? `${formatMonthName(e.month)} · ` : ''}
            {e.kind === 'goal'
              ? t('year.eventGoal')
              : e.kind === 'detected_bill'
                ? t('year.eventDetected')
                : t('year.eventBill')}
            {category ? ` · ${category}` : ''}
          </span>
        </span>
        <span className="tabular-nums text-slate-200">{formatMoneyWhole(e.amount)}</span>
      </li>
    )
  }

  const adjustmentRow = (a: YearAdjustment, i: number, withMonth: boolean) => (
    <li key={`adj-${i}`} className="flex items-start gap-2 text-sm">
      <Plus aria-hidden className="mt-0.5 shrink-0 text-muted" />
      <span className="min-w-0 flex-1">
        <span className="text-white">{a.note ?? t('year.adjustment')}</span>
        <span className="block text-xs text-muted">
          {withMonth ? `${formatMonthName(a.month)} · ` : ''}
          {t('year.adjustment')}
          {nameOf(a.category_id) ? ` · ${nameOf(a.category_id)}` : ''}
        </span>
      </span>
      <span className="tabular-nums text-slate-200">
        {a.amount > 0 ? '+' : '−'}
        {formatMoneyWhole(Math.abs(a.amount))}
      </span>
      <button
        type="button"
        onClick={() => onAdjustments(adjustments.filter((_, j) => j !== i))}
        aria-label={t('year.remove')}
        className="-my-1 rounded-full p-1.5 text-muted active:bg-white/10"
      >
        <Trash aria-hidden />
      </button>
    </li>
  )

  return (
    <section className="rounded-3xl bg-white/5 p-4 ring-1 ring-white/10">
      <h2 className="text-base font-semibold text-white">{t('year.eventsTitle')}</h2>
      <p className="mt-1 text-sm text-slate-300">{t('year.eventsHelp')}</p>

      {months.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{t('year.eventsEmpty')}</p>
      ) : (
        <>
          <div className="mt-3">
            <Segments
              value={order}
              onChange={setOrder}
              options={[
                { value: 'biggest', label: t('year.eventsBiggest') },
                { value: 'month', label: t('year.eventsByMonth') },
              ]}
            />
          </div>
          {order === 'biggest' ? (
            <ul className="mt-3 grid gap-1.5">
              {[
                ...events.map((e, i) => ({ amount: e.amount, node: eventRow(e, i, true) })),
                ...adjustments.map((a, i) => ({ amount: Math.abs(a.amount), node: adjustmentRow(a, i, true) })),
              ]
                .sort((x, y) => y.amount - x.amount)
                .map((x) => x.node)}
            </ul>
          ) : (
            <div className="mt-3 grid gap-3">
              {months.map((m) => (
                <div key={m}>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                    {formatMonthName(m)}
                  </h3>
                  <ul className="mt-1 grid gap-1">
                    {events.map((e, i) => (e.month === m ? eventRow(e, i, false) : null))}
                    {adjustments.map((a, i) => (a.month === m ? adjustmentRow(a, i, false) : null))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {adding ? (
        <div className="mt-4 grid gap-2 rounded-2xl bg-white/[0.03] p-3 ring-1 ring-white/10">
          <Segments
            value={adding.more ? 'more' : 'less'}
            onChange={(v) => setAdding({ ...adding, more: v === 'more' })}
            options={[
              { value: 'more', label: t('year.adjustMore') },
              { value: 'less', label: t('year.adjustLess') },
            ]}
          />
          <div className="grid grid-cols-2 gap-2">
            <MonthField
              label={t('year.month')}
              years={[year]}
              clearable={false}
              value={adding.month}
              onChange={(month) => month && setAdding({ ...adding, month })}
            />
            <label className="grid gap-1">
              <span className="text-xs text-muted">{t('year.amount')}</span>
              <MoneyInput
                label={t('year.amount')}
                value={adding.amount}
                onChange={(amount) => setAdding({ ...adding, amount })}
              />
            </label>
            <label className="col-span-2 grid gap-1">
              <span className="text-xs text-muted">{t('year.category')}</span>
              <Select
                value={adding.category_id ?? ''}
                onChange={(v) => setAdding({ ...adding, category_id: v || null })}
              >
                <option value="">{t('year.noCategory')}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="col-span-2 grid gap-1">
              <span className="text-xs text-muted">{t('year.whatFor')}</span>
              <input
                value={adding.note ?? ''}
                onChange={(e) => setAdding({ ...adding, note: e.target.value || null })}
                placeholder={t('year.whatForPlaceholder')}
                className="rounded-xl bg-white/5 px-2.5 py-1.5 text-sm text-white ring-1 ring-white/10 placeholder:text-muted focus:outline-none focus:ring-white/40"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAdding(null)}
              className="rounded-full px-3 py-2 text-sm text-muted active:bg-white/10"
            >
              {t('year.cancel')}
            </button>
            <button
              type="button"
              disabled={adding.amount <= 0}
              onClick={() => {
                const { more, ...a } = adding
                onAdjustments([...adjustments, { ...a, amount: more ? a.amount : -a.amount }])
                setAdding(null)
              }}
              className="rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white active:scale-[0.97] disabled:opacity-40"
            >
              {t('year.addAdjustment')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() =>
            setAdding({ month: `${year}-01`, amount: 0, category_id: null, note: null, more: true })
          }
          className="mt-4 flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold text-white active:scale-[0.97]"
        >
          <Plus weight="bold" aria-hidden /> {t('year.newAdjustment')}
        </button>
      )}

      <p className="mt-3 text-xs text-muted">
        {t('year.eventsGoalsHint')}
      </p>
    </section>
  )
}
