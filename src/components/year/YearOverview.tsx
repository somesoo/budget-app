import { CaretLeft, CaretRight, Plus, Table, Warning } from '@phosphor-icons/react'
import { useState } from 'react'
import { t } from '../../i18n'
import { formatMoneyWhole as money, formatMonthName, formatMonthShort } from '../../lib/calculations'
import { cashOutlook, type YearForecast, type YearMonth } from '../../lib/yearPlan'
import type { Category, YearAdjustment } from '../../types'
import { Segments } from '../savings/fields'

const tone = (n: number) => (n < 0 ? 'text-red-300' : n > 0 ? 'text-positive' : 'text-white')
const signed = (n: number) => (n > 0 ? '+' : '') + money(n)
const source = (m: YearMonth) =>
  m.status === 'past' ? t('year.actual') : m.planned ? t('year.monthPlan') : t('year.forecast')

interface Props {
  forecast: YearForecast
  categories: Category[]
  adjustments: YearAdjustment[]
  high: boolean
  onHigh: (high: boolean) => void
  onAdd: (month: string) => void
  onPlan: (month: string) => void
}

export function YearOverview({ forecast, categories, adjustments, high, onHigh, onAdd, onPlan }: Props) {
  const { months, totals } = forecast
  const { ahead, deficits, reserve, lowest } = cashOutlook(months)
  const [picked, setPicked] = useState(() => (deficits[0] ?? ahead[0] ?? months[0]).month)
  const selected = months.find((m) => m.month === picked) ?? months[0]
  const index = months.indexOf(selected)
  const balances = months.map((m) => m.leftover)
  const peak = Math.max(0, ...balances)
  const trough = Math.min(0, ...balances)
  const scale = peak - trough || 1
  const zero = peak || trough ? (peak / scale) * 100 : 50
  const figures = [
    { label: t('year.income'), amount: totals.income },
    { label: t('year.spending'), amount: totals.spending },
    { label: t('year.savings'), amount: totals.savings },
    { label: t('year.balance'), amount: totals.leftover, color: tone(totals.leftover) },
  ]
  const lines = [
    ...categories.map((c) => ({ name: c.name, amount: selected.byCategory[c.id], color: c.color })),
    { name: t('year.other'), amount: selected.other, color: '#94a3b8' },
  ]
    .filter((x) => x.amount)
    .sort((a, b) => b.amount - a.amount)
  const items = [
    ...forecast.events
      .filter(
        (e) => e.kind === 'bill' && e.month === selected.month && !(e.paid && selected.status === 'future'),
      )
      .map((e) => ({ name: e.name + (e.paid ? ' ✓' : ''), amount: e.amount })),
    ...adjustments
      .filter((a) => !a.kind && a.month === selected.month)
      .map((a) => ({
        name: a.note ?? t('year.adjustment'),
        amount: a.amount,
      })),
  ]
  return (
    <section className="overflow-hidden rounded-3xl bg-card ring-1 ring-white/10">
      <div className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between lg:p-5">
        <dl className="grid grow grid-cols-2 gap-3 lg:grid-cols-4">
          {figures.map(({ label, amount, color }) => (
            <div key={label}>
              <dt className="text-xs text-muted">{label}</dt>
              <dd
                className={`text-lg font-semibold tracking-tight tabular-nums xl:text-2xl ${color ?? 'text-white'}`}
              >
                {money(amount)}
              </dd>
            </div>
          ))}
        </dl>
        {ahead.length > 0 && (
          <Segments
            value={high ? 'high' : 'base'}
            onChange={(v) => onHigh(v === 'high')}
            options={[
              { value: 'base', label: t('year.forecast') },
              { value: 'high', label: t('year.pricier') },
            ]}
          />
        )}
      </div>
      {high && <p className="px-4 pb-4 text-xs text-slate-300 lg:px-5">{t('year.highHint')}</p>}
      <div className="grid border-t border-white/10 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,1fr)]">
        <div className="p-4 lg:p-5">
          <h2 className="font-semibold text-white">{t('year.chartTitle')}</h2>
          <p className="mt-1 text-xs text-muted">{t('year.chartNote')}</p>
          <div className="mt-4 flex flex-wrap justify-between gap-2 text-xs tabular-nums">
            <span className="text-muted">
              {t('year.range')} · {signed(Math.min(...balances))} … {signed(Math.max(...balances))}
            </span>
            <span className={tone(selected.leftover)}>
              {formatMonthName(selected.month)} · {signed(selected.leftover)}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-12">
            {months.map((m) => {
              const active = selected === m
              return (
                <button
                  key={m.month}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPicked(m.month)}
                  aria-label={formatMonthName(m.month) + ' · ' + source(m) + ' · ' + signed(m.leftover)}
                  title={formatMonthName(m.month) + ' · ' + signed(m.leftover)}
                  className={`group min-w-0 rounded-lg py-2 transition hover:bg-white/10 ${active ? 'bg-accent/20 text-white' : 'text-muted'}`}
                >
                  <span className="relative block h-32 lg:h-40">
                    <span
                      className="absolute inset-x-0 border-t border-dashed border-white/25"
                      style={{ top: zero + '%' }}
                    />
                    <span
                      className={`absolute inset-x-[21%] ${m.status === 'past' ? 'opacity-50' : ''} ${m.leftover < 0 ? 'rounded-b bg-red-400' : 'rounded-t bg-accent'} ${active ? 'ring-1 ring-white/80' : ''}`}
                      style={{
                        top: zero - (Math.max(0, m.leftover) / scale) * 100 + '%',
                        height: `max(2px, ${(Math.abs(m.leftover) / scale) * 100}%)`,
                      }}
                    />
                  </span>
                  <span
                    className={`mt-3 block text-[10px] lg:text-xs ${active ? 'font-bold' : ''} ${m.leftover < 0 ? 'text-red-300' : ''}`}
                  >
                    {formatMonthShort(m.month)}
                  </span>
                </button>
              )
            })}
          </div>
          {ahead.length > 0 && ahead.every((m) => !m.income) ? (
            <a href="#year-pay" className="mt-4 block rounded-2xl bg-accent/10 p-3 text-sm text-accent-soft">
              {t('year.needIncome')}
            </a>
          ) : (
            deficits.length > 0 && (
              <div className="mt-4 rounded-2xl bg-amber-400/[0.08] p-3 text-sm text-amber-100">
                <div className="flex items-start gap-2">
                  <Warning aria-hidden className="mt-0.5 shrink-0" />
                  <p>
                    {lowest
                      ? t('year.reserve', { amount: money(reserve), month: formatMonthName(lowest) })
                      : t('year.covered')}
                  </p>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {deficits.map((m) => (
                    <button
                      type="button"
                      key={m.month}
                      onClick={() => setPicked(m.month)}
                      className="rounded-full bg-amber-300/10 px-2.5 py-1 text-xs font-medium tabular-nums hover:bg-amber-300/20"
                    >
                      {formatMonthShort(m.month)} {money(m.leftover)}
                    </button>
                  ))}
                </div>
              </div>
            )
          )}
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-medium text-accent-soft">
              <Table aria-hidden className="mr-1 inline" /> {t('year.table')}
            </summary>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full whitespace-nowrap text-right text-xs tabular-nums">
                <thead className="text-muted">
                  <tr>
                    {[
                      t('year.colMonth'),
                      t('year.income'),
                      t('year.spending'),
                      t('year.savings'),
                      t('year.colLeft'),
                      t('year.colRunning'),
                    ].map((h) => (
                      <th key={h} className="p-1 font-normal first:text-left">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {months.map((m) => (
                    <tr key={m.month} className={m === selected ? 'bg-accent/15' : 'border-t border-white/5'}>
                      <th className="text-left">
                        <button
                          type="button"
                          onClick={() => setPicked(m.month)}
                          className="p-1 text-accent-soft"
                        >
                          {formatMonthShort(m.month)}
                        </button>
                      </th>
                      {[m.income, m.spending, m.savings, m.leftover, m.cumulative].map((v, i) => (
                        <td key={i} className={`p-1 ${v < 0 ? 'text-red-300' : ''}`}>
                          {money(v)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
        <div className="border-t border-white/10 bg-white/[0.025] p-4 lg:border-l lg:border-t-0 lg:p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold capitalize text-white">{formatMonthName(selected.month)}</h3>
            <span className="mr-auto text-xs text-muted">{source(selected)}</span>
            {[-1, 1].map((step) => (
              <button
                type="button"
                className="rounded-full bg-white/5 p-2 disabled:opacity-30"
                key={step}
                aria-label={step < 0 ? t('year.prevMonth') : t('year.nextMonth')}
                disabled={!months[index + step]}
                onClick={() => setPicked(months[index + step].month)}
              >
                {step < 0 ? <CaretLeft /> : <CaretRight />}
              </button>
            ))}
          </div>
          <dl className="mt-3 grid gap-1.5 text-sm tabular-nums" aria-live="polite">
            <div className="flex justify-between">
              <dt>{t('year.income')}</dt>
              <dd>{money(selected.income)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>{t('year.spending')}</dt>
              <dd>{money(selected.spending)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>{t('year.savings')}</dt>
              <dd>{money(selected.savings)}</dd>
            </div>
            <div
              className={`flex justify-between border-t border-white/10 pt-2 font-semibold ${tone(selected.leftover)}`}
            >
              <dt>{t('year.monthBalance')}</dt>
              <dd>{signed(selected.leftover)}</dd>
            </div>
          </dl>
          {selected.status !== 'past' && forecast.funding.map((g) => g.contributions[index] > 0 && (
            <p key={g.id} className="mt-1 flex justify-between gap-2 text-xs text-slate-300">
              <span>{g.name}</span><span>{money(g.contributions[index])}</span>
            </p>
          ))}
          {selected.raiseTopUp > 0 && (
            <p className="mt-1 text-xs text-slate-300">{t('year.raiseTopUp', { amount: money(selected.raiseTopUp) })}</p>
          )}
          {selected.status === 'current' && selected.actual && (
            <p className="mt-2 text-xs text-muted">
              {t('year.logged', { amount: money(selected.actual.spent) })}
            </p>
          )}
          {selected.actual && selected.limit !== null && (
            <p
              className={`mt-2 text-xs ${selected.actual.spent > selected.limit ? 'text-red-300' : 'text-muted'}`}
            >
              {t('year.vsPlan', {
                limit: money(selected.limit),
                diff: signed(Math.round(selected.actual.spent) - selected.limit),
              })}
            </p>
          )}
          {lines.length > 0 && (
            <details className="mt-3 text-xs">
              <summary className="cursor-pointer text-accent-soft">{t('year.breakdown')}</summary>
              {lines.map((l, i) => (
                <div key={i} className="mt-2 flex items-center gap-2">
                  <span className="size-2 rounded-full" style={{ backgroundColor: l.color }} />
                  <span className="mr-auto">{l.name}</span>
                  <span>{money(l.amount)}</span>
                </div>
              ))}
            </details>
          )}
          {selected.status !== 'past' && items.length > 0 && (
            <div className="mt-3 text-xs">
              <p className="text-muted">{selected.planned ? t('year.checkPlan') : t('year.includes')}</p>
              {items.map((e, i) => (
                <p key={i} className="mt-1 flex justify-between gap-2">
                  <span className="min-w-0 break-words">{e.name}</span>
                  <span className="shrink-0">{money(e.amount)}</span>
                </p>
              ))}
            </div>
          )}
          {selected.status !== 'past' && (
            <button
              type="button"
              onClick={() => (selected.planned ? onPlan(selected.month) : onAdd(selected.month))}
              className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-full bg-accent py-2 text-sm font-semibold text-white hover:brightness-110"
            >
              {!selected.planned && <Plus weight="bold" />}{' '}
              {selected.planned ? t('year.editMonth') : t('year.newAdjustment')}
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
