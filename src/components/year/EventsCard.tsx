import {
  ArrowsClockwise,
  CalendarCheck,
  Check,
  PencilSimple,
  Plus,
  Question,
  Target,
  Trash,
  X,
} from '@phosphor-icons/react'
import { useState } from 'react'
import { MoneyInput } from '../budget/MoneyInput'
import { Segments, Select } from '../savings/fields'
import { BottomSheet } from '../history/BottomSheet'
import { RecurringSheet } from '../regular/RecurringSheet'
import { useDeviceUser } from '../../hooks/useDeviceUser'
import { isOthersAllowance } from '../../lib/allowance'
import { useSaveRecurring } from '../../hooks/useRecurring'
import { currentMonthKey, formatMoneyWhole, formatMonth, formatMonthName } from '../../lib/calculations'
import { billFunding, type YearEvent } from '../../lib/yearPlan'
import type { Category, YearAdjustment } from '../../types'
import { t } from '../../i18n'

interface Props {
  year: number
  events: YearEvent[]
  editable: string[]
  onEdit: (entry: YearAdjustment, index?: number) => void
  categories: Category[]
  adjustments: YearAdjustment[]
  onAdjustments: (a: YearAdjustment[]) => void
  /** Detected payments answered "a one-off". */
  dismissed: string[]
  onDismissed: (keys: string[]) => void
}

/**
 * The big things of the year, sorted by what to do about them:
 *
 * - the sure ones (regular bills paid less often than monthly, one-off
 *   changes entered) with what to put aside each month so each is there in
 *   time: the point of the card;
 * - big payments from last year that may come again: a question with three
 *   answers, not counted until answered, because most one-off purchases
 *   don't repeat and a guess shouldn't move the forecast;
 * - goals with a date this year, which are savings, not spending.
 */
