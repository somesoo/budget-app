/** A person's id, stored verbatim in the database; `lib/people` has their names. */
export type Person = string

export interface Category {
  id: string
  name: string
  color: string
  /** The default limit — a month with its own plan (BudgetPlan.limits) overrides it. */
  monthly_limit: number
  sort_order: number
  /** Hidden from adding and planning; old expenses still show its name. */
  archived: boolean
  /** In the Home donut. Off for fixed costs like rent, which would swamp it. */
  show_in_chart: boolean
  /**
   * 'monthly' starts over every month and counts toward the month's budget.
   * 'project' (a trip) runs across months against budget_total and stays out
   * of the monthly numbers; it's paid for from savings.
   */
  kind: 'monthly' | 'project'
  /** A project's budget for the whole of it; null when it has none. */
  budget_total: number | null
  /** A project's dates, ISO YYYY-MM-DD; either may be open. */
  starts_on: string | null
  ends_on: string | null
  /** The savings goal a project is paid from. */
  goal_id: string | null
  /**
   * One person's allowance (migration 0013): its tile shows only on their
   * phone, and the other sees its amounts but not its notes. Null: shared.
   */
  owner: Person | null
  /**
   * What kind of spending it is, for where the pay went (migration 0020).
   * Null: not picked, the app guesses (see lib/paySplit).
   */
  spending_group: SpendingGroup | null
}

/** The general kinds of spending a category belongs to. */
export type SpendingGroup = 'daily' | 'bills' | 'debts' | 'fun' | 'other'

export interface Expense {
  id: string
  amount: number
  category_id: string
  person: Person
  note: string | null
  /** ISO date, YYYY-MM-DD, in local time — never shifted by timezone. */
  expense_date: string
  created_at: string
}

export interface Goal {
  id: string
  name: string
  /** 0 means open-ended, like an emergency fund that just grows. */
  target_amount: number
  /** Before savings accounts (migration 0007): what was saved. After: unused, see allocations. */
  current_amount: number
  target_date: string | null
  color: string
  sort_order: number
  archived: boolean
  note: string | null
  /** The emergency fund (migration 0013): measured in months of spending, filled first. */
  is_emergency: boolean
  /** The fund the rarer regular bills are paid from (see RecurringCost). */
  is_bills_fund: boolean
}

export type AccountKind =
  | 'savings'
  | 'deposit'
  | 'investment'
  | 'retirement'
  /** Polish tax-free retirement accounts with a yearly contribution limit (migration 0010). */
  | 'ike'
  | 'ikze'
  /** Pracownicze Plany Kapitałowe: workplace retirement savings, with the employer's and the state's part. */
  | 'ppk'
  /** Polish treasury bonds (EDO, COI, …), some indexed to inflation. */
  | 'bonds'
  | 'cash'
  | 'other'

/** Where savings are: a bank account, a deposit, cash. Its balance is the sum of its movements. */
export interface SavingsAccount {
  id: string
  name: string
  kind: AccountKind
  owner: Person | 'joint'
  /** Yearly, in percent; null when it earns nothing. */
  interest_rate: number | null
  color: string
  sort_order: number
  archived: boolean
  note: string | null
  created_at: string
}

export type MovementKind =
  | 'deposit'
  | 'withdrawal'
  | 'interest'
  | 'adjustment'
  | 'transfer'
  /** An expense paid from a goal, taken off the account (migration 0016). */
  | 'spending'

export interface SavingsMovement {
  id: string
  account_id: string
  kind: MovementKind
  /** Signed: money in is positive, money out negative. */
  amount: number
  /** ISO YYYY-MM-DD, local time. */
  movement_date: string
  person: Person | null
  note: string | null
  goal_id: string | null
  /** Shared by the two halves of a transfer between accounts. */
  transfer_id: string | null
  /** The loan a deposit pays back (migration 0011). */
  loan_id: string | null
  /** The expense a 'spending' movement belongs to (migration 0016). */
  expense_id: string | null
  created_at: string
}

/**
 * Money borrowed from savings for a need that couldn't wait: taken from a
 * goal (or what's unassigned) on an account, paid back in monthly instalments.
 */
