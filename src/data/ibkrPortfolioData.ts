import { PortfolioPosition, PortfolioTransaction, PortfolioDividendRecord } from '../types';

// Personal portfolio data must NEVER be bundled in client-side source code.
// Each authenticated user's portfolio is stored privately in Firestore under portfolio/user_{uid}.
export const IBKR_BASE_CURRENCY: 'EUR' | 'USD' = 'EUR';
export const IBKR_CASH_BALANCE_EUR = 0;
export const IBKR_CASH_BALANCE_USD = 0;
export const IBKR_POSITIONS: PortfolioPosition[] = [];
export const IBKR_TRANSACTIONS: PortfolioTransaction[] = [];
export const IBKR_DIVIDENDS: PortfolioDividendRecord[] = [];
