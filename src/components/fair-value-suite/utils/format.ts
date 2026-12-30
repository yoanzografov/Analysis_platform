import { Num, isNum } from '../engine/num';

export function fmtNum(val: Num | undefined, decimals = 2): string {
  if (!isNum(val)) return '—';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function fmtCompact(val: Num | undefined): string {
  if (!isNum(val)) return '—';
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${(val / 1_000).toFixed(2)}K`;
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function fmtPct(val: Num | undefined, decimals = 2): string {
  if (!isNum(val)) return '—';
  return `${(val * 100).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}%`;
}

/**
 * Smart financial number parser:
 * - Accepts standard decimals ("301.85", "-2.5")
 * - Accepts Bulgarian / European decimal commas ("12,5" -> 12.5, "3,36" -> 3.36, "0,125" -> 0.125)
 * - Accepts US / Yahoo Finance thousands commas ("4,283,000" -> 4283000, "115,819,841.8" -> 115819841.8)
 * - Accepts European thousands dots + decimal comma ("4.283.000,50" -> 4283000.5)
 * - Strips currency symbols, %, spaces, NBSP, apostrophes, and normalizes Unicode minus signs
 */
export function parseSmartNumber(raw: string): number | null {
  let s = raw
    .trim()
    .replace(/[\u2212\u2013\u2014]/g, '-')
    .replace(/[$€£%\s\u00a0']/g, '');

  if (
    s === '' ||
    s === '-' ||
    s === '+' ||
    s === '.' ||
    s === ',' ||
    s === '-.' ||
    s === '-,'
  ) {
    return null;
  }

  const hasComma = s.includes(',');
  const hasDot = s.includes('.');

  if (hasComma && hasDot) {
    // Whichever separator appears last is the decimal separator
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    // Thousands grouping like 4,283,000 or 383,573 (never starting with 0,)
    if (/^[+-]?[1-9]\d{0,2}(,\d{3})+$/.test(s)) {
      s = s.replace(/,/g, '');
    } else {
      // Treat comma as decimal separator (e.g. "12,5", "3,36", "0,125", "301,85")
      s = s.replace(/,/g, '.');
    }
  } else if (hasDot) {
    // European multi-dot thousands like 4.283.000
    if (/^[+-]?[1-9]\d{0,2}(\.\d{3}){2,}$/.test(s)) {
      s = s.replace(/\./g, '');
    }
  }

  const parsed = Number(s);
  return Number.isFinite(parsed) ? parsed : null;
}