export interface SavingsLoan {
  id: string
  account_id: string
  /** The goal it goes back to; null for money that was unassigned. */
  goal_id: string | null
  amount: number
  /** The instalment each month's plan pays back. */
  monthly: number
  /** What it was for. */
  note: string
  created_at: string
}

/** The part of an account's balance set aside for a goal. */
export interface Allocation {
  account_id: string
  goal_id: string
  amount: number
}

export type NewExpense = Omit<Expense, 'id' | 'created_at'>

export interface Income {
  id: string
  amount: number
  person: Person
  note: string | null
  /** ISO date, YYYY-MM-DD, local time. */
  income_date: string
  /**
   * The month it pays for, when not the one it arrived in: a paycheck on the
   * 28th for the month after (migration 0013). Null: income_date's month.
   */
  for_month: string | null
  /**
   * Money that won't come again (a returned deposit, something sold), as
   * opposed to pay. Left out of the typical income (migration 0014).
   */
  one_off: boolean
  created_at: string
}

export type NewIncome = Omit<Income, 'id' | 'created_at'>

/** One recommendation as returned by /api/advice (Gemini, schema-constrained). */
export interface Recommendation {
  title: string
  detail: string
  /** Rough monthly effect in złoty, if the model could ground one in the data. */
  monthlyImpact: number | null
  /** What it's about; absent in advice stored before it was asked for. */
  area?: AdviceArea
}

export type AdviceArea = 'spending' | 'savings' | 'goals' | 'income' | 'other'

export interface Advice {
  id: string
  month: string
  content: { summary: string; recommendations: Recommendation[]; model: string }
  created_at: string
}

/** One month's plan. Months differ, so each can set its own numbers. */
export interface BudgetPlan {
  month: string
  /** Income the plan counts on. */
  income: number
  /** What the month means to put aside, in total (allocations included). */
  savings: number
  /** Category id → limit for this month. A missing id falls back to the category's default. */
  limits: Record<string, number>
  /** Where the savings go: goals and IKE/IKZE. What they don't cover is "other savings". */
  allocations: PlanAllocation[]
  /** The goals the previous month's unspent money is split between; empty leaves it on the account. */
  carryover: PlanCarryover[]
  /** Of the unspent money, what stays on the account as a cushion before the goals get theirs. */
  carryover_keep: number
  /** What's unusual about the month, in your own words. */
  note: string | null
  updated_at: string
}

/** One goal that gets part of the month before's unspent money. */
export interface PlanCarryover {
  goal_id: string
  /** Where the goal's money is kept; null when there's no account yet. */
  account_id: string | null
  /**
   * Its part of what's left after the fixed amounts, in percent; the parts
   * add up to 100. Ignored when `fixed` is set.
   */
  share: number
  /** A set amount in złoty instead of a percentage; taken first, in order. */
  fixed?: number | null
}

/**
 * Part of a month's savings with a destination. With a goal it's money for
 * that goal, kept on `account_id`; without one it's money onto the account
 * itself (a monthly IKE payment). `account_id` is null only for a goal when
 * there's no account to put it on yet.
 */
export interface PlanAllocation {
  account_id: string | null
  goal_id: string | null
  amount: number
  /** An instalment paying back a loan from savings, see SavingsLoan. */
  loan_id?: string | null
}

/** A drafted plan as returned by /api/plan (Gemini, schema-constrained). */
export interface PlanSuggestion {
  summary: string
  savings: number | null
  categories: { id: string; amount: number; reason: string }[]
  tips: string[]
  model: string
}

/** A conversation in the Ask tab, shared by both phones. */
export interface ChatThread {
  id: string
  title: string
  created_at: string
  updated_at: string
}

export interface ChatMessage {
  id: string
  thread_id: string
  role: 'user' | 'assistant'
  content: string
  /** Who asked; null for the assistant. */
  person: Person | null
  created_at: string
}

export type DebtKind = 'mortgage' | 'loan' | 'card' | 'installments' | 'private' | 'other'

