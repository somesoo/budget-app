import { t } from '../../i18n'
import { formatMoney } from '../../lib/calculations'
import { invoiceHomePay, readInvoice } from '../../lib/yearInvoice'
import type { InvoiceBudget } from '../../types'
import { MoneyInput } from '../budget/MoneyInput'

export function InvoiceFields({ value, onChange }: {
  value: InvoiceBudget
  onChange: (invoice: InvoiceBudget) => void
}) {
  const net = invoiceHomePay(value)
  return (
    <div className="col-span-2 grid grid-cols-2 gap-3">
      {(['amount', 'vatIncluded', 'tax', 'social', 'health', 'costs'] as const).map((field) => {
        const label = t(({
          amount: 'year.invoiceAmount', vatIncluded: 'year.invoiceVat', tax: 'year.invoiceTax',
          social: 'year.invoiceSocial', health: 'year.invoiceHealth', costs: 'year.invoiceCosts',
        } as const)[field])
        const update = (v: number) => onChange({ ...value, [field]: v })
        return (
          <div className="grid min-w-0 content-end gap-1" key={field}>
            <span className="text-xs text-muted">{label}</span>
            {field === 'tax' || field === 'vatIncluded' ? (
              <input
                key={field}
                type="number" step="0.01" min={0} max={100} inputMode="decimal"
                aria-label={label} value={Number.isNaN(value[field]) ? '' : value[field]}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => update(e.currentTarget.valueAsNumber)}
                className="w-full rounded-xl bg-white/5 px-2.5 py-1.5 text-right text-[15px] font-semibold text-white ring-1 ring-white/10"
              />
            ) : <MoneyInput label={label} value={value[field]} onChange={update} />}
          </div>
        )
      })}
      <p className="col-span-2 text-xs text-muted">{t('year.invoiceHint')}</p>
      <p aria-live="polite" className="col-span-2 rounded-xl bg-white/5 p-3 text-sm font-medium">
        {readInvoice(value)
          ? t('year.invoiceResult', { amount: formatMoney(net), reserve: formatMoney(value.amount - net) })
          : <span className="text-amber-200">{t('year.invoiceInvalid')}</span>}
      </p>
    </div>
  )
}
