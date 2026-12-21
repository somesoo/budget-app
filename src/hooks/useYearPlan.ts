import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { invoiceHomePay, readInvoice } from '../lib/yearInvoice'
import { supabase } from '../lib/supabaseClient'
import { isMissingTable } from './useSavings'
import type {
  ContractKind,
  IncomeStep,
  IncomeStepReason,
  YearAdjustment,
  YearPersonFacts,
  YearPlan,
} from '../types'

export const yearPlanKey = (year: number) => ['year_plans', year] as const

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const month = (v: unknown) => (typeof v === 'string' && MONTH.test(v) ? v : null)
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null)
const rows = (raw: unknown) =>
  (Array.isArray(raw) ? raw : []).filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')

const CONTRACTS: ContractKind[] = ['employment', 'mandate', 'b2b', 'other']
const REASONS: IncomeStepReason[] = ['raise', 'turns_26', 'student_ends', 'new_job', 'other']

function normalizePeople(raw: unknown): YearPersonFacts[] {
  return rows(raw).flatMap((r) =>
    typeof r.person === 'string'
      ? [
          {
            person: r.person,
            turns26: month(r.turns26),
            studentUntil: month(r.studentUntil),
            contract: CONTRACTS.includes(r.contract as ContractKind) ? (r.contract as ContractKind) : null,
            gross: Number(r.gross) > 0 ? Number(r.gross) : null,
            pit2: r.pit2 !== false,
          },
        ]
      : [],
  )
}

function normalizeSteps(raw: unknown): IncomeStep[] {
  return rows(raw).flatMap((r) => {
    const from = month(r.from)
    const net = Number(r.net)
    const gross = Number(r.gross) > 0 ? Number(r.gross) : null
    if (typeof r.person !== 'string' || !from || !Number.isFinite(net) || net < 0) return []
    const reason = REASONS.includes(r.reason as IncomeStepReason) ? (r.reason as IncomeStepReason) : 'other'
    const contract = CONTRACTS.includes(r.contract as ContractKind) ? (r.contract as ContractKind) : null
    const invoice = contract === 'b2b' ? readInvoice(r.invoice) : undefined
    return [{
      person: r.person, from, net: invoice ? invoiceHomePay(invoice) : net,
      gross: invoice ? null : gross, contract, reason, note: text(r.note),
      ...(invoice && { invoice }),
      ...(contract === 'b2b' && !r.invoice && r.homeNetConfirmed === true && { homeNetConfirmed: true }),
    }]
  })
}

function normalizeAdjustments(raw: unknown): YearAdjustment[] {
  return rows(raw).flatMap<YearAdjustment>((r) => {
    const m = month(r.month)
    const amount = Number(r.amount)
    if (!m || !Number.isFinite(amount)) return []
    if (r.kind === 'buffer' && amount > 0) {
      return [{ kind: 'buffer', month: m, category_id: null, amount, note: null }]
    }
    if (r.kind === 'base') {
      return typeof r.category_id === 'string' && amount >= 0
        ? [{ kind: 'base', month: m, category_id: r.category_id, amount, note: null }]
        : []
    }
    if (r.kind || amount === 0) return []
    return [{ month: m, category_id: typeof r.category_id === 'string' ? r.category_id : null, amount, note: text(r.note) }]
  })
}

function normalize(row: Record<string, unknown>): YearPlan {
  const inflation = Number(row.inflation)
  const share = Number(row.raise_save_share)
  return {
    year: Number(row.year),
    inflation: Number.isFinite(inflation) ? inflation : 0,
    raise_save_share: Number.isFinite(share) ? Math.min(Math.max(share, 0), 100) : 50,
    people: normalizePeople(row.people),
    income_steps: normalizeSteps(row.income_steps),
    adjustments: normalizeAdjustments(row.adjustments),
    dismissed: Array.isArray(row.dismissed) ? row.dismissed.filter((x): x is string => typeof x === 'string') : [],
    note: text(row.note),
    updated_at: String(row.updated_at),
  }
}

interface YearPlanData {
  plan: YearPlan | null
  /** False until migration 0024 has run. */
  available: boolean
}

/** The year's plan, or null when it has none yet. */
export function useYearPlan(year: number) {
  return useQuery({
    queryKey: yearPlanKey(year),
    queryFn: async (): Promise<YearPlanData> => {
      const { data, error } = await supabase.from('year_plans').select('*').eq('year', year).maybeSingle()
      if (error) {
        if (isMissingTable(error)) return { plan: null, available: false }
        throw error
      }
      return { plan: data ? normalize(data) : null, available: true }
    },
  })
}

export function useSaveYearPlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (plan: Omit<YearPlan, 'updated_at'>) => {
      const row = { ...plan, updated_at: new Date().toISOString() }
      const { error } = await supabase.from('year_plans').upsert(row, { onConflict: 'year' })
      if (error) throw error
    },
    onSuccess: async (_result, plan) => {
      await qc.cancelQueries({ queryKey: yearPlanKey(plan.year) })
      qc.setQueryData<YearPlanData>(yearPlanKey(plan.year), {
        plan: { ...plan, updated_at: new Date().toISOString() },
        available: true,
      })
    },
    onSettled: (_d, _e, plan) => void qc.invalidateQueries({ queryKey: yearPlanKey(plan.year) }),
  })
}
