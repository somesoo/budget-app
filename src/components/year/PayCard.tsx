import { InvoiceFields } from './InvoiceFields'
import { invoiceHomePay, readInvoice } from '../../lib/yearInvoice'
import { PencilSimple, Plus, Trash, Warning } from '@phosphor-icons/react'
import { useState } from 'react'
import { MoneyInput } from '../budget/MoneyInput'
import { Segments, Select } from '../savings/fields'
import { currentMonthKey, formatMoneyWhole, formatMonth, formatMonthName, formatMonthShort } from '../../lib/calculations'
import { grossFromNet, isCalculable } from '../../lib/plPay'
import { personLabel } from '../../lib/people'
import { contractAt, type MilestoneKind, type PayMilestone, type YearIncome } from '../../lib/yearPlan'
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
  relief_limit: 'year.milestoneLimit',
}
const milestoneReason: Record<MilestoneKind, IncomeStepReason> = {
  pit_relief_ends: 'turns_26',
  zus_starts: 'student_ends',
  student_ends_no_change: 'student_ends',
  relief_limit: 'other',
}

/**
 * A month as two lists, month and year, drawn by the app: the browser's own
 * month field doesn't exist in Safari on a Mac, where it turns into plain
 * text that can't be typed into a month.
 */
export function MonthField({
  label,
  value,
  onChange,
  years,
  clearable = true,
}: {
  label: string
  value: string | null
  onChange: (month: string | null) => void
  /** The years offered; the value's own year is always among them. */
  years: number[]
  /** Offers "—" to leave it empty. */
  clearable?: boolean
}) {
  const year = value ? Number(value.slice(0, 4)) : null
  const month = value ? value.slice(5) : null
  const yearList = year !== null && !years.includes(year) ? [...years, year].sort() : years
  const set = (y: number | null, m: string | null) => {
    if (y === null && m === null) return onChange(null)
    // picking one half first fills the other with something sensible
    const yy = y ?? yearList[0]
    const mm = m ?? '01'
    onChange(`${yy}-${mm}`)
  }
  return (
    <div className="grid min-w-0 gap-1">
      <span className="text-xs text-muted">{label}</span>
      <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-1.5">
        <Select value={month ?? ''} onChange={(v) => (v ? set(year, v) : clearable && onChange(null))}>
          {clearable && <option value="">—</option>}
          {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map((m) => (
            <option key={m} value={m}>
              {formatMonthName(`2000-${m}`)}
            </option>
          ))}
        </Select>
        <Select value={year === null ? '' : String(year)} onChange={(v) => (v ? set(Number(v), month) : clearable && onChange(null))}>
          {clearable && <option value="">—</option>}
          {yearList.map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
        </Select>
      </div>
    </div>
  )
}

/** Years from `from` to `to`, inclusive. */
export const yearRange = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i)

