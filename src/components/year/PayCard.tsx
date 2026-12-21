import { Plus, Trash, Warning } from '@phosphor-icons/react'
import { useState } from 'react'
import { MoneyInput } from '../budget/MoneyInput'
import { Select } from '../savings/fields'
import { formatMoneyWhole, formatMonth, formatMonthName } from '../../lib/calculations'
import { personLabel } from '../../lib/people'
import type { MilestoneKind, PayMilestone, YearIncome } from '../../lib/yearPlan'
import type {
  ContractKind,
  IncomeStep,
  IncomeStepReason,
  Person,
  YearPersonFacts,
  YearPlan,
} from '../../types'
import { t, type MessageKey } from '../../i18n'

type Draft = Omit<YearPlan, 'updated_at'>

const CONTRACTS: ContractKind[] = ['employment', 'mandate', 'b2b', 'other']
const REASONS: IncomeStepReason[] = ['raise', 'turns_26', 'student_ends', 'new_job', 'other']

const contractLabel: Record<ContractKind, MessageKey> = {
  employment: 'year.contractEmployment',
  mandate: 'year.contractMandate',
  b2b: 'year.contractB2b',
  other: 'year.contractOther',
}
const reasonLabel: Record<IncomeStepReason, MessageKey> = {
  raise: 'year.reasonRaise',
  turns_26: 'year.reasonTurns26',
  student_ends: 'year.reasonStudentEnds',
  new_job: 'year.reasonNewJob',
  other: 'year.reasonOther',
}
const milestoneText: Record<MilestoneKind, MessageKey> = {
  pit_relief_ends: 'year.milestonePit',
  zus_starts: 'year.milestoneZus',
  student_ends_no_change: 'year.milestoneNoChange',
}
const milestoneReason: Record<MilestoneKind, IncomeStepReason> = {
  pit_relief_ends: 'turns_26',
  zus_starts: 'student_ends',
  student_ends_no_change: 'student_ends',
}

/** A month picked with the phone's own month picker; empty clears it. */
export function MonthField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string | null
  onChange: (month: string | null) => void
}) {
  return (
    <label className="grid gap-1">
      <span className="text-xs text-muted">{label}</span>
      <input
        type="month"
        value={value ?? ''}
        onChange={(e) => onChange(/^\d{4}-\d{2}$/.test(e.target.value) ? e.target.value : null)}
        className="w-full rounded-xl bg-white/5 px-2.5 py-1.5 text-sm text-white ring-1 ring-white/10 [color-scheme:dark] focus:outline-none focus:ring-white/40"
      />
    </label>
  )
}

interface Props {
  draft: Draft
  onChange: (d: Draft) => void
  data: {
    people: Person[]
    basePay: Record<Person, number | null>
    income: YearIncome
    milestones: PayMilestone[]
  }
}

/**
 * Pay through the year, per person: what they usually bring in, the facts
 * that change it in Poland (turning 26, the end of studies, the contract),
 * the months the app expects a change, and the changes entered.
 */