export function EventsCard({
  year,
  events,
  editable,
  onEdit,
  categories,
  adjustments,
  onAdjustments,
  dismissed,
  onDismissed,
}: Props) {
  const [recurring, setRecurring] = useState(false)
  const saveRecurring = useSaveRecurring()
  const nameOf = (id: string | null) => categories.find((c) => c.id === id)?.name ?? null
  const now = currentMonthKey()
  const start = now > `${year}-01` ? now : `${year}-01`

  const bills = events.filter((e) => e.kind === 'bill' && !e.paid && e.month >= start)
  const { person } = useDeviceUser()
  const questions = events
    .filter(
      (e) =>
        e.kind === 'detected_bill' &&
        !isOthersAllowance(
          categories.find((c) => c.id === e.categoryId),
          person,
        ),
    )
    .sort((a, b) => b.amount - a.amount)
  const goals = events.filter((e) => e.kind === 'goal')
  const sure = [
    ...bills.map((e, i) => ({ month: e.month, amount: e.amount, node: billRow(e, i) })),
    ...adjustments
      .map((a, i) => ({ a, i }))
      .filter(({ a }) => !a.kind && a.amount > 0 && a.month >= start && a.month.startsWith(String(year)))
      .map(({ a, i }) => ({ month: a.month, amount: a.amount, node: adjustmentRow(a, i) })),
  ].sort((x, y) => x.month.localeCompare(y.month) || y.amount - x.amount)
  const sureTotal = sure.reduce((sum, x) => sum + x.amount, 0)
  const funding = billFunding(start, sure)
  const less = adjustments
    .map((a, i) => ({ a, i }))
    .filter(({ a }) => !a.kind && a.amount < 0 && a.month >= start)

  function billRow(e: YearEvent, i: number) {
    const category = nameOf(e.categoryId)
    return (
      <li key={`bill-${e.refId}-${e.month}-${i}`} className="flex items-start gap-2 text-sm">
        <CalendarCheck aria-hidden className="mt-0.5 shrink-0 text-muted" />
        <span className="min-w-0 flex-1">
          <span className="text-white">{e.name}</span>
          <span className="block text-xs text-muted">
            {formatMonthName(e.month)} · {t('year.eventBill')}
            {category ? ` · ${category}` : ''}
          </span>
        </span>
        <span className="tabular-nums text-slate-200">{formatMoneyWhole(e.amount)}</span>
      </li>
    )
  }

  function adjustmentRow(a: YearAdjustment, i: number) {
    return (
      <li key={`adj-${i}`} className="flex items-start gap-2 text-sm">
        <Plus aria-hidden className="mt-0.5 shrink-0 text-muted" />
        <span className="min-w-0 flex-1">
          <span className="text-white">{a.note ?? t('year.adjustment')}</span>
          <span className="block text-xs text-muted">
            {formatMonthName(a.month)} · {t('year.adjustment')}
            {nameOf(a.category_id) ? ` · ${nameOf(a.category_id)}` : ''}
          </span>
        </span>
        <span className="tabular-nums text-slate-200">
          {a.amount > 0 ? '' : '−'}
          {formatMoneyWhole(Math.abs(a.amount))}
        </span>
        <button
          type="button"
          onClick={() => onEdit(a, i)}
          aria-label={t('year.editAdjustment')}
          className="-my-1 rounded-full p-1.5 text-accent-soft active:bg-white/10"
        >
          <PencilSimple aria-hidden />
        </button>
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
  }

  const answerButton =
    'flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold text-white active:scale-[0.97] disabled:opacity-40'

  return (
    <section className="rounded-3xl bg-white/5 p-4 ring-1 ring-white/10">
      <h2 className="text-base font-semibold text-white">{t('year.eventsTitle')}</h2>
      {start <= `${year}-12` && (
        <div className="my-3 flex flex-wrap gap-2">
          {editable.length > 0 && (
            <button
              type="button"
              className={answerButton}
              onClick={() => onEdit({ month: editable[0], amount: 0, note: null, category_id: null })}
            >
              <Plus /> {t('year.newAdjustment')}
            </button>
          )}
          <button type="button" className={answerButton} onClick={() => setRecurring(true)}>
            <ArrowsClockwise /> {t('year.newBill')}
          </button>
        </div>
      )}
      {recurring && <RecurringSheet kind="bill" onClose={() => setRecurring(false)} />}

      {start > `${year}-12` ? null : sure.length === 0 ? (
        <p className="mt-1 text-sm text-slate-300">{t('year.sureEmpty')}</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-slate-300">
            {t('year.sureSummary', {
              total: formatMoneyWhole(sureTotal),
              perMonth: formatMoneyWhole(funding[0].amount),
            })}
          </p>
          <details className="mt-2 text-xs">
            <summary className="cursor-pointer text-accent-soft">{t('year.funding')}</summary>
            <p className="mt-1 text-muted">{t('year.fundingHint')}</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {funding.map((f) => (
                <div key={f.month}>
                  <span className="block text-muted">{formatMonthName(f.month)}</span>
                  {formatMoneyWhole(f.amount)}
                </div>
              ))}
            </div>
          </details>
          <ul className="mt-3 grid gap-1.5">{sure.map((x) => x.node)}</ul>
        </>
      )}

      {sure.some((x) => !editable.includes(x.month)) && (
        <p className="mt-2 text-xs text-amber-200">{t('year.checkPlan')}</p>
      )}
      {saveRecurring.error && (
        <p role="alert" className="text-sm text-red-300">
          {saveRecurring.error.message}
        </p>
      )}
      {dismissed.length > 0 && (
        <button type="button" className="mt-3 text-xs text-accent-soft" onClick={() => onDismissed([])}>
          {t('year.resetQuestions', { count: dismissed.length })}
        </button>
      )}
      {questions.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-white">{t('year.questionsTitle')}</h3>
          <p className="mt-0.5 text-xs text-muted">{t('year.questionsHelp', { year })}</p>
          <ul className="mt-2 grid gap-2">
            {questions.map((e) => {
              const category = nameOf(e.categoryId)
              return (
                <li
                  key={`q-${e.key}-${e.month}`}
                  className="rounded-2xl bg-white/[0.03] p-3 text-sm ring-1 ring-white/5"
                >
                  <p className="flex items-start gap-2">
                    <Question aria-hidden className="mt-0.5 shrink-0 text-amber-200" />
                    <span className="min-w-0 flex-1">
                      <span className="text-white">{e.name}</span>
                      <span className="block text-xs text-muted">
                        {t('year.questionLine', { month: formatMonth(e.seenIn ?? e.month) })}
                        {category ? ` · ${category}` : ''}
                      </span>
                    </span>
                    <span className="tabular-nums text-slate-200">{formatMoneyWhole(e.amount)}</span>
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={saveRecurring.isPending}
                      onClick={() =>
                        saveRecurring.mutate({
                          name: e.name,
                          kind: 'bill',
                          amount: e.amount,
                          every_months: 12,
                          due_on: `${e.month}-01`,
                          category_id: e.categoryId,
                          owner: null,
                        })
                      }
                      className={answerButton}
                    >
                      <ArrowsClockwise aria-hidden /> {t('year.answerYearly')}
                    </button>
                    <button
                      type="button"
                      disabled={!editable.includes(e.month)}
                      onClick={() =>
                        onAdjustments([
                          ...adjustments,
                          { month: e.month, category_id: e.categoryId, amount: e.amount, note: e.name },
                        ])
                      }
                      className={answerButton}
                    >
                      <Check aria-hidden /> {t('year.answerThisYear', { year })}
                    </button>
                    <button
                      type="button"
                      onClick={() => e.key && onDismissed([...dismissed, e.key])}
                      className={answerButton}
                    >
                      <X aria-hidden /> {t('year.answerOneOff')}
                    </button>
                  </div>
                  {!editable.includes(e.month) && (
                    <p className="mt-2 text-xs text-amber-200">{t('year.checkPlan')}</p>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {less.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-white">{t('year.lessTitle')}</h3>
          <ul className="mt-2 grid gap-1.5">{less.map(({ a, i }) => adjustmentRow(a, i))}</ul>
        </div>
      )}

      {goals.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-white">{t('year.goalsTitle')}</h3>
          <p className="mt-0.5 text-xs text-muted">{t('year.goalsHelp')}</p>
          <ul className="mt-2 grid gap-1.5">
            {goals.map((e) => (
              <li key={`goal-${e.refId}`} className="flex items-start gap-2 text-sm">
                <Target aria-hidden className="mt-0.5 shrink-0 text-muted" />
                <span className="min-w-0 flex-1">
                  <span className="text-white">{e.name}</span>
                  <span className="block text-xs text-muted">{formatMonthName(e.month)}</span>
                </span>
                <span className="tabular-nums text-slate-200">{formatMoneyWhole(e.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-3 text-xs text-muted">{t('year.eventsGoalsHint')}</p>
    </section>
  )
}

export function AdjustmentSheet({
  entry,
  editing,
  editable,
  categories,
  onSubmit,
  onClose,
}: {
  entry: YearAdjustment
  editing: boolean
  editable: string[]
  categories: Category[]
  onSubmit: (a: YearAdjustment) => void
  onClose: () => void
}) {
  const [adding, setAdding] = useState({ ...entry, more: entry.amount >= 0, amount: Math.abs(entry.amount) })
  return (
    <BottomSheet title={editing ? t('year.editAdjustment') : t('year.newAdjustment')} onClose={onClose}>
      <div className="grid gap-4">
        <Segments
          value={adding.more ? 'more' : 'less'}
          onChange={(v) => setAdding({ ...adding, more: v === 'more' })}
          options={[
            { value: 'more', label: t('year.adjustMore') },
            { value: 'less', label: t('year.adjustLess') },
          ]}
        />
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1">
            <span className="text-xs text-muted">{t('year.month')}</span>
            <Select value={adding.month} onChange={(month) => setAdding({ ...adding, month })}>
              {editable.map((m) => (
                <option key={m} value={m}>
                  {formatMonthName(m)}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid gap-1">
            <span className="text-xs text-muted">{t('year.amount')}</span>
            <MoneyInput
              label={t('year.amount')}
              value={adding.amount}
              onChange={(amount) => setAdding({ ...adding, amount })}
            />
          </div>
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
            onClick={onClose}
            className="rounded-full px-3 py-2 text-sm text-muted active:bg-white/10"
          >
            {t('year.cancel')}
          </button>
          <button
            type="button"
            disabled={
              !Number.isFinite(adding.amount) || adding.amount <= 0 || !editable.includes(adding.month)
            }
            onClick={() => {
              const { more, ...a } = adding
              onSubmit({ ...a, amount: more ? a.amount : -a.amount })
            }}
            className="rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white active:scale-[0.97] disabled:opacity-40"
          >
            {editing ? t('year.apply') : t('year.addAdjustment')}
          </button>
        </div>
      </div>
    </BottomSheet>
  )
}