/** "Jan–Jun 11,367 zł · Jul 10,034 zł · …": net pay through the year, by stretch. */
function runs(pay: number[]): string {
  const out: string[] = []
  let start = 0
  for (let i = 1; i <= pay.length; i++) {
    if (i === pay.length || Math.round(pay[i]) !== Math.round(pay[start])) {
      const from = formatMonthShort(`2000-${String(start + 1).padStart(2, '0')}`)
      const to = formatMonthShort(`2000-${String(i).padStart(2, '0')}`)
      out.push(`${i - 1 === start ? from : `${from}–${to}`} ${formatMoneyWhole(pay[start])}`)
      start = i
    }
  }
  return out.join(' · ')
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

  const [editing, setEditing] = useState<number | null>(null)
  const close = () => {
    setEditing(null)
    setAdding(null)
  }

  const setFacts = (person: Person, patch: Partial<YearPersonFacts>) =>
    onChange({
      ...draft,
      people: draft.people.map((p) => (p.person === person ? { ...p, ...patch } : p)),
    })
  const removeStep = (i: number) =>
    onChange({ ...draft, income_steps: draft.income_steps.filter((_, j) => j !== i) })
  /** The person's pay is worked out from gross, so a change is best given in gross too. */
  const grossOf = (person: Person) => {
    const f = draft.people.find((p) => p.person === person)
    return f && isCalculable(f.contract) && f.gross ? f.gross : null
  }
  /** The contract a change is on: its own, else whatever holds that month. */
  const stepContract = (step: IncomeStep) => {
    if (step.contract) return step.contract
    const f = draft.people.find((p) => p.person === step.person)
    return f ? contractAt(f, draft.income_steps.filter((_, i) => i !== editing), step.from) : null
  }
  const updateStep = (step: IncomeStep) => {
    const contract = stepContract(step)
    setAdding({
      ...step, gross: isCalculable(contract) ? step.gross : null,
      invoice: contract === 'b2b' ? step.invoice : undefined,
    })
  }
  const startStep = (step: Partial<IncomeStep>) => {
    setEditing(null)
    const person = step.person ?? data.people[0]
    const gross = grossOf(person)
    setAdding({
      person,
      from: step.from ?? `${draft.year}-01`,
      net: step.net ?? 0,
      gross,
      contract: null,
      reason: step.reason ?? (gross || data.basePay[person] ? 'raise' : 'new_job'),
      note: null,
    })
  }

  const b2b = adding && stepContract(adding) === 'b2b'
  const invoice = b2b ? adding.invoice : undefined
  const grossMode = adding && isCalculable(stepContract(adding)) && adding.gross != null
  const saveStep = () => {
    if (!adding) return
    const next: IncomeStep = {
      ...adding,
      gross: grossMode ? adding.gross : null,
      contract: b2b ? 'b2b' : adding.contract,
      net: invoice ? invoiceHomePay(invoice) : adding.net,
      invoice, homeNetConfirmed: b2b && !invoice ? true : undefined,
    }
    const income_steps = [...draft.income_steps]
    income_steps[editing ?? income_steps.length] = next
    onChange({ ...draft, income_steps })
    close()
  }
  return (
    <section id="year-pay" className="scroll-mt-4 rounded-3xl bg-white/5 p-4 ring-1 ring-white/10">
      <h2 className="text-base font-semibold text-white">{t('year.payTitle')}</h2>
      <p className="mt-1 text-sm text-slate-300">
        {t('year.payTotal', { amount: formatMoneyWhole(data.income.yearTotal) })}
      </p>

      <div className="mt-4 grid gap-4">
        {draft.people.map((facts) => {
          const base = data.basePay[facts.person]
          const pay = data.income.byPerson[facts.person] ?? []
          const entries = data.income.entries.filter((e) => e.person === facts.person && e.month >= currentMonthKey())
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
              {entries.map((e) => (
                <p key={e.month} className="mt-2 text-xs text-accent-soft">
                  {formatMonth(e.month)}
                  {e.pay !== null && ' · ' + t('year.loggedPay', { amount: formatMoneyWhole(e.pay) })}
                  {e.extra > 0 && ' · ' + t('year.loggedExtra', { amount: formatMoneyWhole(e.extra) })}
                </p>
              ))}
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <MonthField
                  label={t('year.turns26')}
                  years={yearRange(draft.year - 2, draft.year + 6)}
                  value={facts.turns26}
                  onChange={(turns26) => setFacts(facts.person, { turns26 })}
                />
                <MonthField
                  label={t('year.studentUntil')}
                  years={yearRange(draft.year - 2, draft.year + 6)}
                  value={facts.studentUntil}
                  onChange={(studentUntil) => setFacts(facts.person, { studentUntil })}
                />
                <label className="grid min-w-0 gap-1 sm:col-span-2">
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
              {isCalculable(facts.contract) ? (
                <div className="mt-3 grid gap-2">
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="grid gap-1">
                      <span className="text-xs text-muted">{t('year.gross')}</span>
                      <div className="w-36">
                        <MoneyInput
                          label={t('year.gross')}
                          value={facts.gross ?? 0}
                          onChange={(g) => setFacts(facts.person, { gross: g > 0 ? g : null })}
                        />
                      </div>
                    </label>
                    {base !== null && (
                      <button
                        type="button"
                        onClick={() =>
                          setFacts(facts.person, {
                            gross: grossFromNet(base, currentMonthKey(), {
                              contract: facts.contract as 'employment' | 'mandate',
                              turns26: facts.turns26,
                              studentUntil: facts.studentUntil,
                              pit2: facts.pit2,
                            }),
                          })
                        }
                        className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white active:scale-[0.97]"
                      >
                        {t('year.grossFromNet', { amount: formatMoneyWhole(base) })}
                      </button>
                    )}
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={facts.pit2}
                      onChange={(e) => setFacts(facts.person, { pit2: e.target.checked })}
                      className="h-4 w-4 accent-[var(--accent,#3987e5)]"
                    />
                    {t('year.pit2')}
                  </label>
                  {facts.gross ? (
                    <p className="text-xs text-slate-300">
                      {t('year.netWorkedOut')}{' '}
                      <span className="tabular-nums text-white">{runs(pay)}</span>
                    </p>
                  ) : (
                    <p className="text-xs text-muted">{t('year.grossHelp')}</p>
                  )}
                  {facts.gross && !facts.turns26 && (
                    <p className="text-xs text-amber-200">{t('year.no26Warning')}</p>
                  )}
                </div>
              ) : (
                facts.contract && <p className="mt-3 text-xs text-muted">{t('year.grossNotForB2b')}</p>
              )}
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
                    {m.before !== null && m.after !== null
                      ? ` ${t('year.milestoneAuto', { before: formatMoneyWhole(m.before), after: formatMoneyWhole(m.after) })}`
                      : m.covered && ` ${t('year.milestoneCovered')}`}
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
                  {t(s.gross ? 'year.stepLineGross' : 'year.stepLine', {
                    name: personLabel(s.person),
                    month: formatMonth(s.from),
                    amount: formatMoneyWhole(s.gross ?? s.net),
                  })}
                </span>
                <span className="block text-xs text-muted">
                  {t(reasonLabel[s.reason])}
                  {s.contract ? ` · ${t(contractLabel[s.contract])}` : ''}
                  {s.invoice && ' · ' + t('year.invoiceLine', { amount: formatMoneyWhole(s.invoice.amount) })}
                  {s.note ? ` · ${s.note}` : ''}
                </span>
                {stepContract(s) === 'b2b' && !s.invoice && !s.homeNetConfirmed && (
                  <span className="block text-xs text-amber-200">{t('year.checkB2b')}</span>
                )}
              </span>
              <button type="button" aria-label={t('year.editStep')} disabled={!!adding}
                onClick={() => { setEditing(i); setAdding(s) }}
                className="rounded-full p-2 text-accent-soft disabled:opacity-40">
                <PencilSimple aria-hidden />
              </button>
              <button
                type="button"
                disabled={!!adding}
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
                <Select
                  value={adding.person}
                  onChange={(person) => updateStep({
                    ...adding, person, invoice: undefined, gross: grossOf(person), net: data.basePay[person] ?? 0,
                    reason: grossOf(person) || data.basePay[person] ? 'raise' : 'new_job',
                  })}
                >
                  {data.people.map((p) => (
                    <option key={p} value={p}>
                      {personLabel(p)}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <div className="col-span-2">
            <MonthField
              label={t('year.fromMonth')}
              years={yearRange(draft.year - 1, draft.year)}
              clearable={false}
              value={adding.from}
              onChange={(from) => from && updateStep({ ...adding, from })}
            />
            </div>
            <label className="col-span-2 grid gap-1">
              <span className="text-xs text-muted">{t('year.stepContract')}</span>
              <Select
                value={adding.contract ?? ''}
                onChange={(v) => {
                  const contract = v ? (v as ContractKind) : null
                  updateStep({ ...adding, contract, reason: contract && contract !== adding.contract ? 'new_job' : adding.reason })
                }}
              >
                <option value="">{t('year.stepContractSame')}</option>
                {CONTRACTS.map((c) => (
                  <option key={c} value={c}>
                    {t(contractLabel[c])}
                  </option>
                ))}
              </Select>
            </label>
            {isCalculable(stepContract(adding)) && (
              <div className="col-span-2">
                <Segments
                  value={adding.gross != null ? 'gross' : 'net'}
                  onChange={(v) =>
                    setAdding({ ...adding, gross: v === 'gross' ? (grossOf(adding.person) ?? 0) : null })
                  }
                  options={[
                    { value: 'gross', label: t('year.modeGross') },
                    { value: 'net', label: t('year.modeNet') },
                  ]}
                />
              </div>
            )}
            {b2b && (
              <div className="col-span-2">
                <Segments value={invoice ? 'invoice' : 'home'}
                  onChange={(v) => setAdding({
                    ...adding, gross: null,
                    invoice: v === 'invoice' ? invoice ?? {
                      amount: adding.net, vatIncluded: 0, tax: 0, social: 0, health: 0, costs: 0,
                    } : undefined,
                  })}
                  options={[
                    { value: 'home', label: t('year.homeNet') },
                    { value: 'invoice', label: t('year.invoiceMode') },
                  ]}
                />
              </div>
            )}
            {invoice ? (
              <InvoiceFields value={invoice} onChange={(value) => setAdding({ ...adding, invoice: value })} />
            ) : (
              <div className="col-span-2 grid gap-1">
                <span className="text-xs text-muted">
                  {t(grossMode ? 'year.grossPay' : b2b ? 'year.homeNet' : 'year.netPay')}
                </span>
                <MoneyInput
                  label={t(grossMode ? 'year.grossPay' : b2b ? 'year.homeNet' : 'year.netPay')}
                  value={grossMode ? adding.gross! : adding.net}
                  onChange={(v) => setAdding(grossMode ? { ...adding, gross: v } : { ...adding, net: v })}
                />
              </div>
            )}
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
            <p className="col-span-2 text-xs text-muted">{t('year.reasonHelp')}</p>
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
              onClick={close}
              className="rounded-full px-3 py-2 text-sm text-muted active:bg-white/10"
            >
              {t('year.cancel')}
            </button>
            <button
              type="button"
              disabled={invoice ? !readInvoice(invoice) : (grossMode ? adding.gross! : adding.net) <= 0}
              onClick={saveStep}
              className="rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white active:scale-[0.97] disabled:opacity-40"
            >
              {t(editing === null ? 'year.addStep' : 'year.applyStep')}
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