/** Money owed: a mortgage, a loan, a card. What's owed is its latest DebtBalance. */
export interface Debt {
  id: string
  name: string
  kind: DebtKind
  owner: Person | 'joint'
  /** Yearly, in percent; null or 0 for interest-free instalments. */
  interest_rate: number | null
  /** The instalment, or for a card what's paid off it each month. */
  monthly_payment: number
  color: string
  sort_order: number
  /** Paid off and put away; still counted in net worth history. */
  archived: boolean
  note: string | null
  created_at: string
}

/** What a debt stood at on a day: each update of the balance adds one. */
export interface DebtBalance {
  id: string
  debt_id: string
  /** ISO YYYY-MM-DD, local time. */
  balance_date: string
  balance: number
  note: string | null
  created_at: string
}

/**
 * A cost that comes back every `every_months`: a subscription, or a bill
 * like the car insurance. `due_on` is one date it's due; the next ones follow
 * from it.
 */
export interface RecurringCost {
  id: string
  name: string
  kind: 'subscription' | 'bill'
  amount: number
  every_months: 1 | 2 | 3 | 6 | 12
  /** ISO YYYY-MM-DD. */
  due_on: string
  category_id: string | null
  /** One person's; null when it's shared. */
  owner: Person | null
  archived: boolean
  /** When it was last checked it's still wanted (subscriptions). */
  reviewed_on: string | null
  note: string | null
  /** Logs itself as an expense on each due date (migration 0022). */
  auto_log: boolean
  created_at: string
}

/** The kind of contract a person is paid on; it decides what turning 26 or finishing studies changes. */
export type ContractKind = 'employment' | 'mandate' | 'b2b' | 'other'

/**
 * What the year plan needs to know about a person to see changes in pay
 * coming (migration 0024). Months are YYYY-MM; null when not known or not
 * relevant.
 */
export interface YearPersonFacts {
  person: Person
  /** The month of their 26th birthday: the PIT relief for the young ends. */
  turns26: string | null
  /** The month their student status ends (the diploma exam, or leaving). */
  studentUntil: string | null
  contract: ContractKind | null
  /**
   * Monthly gross pay. Set (on a contract of employment or mandate), the
   * year's net pay is worked out from it under Polish rules (lib/plPay)
   * instead of taken as entered. Null: net pay as entered.
   */
  gross: number | null
  /** PIT-2 filed with the employer: the tax-reducing 300 zł a month. */
  pit2: boolean
}

export type IncomeStepReason = 'raise' | 'turns_26' | 'student_ends' | 'new_job' | 'other'

/** Percent reserves on sales excluding VAT, fixed monthly amounts in PLN. */
export interface InvoiceBudget {
  amount: number
  vatIncluded: number
  tax: number
  social: number
  health: number
  costs: number
}

/** From `from` on, `person` brings in `net` a month, until a later step. */
export interface IncomeStep {
  person: Person
  /** YYYY-MM. */
  from: string
  /** Net pay a month, as it lands on the account; ignored when `gross` is set. */
  net: number
  /** A new gross instead: net is then worked out from it (lib/plPay). */
  gross?: number | null
  /** From this month on paid on another contract; null or missing: unchanged. */
  contract?: ContractKind | null
  /** Keep net as a cache for older clients. Legacy B2B steps need review. */
  invoice?: InvoiceBudget
  homeNetConfirmed?: boolean
  reason: IncomeStepReason
  note: string | null
}

/** A monthly entry in year_plans.adjustments (JSON). */
export interface YearAdjustment {
  /** Absent on one-off deltas. A base replaces the usual category spend, before rare bills. */
  kind?: 'base' | 'buffer'
  /** YYYY-MM. */
  month: string
  /** Null: not tied to a category. */
  category_id: string | null
  /** Positive: more spending than usual; negative: less. */
  amount: number
  note: string | null
}

/** A calendar year's plan (migration 0024); the numbers themselves are worked out in lib/yearPlan. */
export interface YearPlan {
  year: number
  /** Expected rise in prices over the year, in percent. */
  inflation: number
  /** Of a raise's extra pay, the percent planned to be saved. */
  raise_save_share: number
  people: YearPersonFacts[]
  income_steps: IncomeStep[]
  adjustments: YearAdjustment[]
  /** Payments from last year answered "a one-off, it won't come again" (migration 0025). */
  dismissed: string[]
  note: string | null
  updated_at: string
}
