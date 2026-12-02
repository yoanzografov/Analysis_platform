export type CurrencyCode = '$' | '€' | '£' | '₹' | '¥' | '';
export type RatePeriod = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
export type CompoundFrequency =
  | 'daily'
  | 'daily360'
  | 'semiweekly'
  | 'weekly'
  | 'biweekly'
  | 'halfmonthly'
  | 'monthly'
  | 'bimonthly'
  | 'quarterly'
  | 'halfyearly'
  | 'yearly'
  | 'custom';

export type RegularContributionMode = 'none' | 'deposit' | 'withdrawal' | 'both';
export type DepositFrequency = 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'halfyearly' | 'yearly';
export type DepositTiming = 'beginning' | 'end';
export type DepositIncreaseType = 'percent' | 'amount';
export type WithdrawalFrequency =
  | '1m'
  | '1q'
  | '1h'
  | '1y'
  | '2m'
  | '2q'
  | '2y'
  | '3m'
  | '3y';

export interface CompoundInput {
  currency: CurrencyCode;
  initialInvestment: number;
  interestRate: number;
  ratePeriod: RatePeriod;
  compoundFrequency: CompoundFrequency;
  customCompoundsPerYear: number;
  years: number;
  months: number;
  regType: RegularContributionMode;
  depositAmount: number;
  depositFrequency: DepositFrequency;
  depositTiming: DepositTiming;
  depositIncrease: number;
  depositIncreaseType: DepositIncreaseType;
  withdrawalAmount: number;
  withdrawalFrequency: WithdrawalFrequency;
  withdrawalIncreasePct: number;
}

export interface BreakdownRow {
  period: number; // 0 = initial, 1..N
  label: string;
  deposits: number;
  withdrawals: number;
  interest: number;
  totalDeposits: number; // includes initial investment
  additionalDeposits: number; // excludes initial investment
  totalWithdrawals: number;
  accruedInterest: number;
  balance: number;
  periodDelta: number; // balance change vs previous row
}

export interface CompoundResult {
  totalMonths: number;
  effectiveYears: number;
  effectiveMonthsRemainder: number;
  compoundsPerYear: number;
  annualNominalRatePct: number;
  effectiveAnnualRatePct: number;
  initialBalance: number;
  futureValue: number;
  totalInterest: number;
  additionalDeposits: number;
  totalDepositsIncludingInitial: number;
  totalWithdrawals: number;
  allTimeRoRPct: number | null;
  doubleTimeYears: number | null;
  doubleTimeMonths: number | null;
  hasDeposits: boolean;
  hasWithdrawals: boolean;
  monthlyRows: BreakdownRow[];
  yearlyRows: BreakdownRow[];
}

export const COMPOUND_FREQUENCY_MAP: Record<Exclude<CompoundFrequency, 'custom'>, number> = {
  daily: 365,
  daily360: 360,
  semiweekly: 104,
  weekly: 52,
  biweekly: 26,
  halfmonthly: 24,
  monthly: 12,
  bimonthly: 6,
  quarterly: 4,
  halfyearly: 2,
  yearly: 1,
};

export const RATE_PERIOD_MULTIPLIER: Record<RatePeriod, number> = {
  daily: 365,
  weekly: 52,
  monthly: 12,
  quarterly: 4,
  yearly: 1,
};

const round2 = (v: number): number => Math.round(v * 100) / 100;

