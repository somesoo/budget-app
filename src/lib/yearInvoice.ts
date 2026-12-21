import type { InvoiceBudget } from '../types'
import { roundMoney } from './calculations'

// Budget reserves supplied by the household. No assumption about tax eligibility.
export function invoiceHomePay(b: InvoiceBudget) {
  const sales = b.amount / (1 + b.vatIncluded / 100)
  return roundMoney(sales * (1 - b.tax / 100) - b.social - b.health - b.costs)
}

export function readInvoice(value: unknown): InvoiceBudget | undefined {
  if (!value || typeof value !== 'object') return
  const { amount, vatIncluded, tax, social, health, costs } = value as InvoiceBudget
  if (![amount, vatIncluded, tax, social, health, costs].every((v) => Number.isFinite(v) && v >= 0)) return
  if (amount === 0 || vatIncluded > 100 || tax > 100) return
  const invoice = { amount, vatIncluded, tax, social, health, costs }
  return invoiceHomePay(invoice) >= 0 ? invoice : undefined
}
