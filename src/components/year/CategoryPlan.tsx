import { CaretDown } from '@phosphor-icons/react'
import { useState } from 'react'
import { t } from '../../i18n'
import { formatMoneyWhole as money, formatMonthName, formatMonthShort } from '../../lib/calculations'
import { setCategoryBase, type YearForecast, type YearMonth } from '../../lib/yearPlan'
import type { Category, YearAdjustment } from '../../types'
import { MoneyInput } from '../budget/MoneyInput'
import { Select } from '../savings/fields'

interface Props {
  forecast: YearForecast
  categories: Category[]
  adjustments: YearAdjustment[]
  onChange: (entries: YearAdjustment[]) => void
}

export function CategoryPlan({ forecast, categories, adjustments, onChange }: Props) {
  const [open, setOpen] = useState<string>()
  const rows = categories
    .map((c) => ({
      ...c,
      amount: forecast.months.reduce((sum, m) => sum + m.byCategory[c.id], 0),
    }))
    .sort((a, b) => b.amount - a.amount)
  const other = forecast.months.reduce((sum, m) => sum + m.other, 0)
  const max = Math.max(1, ...rows.map((r) => r.amount))
  const editable = forecast.months.filter((m) => !m.planned && m.status !== 'past')

  return (
    <section className="rounded-3xl bg-card p-4 ring-1 ring-white/10 lg:p-5">
      <h2 className="font-semibold text-white">{t('year.categories')}</h2>
      <p className="mt-1 text-xs text-muted">{t('year.categoriesHint')}</p>
      <div className="mt-3 divide-y divide-white/5">
        {rows.map((row) => {
          const manual = adjustments.filter((a) => a.kind === 'base' && a.category_id === row.id)
          return (
            <div key={row.id}>
              <button
                type="button"
                className="w-full py-3 text-left text-sm hover:text-accent-soft"
                onClick={() => setOpen(open === row.id ? undefined : row.id)}
                aria-expanded={open === row.id}
              >
                <span className="flex items-center gap-2">
                  <span className="mr-auto truncate">{row.name}</span>
                  {manual.length > 0 && <span className="text-xs text-accent-soft">{t('year.manual')}</span>}
                  <span className="shrink-0 font-semibold tabular-nums">{money(row.amount)}</span>
                  <CaretDown className={open === row.id ? 'rotate-180' : ''} />
                </span>
                <span className="mt-2 block h-1.5 rounded-full bg-white/5">
                  <span
                    className="block h-full rounded-full"
                    style={{ width: (row.amount / max) * 100 + '%', backgroundColor: row.color }}
                  />
                </span>
              </button>
              {open === row.id && (
                <div className="mb-3 grid gap-3 rounded-2xl bg-ink/60 p-3">
                  <div className="grid grid-cols-3 gap-2 text-xs lg:grid-cols-4">
                    {forecast.months.map((m) => (
                      <div
                        key={m.month}
                        className={
                          manual.some((a) => a.month === m.month) && editable.includes(m)
                            ? 'text-accent-soft'
                            : 'text-slate-200'
                        }
                      >
                        <span className="block text-muted">
                          {formatMonthShort(m.month)} {m.status !== 'past' && m.planned && '✓'}
                        </span>
                        {money(m.byCategory[row.id])}
                      </div>
                    ))}
                  </div>
                  {editable.length > 0 && (
                    <BaseEditor
                      category={row}
                      months={editable}
                      manual={manual}
                      apply={(months, amount) => {
                        onChange(setCategoryBase(adjustments, row.id, months, amount))
                        setOpen(undefined)
                      }}
                    />
                  )}
                </div>
              )}
            </div>
          )
        })}
        {other !== 0 && (
          <p className="flex justify-between py-3 text-sm">
            <span>{t('year.other')}</span>
            {money(other)}
          </p>
        )}
      </div>
    </section>
  )
}

function BaseEditor({
  category,
  months,
  manual,
  apply,
}: {
  category: Category
  months: YearMonth[]
  manual: YearAdjustment[]
  apply: (months: string[], amount: number | null) => void
}) {
  const [from, setFrom] = useState(months[0].month)
  const [to, setTo] = useState(months[months.length - 1].month)
  const [amount, setAmount] = useState(months[0].baseByCategory[category.id])
  const range = months.filter((m) => m.month >= from && m.month <= to).map((m) => m.month)
  const options = months.map((m) => (
    <option key={m.month} value={m.month}>
      {formatMonthName(m.month)}
    </option>
  ))
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <div className="grid gap-1">
          <span className="text-xs text-muted">{t('year.fromMonth')}</span>
          <Select
            value={from}
            onChange={(v) => {
              setFrom(v)
              if (v > to) setTo(v)
              setAmount(months.find((m) => m.month === v)!.baseByCategory[category.id])
            }}
          >
            {options}
          </Select>
        </div>
        <div className="grid gap-1">
          <span className="text-xs text-muted">{t('year.toMonth')}</span>
          <Select value={to} onChange={setTo}>
            {options.filter((o) => o.props.value >= from)}
          </Select>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm">{t('year.monthlyBase')}</span>
        <div className="w-32">
          <MoneyInput label={t('year.monthlyBase')} value={amount} onChange={setAmount} />
        </div>
      </div>
      <p className="text-xs text-muted">{t('year.baseHint')}</p>
      <div className="flex flex-wrap justify-end gap-2">
        {manual.some((a) => range.includes(a.month)) && (
          <button
            type="button"
            className="px-2 py-2 text-sm text-accent-soft"
            onClick={() => apply(range, null)}
          >
            {t('year.restore')}
          </button>
        )}
        <button
          type="button"
          disabled={!range.length || !Number.isFinite(amount)}
          className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white"
          onClick={() => apply(range, amount)}
        >
          {t('year.applyBase', { count: range.length })}
        </button>
      </div>
    </>
  )
}