export function calculateCompoundInterest(input: CompoundInput): CompoundResult {
  const initial = Math.max(0, Number.isFinite(input.initialInvestment) ? input.initialInvestment : 0);
  const rate = Number.isFinite(input.interestRate) ? input.interestRate : 0;
  const compoundsPerYear =
    input.compoundFrequency === 'custom'
      ? Math.max(1, Math.min(365, Math.round(input.customCompoundsPerYear || 1)))
      : COMPOUND_FREQUENCY_MAP[input.compoundFrequency];

  const rateMult =
    input.ratePeriod === 'daily' && input.compoundFrequency === 'daily360'
      ? 360
      : RATE_PERIOD_MULTIPLIER[input.ratePeriod];

  const annualNominalRatePct = rate * rateMult;
  const annualNominal = annualNominalRatePct / 100;

  const effectiveAnnualRate =
    annualNominal !== 0
      ? Math.pow(1 + annualNominal / compoundsPerYear, compoundsPerYear) - 1
      : 0;
  const effectiveAnnualRatePct = effectiveAnnualRate * 100;

  const effMonthlyRate =
    annualNominal !== 0
      ? Math.pow(1 + annualNominal / compoundsPerYear, compoundsPerYear / 12) - 1
      : 0;

  const rawYears = Math.max(0, Math.min(999, Number.isFinite(input.years) ? input.years : 0));
  const rawMonths = Math.max(0, Math.min(11988, Math.round(Number.isFinite(input.months) ? input.months : 0)));
  const totalMonths = Math.max(0, Math.min(12000, Math.round(rawYears * 12 + rawMonths)));
  const effectiveYears = Math.floor(totalMonths / 12);
  const effectiveMonthsRemainder = totalMonths % 12;

  const depositsEnabled = input.regType === 'deposit' || input.regType === 'both';
  const withdrawalsEnabled = input.regType === 'withdrawal' || input.regType === 'both';

  const baseDeposit = depositsEnabled ? Math.max(0, Number.isFinite(input.depositAmount) ? input.depositAmount : 0) : 0;
  const depInc = depositsEnabled ? Math.max(0, Number.isFinite(input.depositIncrease) ? input.depositIncrease : 0) : 0;

  const baseWithdrawal = withdrawalsEnabled ? Math.max(0, Number.isFinite(input.withdrawalAmount) ? input.withdrawalAmount : 0) : 0;
  const wdIncPct = withdrawalsEnabled ? Math.max(0, Number.isFinite(input.withdrawalIncreasePct) ? input.withdrawalIncreasePct : 0) : 0;

  const hasDeposits = depositsEnabled && baseDeposit > 0;
  const hasWithdrawals = withdrawalsEnabled && baseWithdrawal > 0;

  let balance = initial;
  let totalDeposits = initial;
  let totalWithdrawals = 0;
  let accruedInterest = 0;

  const monthlyRows: BreakdownRow[] = [
    {
      period: 0,
      label: '0',
      deposits: hasDeposits ? initial : 0,
      withdrawals: 0,
      interest: 0,
      totalDeposits: initial,
      additionalDeposits: 0,
      totalWithdrawals: 0,
      accruedInterest: 0,
      balance: initial,
      periodDelta: 0,
    },
  ];

  const yearlyRows: BreakdownRow[] = [
    {
      period: 0,
      label: '0',
      deposits: hasDeposits ? initial : 0,
      withdrawals: 0,
      interest: 0,
      totalDeposits: initial,
      additionalDeposits: 0,
      totalWithdrawals: 0,
      accruedInterest: 0,
      balance: initial,
      periodDelta: 0,
    },
  ];

  let yearDepositsAcc = 0;
  let yearWithdrawalsAcc = 0;
  let yearInterestAcc = 0;
  let prevYearBalance = initial;

  for (let m = 1; m <= totalMonths; m++) {
    const yearIdx = Math.floor((m - 1) / 12);
    const prevMonthBalance = balance;

    // Step 1: Compute current year's deposit & withdrawal amounts (exact per-year power rounded to cent, matching thecalculatorsite.com)
    let curDeposit = baseDeposit;
    if (hasDeposits && depInc > 0 && yearIdx > 0) {
      if (input.depositIncreaseType === 'percent') {
        curDeposit = round2(baseDeposit * Math.pow(1 + depInc / 100, yearIdx));
      } else {
        curDeposit = round2(baseDeposit + depInc * yearIdx);
      }
    }

    let curWithdrawal = baseWithdrawal;
    if (hasWithdrawals && wdIncPct > 0 && yearIdx > 0 && input.withdrawalFrequency.startsWith('1')) {
      curWithdrawal = round2(baseWithdrawal * Math.pow(1 + wdIncPct / 100, yearIdx));
    }

    // Step 2: Monthly deposit schedule
    let monthDep = 0;
    if (hasDeposits) {
      switch (input.depositFrequency) {
        case 'weekly':
          monthDep = curDeposit * (52 / 12);
          break;
        case 'biweekly':
          monthDep = curDeposit * (26 / 12);
          break;
        case 'monthly':
          monthDep = curDeposit;
          break;
        case 'quarterly':
          if (m % 3 === 0) monthDep = curDeposit;
          break;
        case 'halfyearly':
          if (m % 6 === 0) monthDep = curDeposit;
          break;
        case 'yearly':
          if (m % 12 === 0) monthDep = curDeposit;
          break;
      }
    }

    // Beginning-of-period deposit applied before interest calculation
    if (input.depositTiming === 'beginning' && monthDep > 0) {
      balance += monthDep;
      totalDeposits += monthDep;
    }

    // Step 3: Monthly interest calculation
    const monthInterest = balance > 0 || annualNominal < 0 ? balance * effMonthlyRate : 0;
    balance += monthInterest;
    accruedInterest += monthInterest;

    // End-of-period deposit applied after interest calculation
    if (input.depositTiming === 'end' && monthDep > 0) {
      balance += monthDep;
      totalDeposits += monthDep;
    }

    // Step 4: Monthly withdrawal schedule (applied after interest calculation)
    let monthWd = 0;
    if (hasWithdrawals && balance > 0) {
      const wf = input.withdrawalFrequency;
      if (wf === '1m') monthWd = curWithdrawal;
      else if (wf === '1q' && m % 3 === 0) monthWd = curWithdrawal;
      else if (wf === '1h' && m % 6 === 0) monthWd = curWithdrawal;
      else if (wf === '1y' && m % 12 === 0) monthWd = curWithdrawal;
      else if (wf === '2m') monthWd = balance * (curWithdrawal / 100);
      else if (wf === '2q' && m % 3 === 0) monthWd = balance * (curWithdrawal / 100);
      else if (wf === '2y' && m % 12 === 0) monthWd = balance * (curWithdrawal / 100);
      else if (wf === '3m') monthWd = Math.max(0, monthInterest) * (curWithdrawal / 100);
      else if (wf === '3y' && m % 12 === 0) monthWd = Math.max(0, yearInterestAcc + monthInterest) * (curWithdrawal / 100);

      if (monthWd > balance) monthWd = balance;
      if (monthWd > 0) {
        balance -= monthWd;
        totalWithdrawals += monthWd;
      }
    }

    yearDepositsAcc += monthDep;
    yearWithdrawalsAcc += monthWd;
    yearInterestAcc += monthInterest;

    monthlyRows.push({
      period: m,
      label: String(m),
      deposits: monthDep,
      withdrawals: monthWd,
      interest: monthInterest,
      totalDeposits,
      additionalDeposits: Math.max(0, totalDeposits - initial),
      totalWithdrawals,
      accruedInterest,
      balance,
      periodDelta: balance - prevMonthBalance,
    });

    const isEndOfYear = m % 12 === 0 || m === totalMonths;
    if (isEndOfYear) {
      const yrNum = Math.ceil(m / 12);
      const isPartialFinal = m === totalMonths && m % 12 !== 0;
      yearlyRows.push({
        period: yrNum,
        label: isPartialFinal ? `${yrNum} (${m % 12}м)` : String(yrNum),
        deposits: yearDepositsAcc,
        withdrawals: yearWithdrawalsAcc,
        interest: yearInterestAcc,
        totalDeposits,
        additionalDeposits: Math.max(0, totalDeposits - initial),
        totalWithdrawals,
        accruedInterest,
        balance,
        periodDelta: balance - prevYearBalance,
      });
      prevYearBalance = balance;
      yearDepositsAcc = 0;
      yearWithdrawalsAcc = 0;
      yearInterestAcc = 0;
    }
  }

  const additionalDeposits = Math.max(0, totalDeposits - initial);
  const showNoContribStats = input.regType === 'none' || (!hasDeposits && !hasWithdrawals);

  const allTimeRoRPct =
    showNoContribStats && initial > 0 ? (accruedInterest / initial) * 100 : null;

  let doubleTimeYears: number | null = null;
  let doubleTimeMonths: number | null = null;
  if (showNoContribStats && effectiveAnnualRate > 0) {
    const exactYears = Math.log(2) / Math.log(1 + effectiveAnnualRate);
    if (Number.isFinite(exactYears) && exactYears > 0 && exactYears < 10000) {
      const totalDoubleMonths = Math.round(exactYears * 12);
      doubleTimeYears = Math.floor(totalDoubleMonths / 12);
      doubleTimeMonths = totalDoubleMonths % 12;
    }
  }

  return {
    totalMonths,
    effectiveYears,
    effectiveMonthsRemainder,
    compoundsPerYear,
    annualNominalRatePct,
    effectiveAnnualRatePct,
    initialBalance: initial,
    futureValue: balance,
    totalInterest: accruedInterest,
    additionalDeposits,
    totalDepositsIncludingInitial: totalDeposits,
    totalWithdrawals,
    allTimeRoRPct,
    doubleTimeYears,
    doubleTimeMonths,
    hasDeposits,
    hasWithdrawals,
    monthlyRows,
    yearlyRows,
  };
}