export function PayCard({ draft, onChange, data }: Props) {
  const [adding, setAdding] = useState<IncomeStep | null>(null)

  const setFacts = (person: Person, patch: Partial<YearPersonFacts>) =>
    onChange({
      ...draft,
      people: draft.people.map((p) => (p.person === person ? { ...p, ...patch } : p)),
    })
  const removeStep = (i: number) =>
    onChange({ ...draft, income_steps: draft.income_steps.filter((_, j) => j !== i) })
  const startStep = (step: Partial<IncomeStep>) =>
    setAdding({
      person: step.person ?? data.people[0],
      from: step.from ?? `${draft.year}-01`,
      net: step.net ?? 0,
      reason: step.reason ?? 'raise',
      note: null,
    })

  return (
    <section className="rounded-3xl bg-white/5 p-4 ring-1 ring-white/10">
      <h2 className="text-base font-semibold text-white">{t('year.payTitle')}</h2>
      <p className="mt-1 text-sm text-slate-300">
        {t('year.payTotal', { amount: formatMoneyWhole(data.income.yearTotal) })}
      </p>

      <div className="mt-4 grid gap-4">
        {draft.people.map((facts) => {
          const base = data.basePay[facts.person]
          const pay = data.income.byPerson[facts.person] ?? []
          const total = pay.reduce((a, b) => a + b, 0)
          return (
            <div key={facts.person} className="rounded-2xl bg-white/[0.03] p-3 ring-1 ring-white/5">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-semibold text-white">{personLabel(facts.person)}</h3>
                <span className="text-sm tabular-nums text-slate-300">
                  {t('year.personYear', { amount: formatMoneyWhole(total) })}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted">
                {base === null
                  ? t('year.noPay')
                  : t('year.usualPay', { amount: formatMoneyWhole(base) })}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                <MonthField
                  label={t('year.turns26')}
                  value={facts.turns26}
                  onChange={(turns26) => setFacts(facts.person, { turns26 })}
                />
                <MonthField
                  label={t('year.studentUntil')}
                  value={facts.studentUntil}
                  onChange={(studentUntil) => setFacts(facts.person, { studentUntil })}
                />
                <label className="col-span-2 grid gap-1 sm:col-span-1">
                  <span className="text-xs text-muted">{t('year.contract')}</span>
                  <Select
                    value={facts.contract ?? ''}
                    onChange={(v) =>
                      setFacts(facts.person, { contract: v ? (v as ContractKind) : null })
                    }
                  >
                    <option value="">{t('year.contractUnknown')}</option>
                    {CONTRACTS.map((c) => (
                      <option key={c} value={c}>
                        {t(contractLabel[c])}
                      </option>
                    ))}
                  </Select>
                </label>
              </div>
            </div>
          )
        })}
      </div>

      {data.milestones.length > 0 && (
        <ul className="mt-4 grid gap-2">
          {data.milestones.map((m) => {
            const open = m.needsStep && !m.covered
            return (
              <li
                key={`${m.person}-${m.kind}`}
                className={`rounded-2xl p-3 text-sm ${open ? 'bg-amber-500/10 text-amber-100' : 'bg-white/[0.03] text-slate-300'}`}
              >
                <p className="flex items-start gap-2">
                  {open && <Warning aria-hidden className="mt-0.5 shrink-0" />}
                  <span>
                    {t(milestoneText[m.kind], {
                      name: personLabel(m.person),
                      month: formatMonthName(m.month),
                    })}
                    {m.covered && ` ${t('year.milestoneCovered')}`}
                  </span>
                </p>
                {open && (
                  <button
                    type="button"
                    onClick={() =>
                      startStep({
                        person: m.person,
                        from: m.month,
                        reason: milestoneReason[m.kind],
                        // what they'd earn then without this change: the starting point to adjust
                        net:
                          data.income.byPerson[m.person]?.[Number(m.month.slice(5)) - 1] ??
                          data.basePay[m.person] ??
                          0,
                      })
                    }
                    className="mt-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white active:scale-[0.97]"
                  >
                    {t('year.enterNewPay')}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <h3 className="mt-5 text-sm font-semibold text-white">{t('year.stepsTitle')}</h3>
      {draft.income_steps.length === 0 ? (
        <p className="mt-1 text-sm text-muted">{t('year.stepsEmpty')}</p>
      ) : (
        <ul className="mt-2 grid gap-1.5">
          {draft.income_steps.map((s, i) => (
            <li
              key={`${s.person}-${s.from}-${i}`}
              className="flex items-center gap-2 rounded-xl bg-white/[0.03] px-3 py-2 text-sm"
            >
              <span className="min-w-0 flex-1">
                <span className="text-white">
                  {t('year.stepLine', {
                    name: personLabel(s.person),
                    month: formatMonth(s.from),
                    amount: formatMoneyWhole(s.net),
                  })}
                </span>
                <span className="block text-xs text-muted">
                  {t(reasonLabel[s.reason])}
                  {s.note ? ` · ${s.note}` : ''}
                </span>
              </span>
              <button
                type="button"
                onClick={() => removeStep(i)}
                aria-label={t('year.remove')}
                className="rounded-full p-2 text-muted active:bg-white/10"
              >
                <Trash aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      {adding ? (
        <div className="mt-3 grid gap-2 rounded-2xl bg-white/[0.03] p-3 ring-1 ring-white/10">
          <div className="grid grid-cols-2 gap-2">
            {data.people.length > 1 && (
              <label className="col-span-2 grid gap-1">
                <span className="text-xs text-muted">{t('year.who')}</span>
                <Select value={adding.person} onChange={(person) => setAdding({ ...adding, person })}>
                  {data.people.map((p) => (
                    <option key={p} value={p}>
                      {personLabel(p)}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <MonthField
              label={t('year.fromMonth')}
              value={adding.from}
              onChange={(from) => from && setAdding({ ...adding, from })}
            />
            <label className="grid gap-1">
              <span className="text-xs text-muted">{t('year.netPay')}</span>
              <MoneyInput
                label={t('year.netPay')}
                value={adding.net}
                onChange={(net) => setAdding({ ...adding, net })}
              />
            </label>
            <label className="col-span-2 grid gap-1">
              <span className="text-xs text-muted">{t('year.reason')}</span>
              <Select
                value={adding.reason}
                onChange={(v) => setAdding({ ...adding, reason: v as IncomeStepReason })}
              >
                {REASONS.map((r) => (
                  <option key={r} value={r}>
                    {t(reasonLabel[r])}
                  </option>
                ))}
              </Select>
            </label>
            <label className="col-span-2 grid gap-1">
              <span className="text-xs text-muted">{t('year.stepNote')}</span>
              <input
                value={adding.note ?? ''}
                onChange={(e) => setAdding({ ...adding, note: e.target.value || null })}
                className="rounded-xl bg-white/5 px-2.5 py-1.5 text-sm text-white ring-1 ring-white/10 focus:outline-none focus:ring-white/40"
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
              disabled={adding.net <= 0}
              onClick={() => {
                onChange({ ...draft, income_steps: [...draft.income_steps, adding] })
                setAdding(null)
              }}
              className="rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white active:scale-[0.97] disabled:opacity-40"
            >
              {t('year.addStep')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => startStep({ net: data.basePay[data.people[0]] ?? 0 })}
          className="mt-3 flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold text-white active:scale-[0.97]"
        >
          <Plus weight="bold" aria-hidden /> {t('year.newStep')}
        </button>
      )}

      <p className="mt-4 text-xs text-muted">{t('year.payRules')}</p>
    </section>
  )
}
