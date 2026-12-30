import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Stock } from '../types';
import { X, ExternalLink, Info, Lock, CheckSquare, Square, RefreshCw, CheckCircle2, PlusCircle, Check, ChevronRight, ChevronDown, TrendingUp, Clock, Wrench, Calculator, Search, Smartphone, Table, RotateCcw } from 'lucide-react';
import { getSectorForStock } from '../utils/sectorHelper';
import { fetchStockReturns, clearReturnsCache, StockReturnsResult, AVAILABLE_RETURN_MONTHS } from '../utils/stockReturnsFetcher';
import ProfitCalculatorModal from './ProfitCalculatorModal';
import RoiCalculatorModal from './RoiCalculatorModal';
import InvestmentCalculatorModal from './InvestmentCalculatorModal';
import { db, auth } from '../lib/firebase';
import { doc, setDoc, deleteField, updateDoc, onSnapshot } from 'firebase/firestore';
import { User as FirebaseUser, onAuthStateChanged } from 'firebase/auth';
import { fetchLiveTickerData, type LiveTickerData } from './fair-value-suite/engine/tickerLookup';

interface StockChecklistModalProps {
  isOpen: boolean;
  onClose: () => void;
  stock?: Stock | null;
  stocks?: Stock[];
  onSaveToTable?: (stockData: Partial<Stock>) => void;
  onLiveTickerLoaded?: (data: LiveTickerData) => void;
  liveTickerData?: LiveTickerData | null;
  clearSignal?: number;
  externalViewMode?: 'cards' | 'table';
  baseCurrency?: 'USD' | 'EUR';
  embedded?: boolean;
}

export interface SheetRowDefinition {
  rowNum: number;
  label: string;
  link?: string;
  defaultVal: string;
  cellType: 'yellow-input' | 'green-formula' | 'ref-error' | 'flag-green' | 'flag-yellow' | 'flag-red' | 'default';
  formulaStr?: string;
  note?: string;
  flagRules?: { green: string; yellow: string; red: string };
}

// Fallback stock database for major tickers to guarantee instant auto-fill
export const POPULAR_STOCKS_DB: Record<string, {
  companyName: string;
  industry: string;
  sector: string;
  price: number;
  low52: number;
  high52: number;
  marketCap: number; // in $
  pe: number;
  shares?: number;
  revenue?: number;
  netIncome?: number;
  fcf?: number;
}> = {
  AAPL: { companyName: 'Apple Inc.', industry: 'Consumer Electronics', sector: 'Technology', price: 224.23, low52: 164.08, high52: 237.23, marketCap: 3420000000000, pe: 34.5, shares: 15200000000, revenue: 385600000000, netIncome: 100300000000, fcf: 108800000000 },
  NVDA: { companyName: 'NVIDIA Corporation', industry: 'Semiconductors', sector: 'Technology', price: 128.50, low52: 45.90, high52: 140.76, marketCap: 3150000000000, pe: 58.2, shares: 24500000000, revenue: 96300000000, netIncome: 53000000000, fcf: 48000000000 },
  TSLA: { companyName: 'Tesla, Inc.', industry: 'Automotive', sector: 'Consumer Cyclical', price: 215.40, low52: 138.80, high52: 271.00, marketCap: 686000000000, pe: 62.4, shares: 3190000000, revenue: 96700000000, netIncome: 14900000000, fcf: 4400000000 },
  MSFT: { companyName: 'Microsoft Corporation', industry: 'Software - Infrastructure', sector: 'Technology', price: 412.30, low52: 309.45, high52: 468.35, marketCap: 3060000000000, pe: 35.8, shares: 7430000000, revenue: 245100000000, netIncome: 88100000000, fcf: 74100000000 },
  AMZN: { companyName: 'Amazon.com, Inc.', industry: 'Internet Retail', sector: 'Consumer Cyclical', price: 175.60, low52: 118.35, high52: 201.20, marketCap: 1830000000000, pe: 41.2, shares: 10400000000, revenue: 574800000000, netIncome: 30400000000, fcf: 36800000000 },
  GOOG: { companyName: 'Alphabet Inc.', industry: 'Internet Content & Information', sector: 'Communication Services', price: 318.60, low52: 162.07, high52: 408.61, marketCap: 3950000000000, pe: 28.1, shares: 12390000000, revenue: 350000000000, netIncome: 88000000000, fcf: 75000000000 },
  GOOGL: { companyName: 'Alphabet Inc.', industry: 'Internet Content & Information', sector: 'Communication Services', price: 321.70, low52: 162.07, high52: 408.61, marketCap: 3980000000000, pe: 28.1, shares: 12390000000, revenue: 350000000000, netIncome: 88000000000, fcf: 75000000000 },
  META: { companyName: 'Meta Platforms, Inc.', industry: 'Internet Content & Information', sector: 'Communication Services', price: 510.10, low52: 279.40, high52: 542.80, marketCap: 1290000000000, pe: 26.3, shares: 2530000000, revenue: 134900000000, netIncome: 39100000000, fcf: 43000000000 },
  NFLX: { companyName: 'Netflix, Inc.', industry: 'Entertainment', sector: 'Communication Services', price: 680.50, low52: 385.00, high52: 700.00, marketCap: 29200000000, pe: 42.1, shares: 429000000, revenue: 33700000000, netIncome: 5400000000, fcf: 6900000000 },
  AMD: { companyName: 'Advanced Micro Devices, Inc.', industry: 'Semiconductors', sector: 'Technology', price: 148.20, low52: 93.12, high52: 227.30, marketCap: 240000000000, pe: 110.5, shares: 1620000000, revenue: 22600000000, netIncome: 854000000, fcf: 1100000000 },
  PLTR: { companyName: 'Palantir Technologies Inc.', industry: 'Software - Application', sector: 'Technology', price: 31.80, low52: 14.48, high52: 33.20, marketCap: 71000000000, pe: 85.0, shares: 2230000000, revenue: 2230000000, netIncome: 210000000, fcf: 730000000 },
  DIS: { companyName: 'The Walt Disney Company', industry: 'Entertainment', sector: 'Communication Services', price: 95.40, low52: 78.73, high52: 123.74, marketCap: 173000000000, pe: 38.5, shares: 1810000000, revenue: 88900000000, netIncome: 3000000000, fcf: 4900000000 }
};

export const EXACT_SHEET_ROWS: SheetRowDefinition[] = [
  { rowNum: 1, label: "Company", defaultVal: "", cellType: "default", note: "Име на анализираната публична компания (Company Name).\nПоказва официалното наименование на дружеството." },
  { rowNum: 2, label: "Tickr", defaultVal: "", cellType: "yellow-input", formulaStr: "=Overview!B5", note: "Борсов тикер (символ) на акцията (напр. AAPL, MSFT, TSLA).\nУникалният борсов код за търговия." },
  { rowNum: 3, label: "Industry", defaultVal: "", cellType: "default", note: "Специфичната индустрия, в която оперира компанията (напр. Consumer Electronics, Software, Internet Content)." },
  { rowNum: 4, label: "Sector", defaultVal: "", cellType: "default", note: "Главният икономически сектор (напр. Technology, Healthcare, Financial Services, Consumer Discretionary)." },
  { rowNum: 5, label: "Undervalued / Overvalued", defaultVal: "", cellType: "green-formula", formulaStr: "=#REF!/B7-1", note: "Сравнение между изчислената вътрешна стойност (Fair Value) и текущата пазарна цена.\nПоказва дали акцията е подценена (зелено) или надценена (червено)." },
  { rowNum: 6, label: "--- FINANCIAL METRICS ---", defaultVal: "", cellType: "default" },
  { rowNum: 7, label: "Current Price", defaultVal: "", cellType: "yellow-input", note: "Текуща пазарна цена на акцията в реално време ($).\nСинхронизира се автоматично от борсовите котировки." },
  { rowNum: 8, label: "52 week low / 52 week high", defaultVal: "", cellType: "yellow-input", note: "52-седмично най-ниско и най-високо ценово равнище (52 Week Low / 52 Week High).\nПоказва ценовия диапазон на акцията за последната 1 година (52 седмици)." },
  { rowNum: 9, label: "Market Cap (в хил.)", defaultVal: "", cellType: "yellow-input", note: "Пазарна капитализация на компанията в хиляди ($ in thousands).\nОбщата пазарна стойност на всички акции в обращение." },
  { rowNum: 10, label: "P/E Ratio", defaultVal: "", cellType: "yellow-input", formulaStr: "PE Ratio = Stock Price / Earnings Per Share", flagRules: { green: "≤ 15 (Ниско)", yellow: "15 - 25 (Средно)", red: "> 25 (Високо)" }, note: `PE Ratio = Stock Price / Earnings Per Share
ДРУГА ФОРМУЛА: PE Ratio = Market Cap / Net Income

🎯 ОЦЕНКА НА НИВО (ПАДАЩО МЕНЮ):
• 🟢 Ниско (≤ 15): Изгодна, потенциално подценена компания (стойностно инвестиране).
• 🟡 Средно (15 - 25): Справедлива / умерена пазарна оценка за развити стабилни компании.
• 🔴 Високо (> 25): Скъпа / надценена компания или компания със заложен голям бъдещ растеж.

Съотношението цена към печалба (PE) е съотношението между цената на акциите на компанията и печалбата на акция (EPS). То измерва цената на акцията спрямо нейните печалби.

Насоки за добри съотношения на PE според темпа на растеж:
- Без растеж: 10 или по-малко
- Бавен растеж: 12
- Умерен растеж: 15
- Бърз растеж: 25+

💡 Можете да зададете нивото директно от бутона с падащо меню до полето, или да въведете точно число, като системата ще изчисли автоматично съответния флаг.` },
  { rowNum: 11, label: "Price to FCF", defaultVal: "", cellType: "default", flagRules: { green: "≤ 15", yellow: "15 - 25", red: "> 25" }, note: "Price to FCF = Stock Price / FCF per share\nЗа разлика от P/E ratio-то, това съотношение ни показва по-истински данни за реалния кеш, с който дружеството разполага, а не с обявените печалби, които са манипулируеми до известна степен според GAAP. \n\nПо-ниската стойност от P/E ratio е по-добрата стойност." },
  { 
    rowNum: 12, 
    label: "Dividend / Yield", 
    defaultVal: "", 
    cellType: "default", 
    formulaStr: "Dividend Yield = (Annual Dividends Per Share / Stock Price) * 100%", 
    flagRules: { green: "2.5% - 6.5%", yellow: "0.5% - 2.5%", red: "< 0.5% или > 10%" }, 
    note: `Dividend Yield = (Annual Dividends Per Share / Stock Price) * 100%

Формула за изчисляване:
Dividend Yield = (Годишен дивидент на акция / Цена на акцията) x 100%

Примери:
• Годишен дивидент $5.00 при цена на акцията $100.00:
  Dividend Yield = ($5.00 / $100.00) x 100% = 5.00%

• Ако цената падне с 50% до $50.00 при запазен дивидент от $5.00:
  Dividend Yield = ($5.00 / $50.00) x 100% = 10.00%

🎯 ПРАВИЛА ЗА ОЦЕНКА:
• 🟢 Зелен флаг: 2.5% - 6.5% (Здравословна и устойчива дивидентна доходност)
• 🟡 Жълт флаг: 0.5% - 2.5% или 6.5% - 10.0% (Нисък дивидент или повишен риск)
• 🔴 Червен флаг: < 0.5% или > 10.0% (Несъществен дивидент или неустойчиво висок капан)

💡 Автоматично изчисление:
Въведете годишния дивидент в полето 'Dividend' ($), а системата автоматично изчислява процента 'Yield' (%) на база цената на акцията (ред 7). Можете да въведете Yield (%) и директно.` 
  },
  { rowNum: 13, label: "Dividend Payout Ratio", defaultVal: "", cellType: "default", formulaStr: "Dividend Payout Ratio = (Dividends Paid / Net Income) x 100", flagRules: { green: "≤ 50%", yellow: "50% - 75%", red: "> 75%" }, note: "Dividend Payout Ratio = (Dividends Paid / Net Income) x 100" },
  { rowNum: 14, label: "CASH Dividend Payout Ratio", defaultVal: "", cellType: "default", formulaStr: "Cash Dividend Payout Ratio = Dividends paid / Free Cash Flow x 100", flagRules: { green: "≤ 50%", yellow: "50% - 70%", red: "> 70%" }, note: "Cash Dividend Payout Ratio = Dividends paid / Free Cash Flow x 100\n\nПоказва ни по-истинското Payout Ratio и ни касае пряко като дивидентни инвеститори." },
  { rowNum: 15, label: "Dividend Growth Rate 5 - 10 year avg", defaultVal: "", cellType: "yellow-input", flagRules: { green: "8%+", yellow: "4% - 8%", red: "< 4%" }, note: "Среден годишен темп на растеж на дивидента за 5-10 години.\nПоказва стабилността на увеличаване на изплащаните парични суми към акционерите." },
  { 
    rowNum: 16, 
    label: "Annualized ROI", 
    defaultVal: "", 
    cellType: "yellow-input", 
    formulaStr: "Annualized ROI (CAGR) = ((Крайна цена / Начална цена) ^ (1 / 3) - 1) * 100%", 
    flagRules: { green: "10%+", yellow: "6% - 10%", red: "< 6%" }, 
    note: "Годишна норма на възвръщаемост на инвестицията (Annualized Return on Investment / CAGR).\n\nИзчислява се автоматично от 3 Year Return на база историческата цена на акцията.\n\nЗелен флаг: над 10% годишно\nЖълт флаг: 6% - 10%\nЧервен флаг: под 6%" 
  },
  { 
    rowNum: 17, 
    label: "Annualized ROI 5 - 10 years avg", 
    defaultVal: "", 
    cellType: "yellow-input", 
    formulaStr: "Annualized ROI 5Y/10Y = ((Крайна цена / Начална цена) ^ (1 / N) - 1) * 100%", 
    flagRules: { green: "10%+", yellow: "6% - 10%", red: "< 6%" }, 
    note: "Средна годишна възвръщаемост на инвестицията (Annualized ROI / CAGR) за 5 и 10 години.\n\nИзчислява се автоматично от 5 Year Return (поле 5y) и 10 Year Return (поле 10y).\n\nЗелен флаг: над 10% годишно\nЖълт флаг: 6% - 10%\nЧервен флаг: под 6%" 
  },
  { rowNum: 18, label: "Shares Outstanding", defaultVal: "", cellType: "yellow-input", note: "Общ брой акции в обращение (Shares Outstanding).\nОпределя базовия брой дялове за капитализация и изчисляване на EPS." },
  { rowNum: 19, label: "Revenue", defaultVal: "", cellType: "yellow-input", note: "Общи годишни приходи на компанията (Total Revenue / Sales).\nПоказва брутния паричен поток от продажби преди разходи." },
  { rowNum: 20, label: "Revenue avg increase 3 - 5 yrs", defaultVal: "", cellType: "yellow-input", flagRules: { green: "10%+", yellow: "5% - 10%", red: "< 5%" }, note: "Среден годишен темп на растеж на приходите за последните 3 до 5 години." },
  { rowNum: 21, label: "Gross Profit Margin", defaultVal: "", cellType: "yellow-input", flagRules: { green: "40%+", yellow: "30% - 40%", red: "< 30%" }, note: "Gross Profit Margin = (Gross Profit / Total Revenue) x 100 (%)\n\nПоказва ни какъв процент от оборота представлява брутната печалба. \n\nКолкото повече, толкова по-добре." },
  { rowNum: 22, label: "Research & Development (R&D Ratio)", defaultVal: "", cellType: "yellow-input", flagRules: { green: "< 30%", yellow: "30% - 40%", red: "> 40%" }, note: "Yoan Zografov:\nR&D ratio = R&D Expenses / Revenue х 100 (под 30%)\n\nПоказва ни какъв процент от оборота е разходът за проучване и развитие." },
  { rowNum: 23, label: "Selling, General & Admin (SG&A Ratio)", defaultVal: "", cellType: "yellow-input", flagRules: { green: "< 30%", yellow: "30% - 40%", red: "> 40%" }, note: "SGA ratio = SG&A Expenses / Revenue х 100 (под 30%)\nПоказва ни какъв процент от оборота е този разход.\nРазходи за Заплати, Маркетинг, Реклама" },
  { rowNum: 24, label: "EPS - Earnings Per Share", defaultVal: "", cellType: "green-formula", formulaStr: "Печалба на дял: EPS = Net Income/ Shares outstanding", note: "EPS - Earnings per share. \nПечалба на дял: EPS = Net Income/ Shares outstanding\n\nПечалбата на акция или EPS е просто изчисление, което показва колко печалба може да генерира една компания на акция от своите акци.\n\nДва основни фактора влияят на EPS: печалбата и броят на акциите.\n\nПечалби: EPS на компанията ще се увеличи с нарастването на приходите. Това може да се случи поради фактори като ръст на продажбите или намаляване на разходите. Ако печалбите намалеят, EPS също ще намалее.\nАкции: EPS на компанията ще се увеличи, когато общият брой на акциите в обращение намалява, като например в случай на обратно изкупуване на акции. Той ще намалее, когато броят на акциите се увеличи, например ако компанията издаде нови акции.\n\nАко една компания заеме повече дълг, EPS (знаменателят) намалява от по-високите разходи за лихви . Степента на въздействие върху цената на акциите до голяма степен зависи от това как се използва дългът.\n\nНапример повишеният риск и разходите за лихви могат да доведат до намаляване на съотношението цена/печалба, докато добре структурираната реинвестиция за растеж може да доведе до увеличаване на съотношението P/E и да компенсира недостатъците от използването на дълг.\n\nАко има две идентични компании, инвеститорите са по-склонни да оценят компанията с висок ливъридж при по-ниско съотношение P/E, предвид по-високите рискове, свързани с ливъриджа.\n\nhttps://www.wallstreetprep.com/knowledge/pe-ratio-price-to-earnings/" },
  { rowNum: 25, label: "EPS Growth 5 - 10 yrs", defaultVal: "", cellType: "yellow-input", flagRules: { green: "10%+", yellow: "5% - 10%", red: "< 5%" }, note: "Среден годишен темп на растеж на печалбата на акция за 5-10 години." },
  { rowNum: 26, label: "Net Income", defaultVal: "", cellType: "yellow-input", note: "Net Income = Revenue - All Expenses\nНетни приходи = Приходи - Всички разходи\n\nНетният доход е счетоводната печалба на компанията след изваждане на всички разходи и разходи от приходите. Нарича се още печалби." },
  { rowNum: 27, label: "Net Profit Margin", defaultVal: "", cellType: "green-formula", formulaStr: "NET PROFIT MARGIN = NET INCOME / REVENUE x 100", flagRules: { green: "20%+", yellow: "10% - 20%", red: "< 10%" }, note: `NET PROFIT MARGIN = NET INCOME / REVENUE x 100
Показва ни какъв процент от оборота представлява чистата печалба. Колкото повече, толкова по-добре.
За предпочитане е над 20%` },
  { rowNum: 28, label: "Return on Equity (ROE)", defaultVal: "", cellType: "yellow-input", formulaStr: "ROE = (Net Income / Average Shareholders' Equity) * 100%", flagRules: { green: "15%+", yellow: "5% - 15%", red: "< 5%" }, note: "ROE = (Net Income / Average Shareholders' Equity) * 100%\nПоказва ни как компанията използва капитала инвестиран от акционерите, как го оползотворява. Търсим стойности над 15%.\n\nИнвеститорите могат да анализират възвръщаемостта на собствения капитал, за да оценят способността на компанията да реализира печалба. Като цяло по-високата възвръщаемост на собствения капитал означава, че компанията е по-ефективна при генерирането на печалби.\n\nКазано с прости думи, ROE ви казва колко ефективно една компания използва своите нетни активи, за да генерира печалби. Високата възвръщаемост на собствения капитал означава, че една компания е добра в генерирането на печалби, които след това могат да бъдат използвани за увеличаване на приходите в бъдеще.\n\nhttps://stockanalysis.com/term/roe-return-on-equity/" },
  { rowNum: 29, label: "Return on Assets (ROA)", defaultVal: "", cellType: "yellow-input", formulaStr: "ROA = (Net Income / Average Total Assets) * 100%", flagRules: { green: "5%+", yellow: "2% - 5%", red: "< 2%" }, note: "ROA = (Net Income / Average Total Assets) * 100%\n\nПоказва ни как компанията използва активите си за генериране на печалби, как ги оползотворява. Търсим стойности над 5%." },
  { rowNum: 30, label: "Return on Capital (ROIC)", defaultVal: "", cellType: "yellow-input", formulaStr: "ROIC = (EBIT / Average Invested Capital) * 100%", flagRules: { green: "15%+", yellow: "5% - 15%", red: "< 5%" }, note: "ROIC = (EBIT / Average Invested Capital) * 100%\nВъзвръщаемостта на инвестирания капитал (ROIC) измерва доколко една компания е ефективна при инвестирането на своя капитал с цел увеличаване на печалбите. Изчислява се като EBIT (печалба преди лихви и данъци) се раздели на средния инвестиран капитал през предходната година.\n\nТърсим стойности над 15%\n\nROIC СТтойност - Интерпретация\n< 5% Слабо управление на капитала\n5% – 10% Приемливо, но посредствено\n> 10% Много добро – компанията създава стойност\n> 15% Отлично – вероятно има силно конкурентно предимство (moat)" },
  { rowNum: 31, label: "Current Ratio", defaultVal: "", cellType: "yellow-input", formulaStr: "CURRENT RATIO = CURRENT ASSETS / CURRENT LIABILITIES (над 1 е ок)", flagRules: { green: "1.5 - 3.0", yellow: "1.0 - 1.5", red: "< 1.0" }, note: "CURRENT RATIO = CURRENT ASSETS / CURRENT LIABILITIES (над 1 е ок)\nПоказва ни дали компанията може да погаси текущите си задължения с текущите си активи.\n\n================\nТекущият коефициент се използва за измерване на краткосрочната ликвидност на компанията. Ниско число може да показва, че дадена компания ще има проблеми с плащането на предстоящите си задължения.\n\nДоброто текущо съотношение е между 1,2 към 2 , което означава, че бизнесът има 2 пъти повече текущи активи, отколкото пасиви, за да покрие дълговете си. Текущо съотношение под 1 означава, че компанията няма достатъчно ликвидни активи, за да покрие своите краткосрочни задължения\n\nКакво е „добро“ Current Ratio?\n1.5 – 3.0: Това обикновено се счита за здравословен (добър) диапазон. Показва, че фирмата може да покрива задълженията си и има известен буфер.\n\nПод 1.0: Потенциален риск от ликвидни затруднения – фирмата няма достатъчно краткосрочни активи, за да плати краткосрочните си задължения.\n\nНад 3.0: Може да е знак, че капиталът не се използва ефективно – прекалено много пари са задържани в активи вместо да се инвестират.\n\nКонтекстът има значение:\nСектор: Търговски компании често имат по-нисък Current Ratio, докато производствени или технологични компании могат да поддържат по-висок.\n\nСезонност: Някои фирми имат сезонно колебание на оборотни активи и пасиви.\n\nИскаш ли да проверим какъв е текущият коефициент на определена компания?" },
  { rowNum: 32, label: "Long-Term Debt", defaultVal: "", cellType: "yellow-input", note: "Дългосрочен дълг на компанията (Long-Term Debt).\nЗадължения с падеж над 1 година. Използва се за оценка на финансовата задлъжнялост и капиталовата структура." },
  { rowNum: 33, label: "Avg Debt Increase 10 yrs", defaultVal: "", cellType: "default", note: "Среден годишен темп на нарастване на дълга за 10 години.\nПоказва дали дружеството натрупва прекомерни дългове по-бързо от растежа на бизнеса си." },
  { rowNum: 34, label: "Long-term Debt to Equity Ratio", defaultVal: "", cellType: "default", formulaStr: "LT Debt to Equity = Long-Term Debt / Total Shareholders' Equity", flagRules: { green: "< 0.8", yellow: "0.8 - 1.5", red: "> 1.5" }, note: "Съотношение между дългосрочния дълг и собствения капитал.\nПоказва каква част от дългосрочния капитал е финансиран чрез заемни средства." },
  { rowNum: 35, label: "Debt / Equity", defaultVal: "", cellType: "yellow-input", formulaStr: "Debt to Equity Ratio = Total Debt / Total Equity", flagRules: { green: "< 1.0", yellow: "1.0 - 2.0", red: "> 2.0" }, note: "Debt to Equity Ratio = Total Debt / Total Equity\n\nDebt / Equity Ratio = Total Debt / Shareholders' Equity\n\nПОД 2 Е ОК\n\nDebt to Equity Ratio: Съотношението дълг към собствен капитал изчислява тежестта на общия дълг и финансови пасиви спрямо собствения капитал или с други думи показва как компанията финансира бизнес операциите си - повече чрез дълг или акционерен капитал. Препоръчителни са стойности под 2.\n\nНякои инвеститори също обичат да сравняват съотношението D/E на компанията с общото \nD/E на S&P 500, което беше приблизително 1,58 в края на 202" },
  { rowNum: 36, label: "Cash Flow from Operations", defaultVal: "", cellType: "yellow-input", note: "Оперативен паричен поток (Cash Flow from Operations / CFFO).\nРеалният паричен поток от основната търговска дейност на фирмата за отчетния период." },
  { rowNum: 37, label: "CFFO 5-10 Years increase", defaultVal: "", cellType: "yellow-input", flagRules: { green: "10%+", yellow: "5% - 10%", red: "< 5%" }, note: "Cash Flow from Operations (CFFO) 5 - 10 years avg increase\nИзмерва средния годишен темп на растеж на оперативния паричен поток (CFFO) за период от 5 и 10 години.\n\nЗелен флаг: 10%+\nЖълт флаг: 5% - 10%\nЧервен флаг: < 5%" },
  { rowNum: 38, label: "Free Cash Flow", defaultVal: "", cellType: "yellow-input", formulaStr: "Free Cash Flow = Cash Flow from Operations - CapEx", note: "Свободен паричен поток (Free Cash Flow / FCF).\nПарите, с които дружеството реално разполага след извършените капиталови разходи (CapEx) за запазване и развитие на активите." },
  { rowNum: 39, label: "FCF 5 - 10 years avg increase", defaultVal: "", cellType: "yellow-input", flagRules: { green: "10%+", yellow: "5% - 10%", red: "< 5%" }, note: "Среден годишен темп на растеж на свободния паричен поток (FCF) за период от 5 до 10 години." },
  { rowNum: 40, label: "Cash Flow Margin", defaultVal: "", cellType: "green-formula", formulaStr: "=B36/B19", flagRules: { green: "15%+", yellow: "10% - 15%", red: "< 10%" }, note: "Cash Flow Margin Ratio = Cash Flow From Operations / Revenue x 100 (%)\nПоказва ни колко от всеки долар продажба се задържа като пари в брой (КЕШ). Колкото повече, толкова по-добре." },
  { rowNum: 41, label: "Free Cash Flow Margin", defaultVal: "", cellType: "green-formula", formulaStr: "=(B38/B19)", flagRules: { green: "15%+", yellow: "10% - 15%", red: "< 10%" }, note: "Free Cash Flow Margin = Free Cash Flow / Revenue x 100 (%)\n\nМаржът на свободния паричен поток (марж на FCF) е финансов показател, който показва колко ефективно една компания преобразува приходите си в свободен паричен поток, който представлява паричните средства, генерирани от компанията след покриване на оперативните разходи и капиталовите разходи. Той по същество измерва каква част от продажбите на компанията са налични като парични средства за дейности като изплащане на дълг, инвестиции или дивиденти. \n\nПо-високият марж на свободния финансов поток (FCF) показва, че компанията е по-ефективна в превръщането на продажбите в пари в брой, което може да бъде положителен знак за финансово здраве и оперативна ефективност. Марж на FCF от 10-15% често се счита за.\n\nВисокият марж на свободния финансов поток предполага ефективно управление на разходите и ефикасно използване на капитала." },
  { rowNum: 42, label: "Free Cash Flow Yield", defaultVal: "", cellType: "green-formula", formulaStr: "=1*(B38/B9)", flagRules: { green: "5%+", yellow: "3% - 5%", red: "< 3%" }, note: "Free Cash Flow Yield = Free Cash Flow / Market Cap x 100 (%)\n\nFree Cash Flow Yield (FCF Yield) е финансов показател, който показва колко свободен паричен поток (FCF) генерира една компания спрямо пазарната ѝ стойност. Това е мярка за доходността на инвестицията, базирана на реалния паричен поток, който остава на разположение за инвеститорите, след като всички оперативни и капиталови разходи са покрити.\n\nКакво ни казва този показател:\nВисок FCF Yield (напр. 8–10%+) → компанията генерира много свободен паричен поток спрямо текущата си пазарна оценка → потенциално подценена или много ефективна.\n\nНисък FCF Yield (напр. под 3%) → или е надценена, или не генерира достатъчно свободен паричен поток → възможен сигнал за рискове или слабости." },
  { rowNum: 43, label: "Earnings Yield", defaultVal: "", cellType: "green-formula", formulaStr: "=B24/B7", flagRules: { green: "7%+", yellow: "4% - 7%", red: "< 4%" }, note: "Earnings Yield = EPS / Price x 100 (%)\nEarnings Yield (EY) е финансов показател, който показва каква печалба на акция (EPS) се получава спрямо цената на акцията. Тоест, измерва колко „печалба“ получаваш за всеки вложен лев в акция.\n\nВисока стойност на EY → компанията генерира много печалба спрямо цената си → потенциално подценена.\nНиска стойност на EY → или е надценена, или има ниска печалба спрямо цената си.\nТова е обратното на P/E (Price-to-Earnings) ratio:\n\nEarnings Yield Интерпретация\n> 10% Много високо – потенциално подценена акция (или с временни проблеми)\n7–10% Добро ниво – може да бъде разумна стойностна инвестиция\n4–7% Нормално ниво за зрели компании със стабилни приходи\n< 4% Ниско – потенциално надценена акция или висок растеж, но с риск\n\nВажно:\nEarnings Yield сам по себе си НЕ е достатъчен.\n\nТрябва да го сравняваш с:\nЛихвения процент на безрисков актив – напр. доходността по 10-годишни държавни облигации.\nАко Earnings Yield е значително над тях (напр. 10% vs. 3%), това е добър знак.\n\n- Ръст на печалбите (EPS Growth) – висока печалба с бавен растеж ≠ добра инвестиция.\n\n- Качество на печалбата – дали е устойчива или манипулирана чрез счетоводни трикове.\n\n- Сравнение със сектора – EY от 5% може да е отлично за tech, но ниско за енергийна компания." },
  { rowNum: 44, label: "Free Cash Flow  / Net Income", defaultVal: "", cellType: "green-formula", formulaStr: "=B38/B26", flagRules: { green: "100%+", yellow: "70% - 100%", red: "< 70%" }, note: "Съотношението Свободен паричен поток към нетен доход (Free Cash Flow to Net Income ratio, FCF/NI) \nПоказва колко от отчетената печалба на една компания реално се превръща в „твърди“ пари, които остават след всички разходи и могат да се използват за: инвестиции, изплащане на дълг или дивиденти.\n\nПрагове:\nНад 100% → отлично, реалният кеш надвишава печалбата.\n\nОколо 100% → здравословно.\n\nПод 100% → внимателно, особено ако е трайно под 70%.\n\nОтрицателно → нетен доход положителен, но FCF отрицателен → червен флаг." },
  { rowNum: 45, label: "Cash Flow Coverage Ratio", defaultVal: "", cellType: "yellow-input", formulaStr: "Cash Flow Coverage Ratio = Operating Cash flow / Long-Term Debt", flagRules: { green: "> 1.0", yellow: "0.5 - 1.0", red: "< 0.5" }, note: "Cash Flow Coverage Ratio = Operating Cash flow / Long-Term Debt\n\nВисока стойност на това ratio показва, че компанията може да обслужва дълга си. Колкото по-високо CFCR над 1, толкова по-добре." },
  { rowNum: 46, label: "Operating Cash Flow Ratio", defaultVal: "", cellType: "default", formulaStr: "Operating Cash Flow Ratio = Operating Cash Flow / Current Liabilities", flagRules: { green: "> 1.0", yellow: "0.5 - 1.0", red: "< 0.5" }, note: "Yoan Zografov:\n\nOperating Cash Flow Ratio = Operating Cash Flow / Current Liabilities\n\nТова е мярка за броя пъти, кога една компания може да изплати текущи задължения с паричните средства, генерирани за даден период." },
  { rowNum: 47, label: "Cash ROA", defaultVal: "", cellType: "yellow-input", formulaStr: "Cash ROA = (Cash Flow from Operations / Total Assets) * 100", flagRules: { green: "5%+", yellow: "2% - 5%", red: "< 2%" }, note: "Парична възвръщаемост на активите (Cash Return on Assets).\nПоказва колко оперативен паричен поток генерира фирмата за всеки $1 от своите активи." },
  { rowNum: 48, label: "EBITDA Margin", defaultVal: "", cellType: "yellow-input", formulaStr: "EBITDA Margin = (EBITDA / Revenue) * 100", flagRules: { green: "20%+", yellow: "10% - 20%", red: "< 10%" }, note: "EBITDA Margin = (EBITDA / Revenue) * 100 (%)\n\nМаржът на EBITDA показва оперативната доходност на компанията преди начисляването на лихви, данъци, амортизация и обезценка. \n\nЗелен флаг: над 20%\nЖълт флаг: 10% - 20%\nЧервен флаг: под 10%" },
  { rowNum: 49, label: "Interest Coverage Rate", defaultVal: "", cellType: "yellow-input", formulaStr: "Interest Coverage = EBIT / Interest Expense", flagRules: { green: "> 5.0", yellow: "2.0 - 5.0", red: "< 2.0" }, note: "Interest Coverage Rate = EBIT / Interest Expense\n\nПокритието на лихвените разходи измерва колко пъти оперативната печалба (EBIT) може да покрие разходите за лихви по дълговете. Колкото по-високо число, толкова по-сигурна е компанията.\n\nЗелен флаг: над 5.0\nЖълт флаг: 2.0 - 5.0\nЧервен флаг: под 2.0 (риск от дефолт)" },
  { rowNum: 50, label: "Goodwill in Assets", defaultVal: "", cellType: "yellow-input", formulaStr: "Goodwill Ratio = (Goodwill / Total Assets) * 100", flagRules: { green: "< 10%", yellow: "10% - 20%", red: "> 20%" }, note: "Goodwill in Assets = (Goodwill / Total Assets) * 100 (%)\n\nПоказва каква част от активите на компанията се състоят от 'Goodwill' (репутация от премиум цени при придобивания). Прекалено висок Goodwill носи риск от бъдещи обезценки (impairments).\n\nЗелен флаг: под 10%\nЖълт флаг: 10% - 20%\nЧервен флаг: над 20%" },
  { rowNum: 51, label: "Asset Turnover Ratio", defaultVal: "", cellType: "yellow-input", formulaStr: "Asset Turnover = Revenue / Total Assets", flagRules: { green: "> 3.0", yellow: "1.0 - 3.0", red: "< 1.0" }, note: "Asset Turnover Ratio = Revenue / Total Assets\n\nКоефициентът на оборот на активите показва колко приходи генерира компанията за всеки $1 от активите си. Показва ефективността на управлението на активите.\n\nЗелен флаг: над 3.0\nЖълт флаг: 1.0 - 3.0\nЧервен флаг: под 1.0" },
  { rowNum: 52, label: "Quick Ratio", defaultVal: "", cellType: "yellow-input", formulaStr: "Quick Ratio = (Current Assets - Inventory) / Current Liabilities", flagRules: { green: "≥ 1.0", yellow: "0.8 - 1.0", red: "< 0.8" }, note: "Quick Ratio (Бърза ликвидност) = (Текущи активи - Запаси) / Текущи пасиви\n\nЗа разлика от Current Ratio, Quick Ratio изключва материалните запаси (които трудно се превръщат бързо в пари) и измерва най-бързата ликвидност на компанията.\n\nЗелен флаг: над 1.0\nЖълт флаг: 0.8 - 1.0\nЧервен флаг: под 0.8" },
  { rowNum: 53, label: "Stock-based Compensation (% of Net Income)", defaultVal: "", cellType: "yellow-input", formulaStr: "SBC Ratio = (Stock-Based Compensation / Net Income) * 100", flagRules: { green: "< 5%", yellow: "5% - 10%", red: "> 10%" }, note: "Stock-based Compensation as % of Net Income = (SBC / Net Income) * 100 (%)\n\nПоказва какъв процент от отчетената печалба се раздава като възнаграждения под формата на нови акции. Прекалено високото SBC разводнява акционерите и маскира реалните разходи.\n\nЗелен флаг: под 5%\nЖълт флаг: 5% - 10%\nЧервен флаг: над 10%" },
  { rowNum: 54, label: "CapEx (% of Net Income)", defaultVal: "", cellType: "yellow-input", formulaStr: "CapEx Ratio = (Capital Expenditures / Net Income) * 100", flagRules: { green: "< 15%", yellow: "15% - 25%", red: "> 25%" }, note: "CapEx as % of Net Income = (Capital Expenditures / Net Income) * 100 (%)\n\nИзмерва каква част от нетната печалба трябва да се реинвестира обратно в дълготрайни активи (оборудване, заводи, недвижими имоти), за да се поддържа бизнеса.\n\nЗелен флаг: под 15% (лек капитал, висок FCF)\nЖълт флаг: 15% - 25%\nЧервен флаг: над 25% (капиталоемък бизнес)" },
];

export const CHECKLIST_SECTIONS = [
  { id: 1, title: '🏢 1. ИНФОРМАЦИЯ ЗА КОМПАНИЯТА (COMPANY OVERVIEW)', rows: [1, 2, 3, 4, 7, 8, 9] },
  { id: 2, title: '📊 2. ФИНАНСОВИ КОЕФИЦИЕНТИ & ОЦЕНКА (VALUATION METRICS)', rows: [10, 11, 12, 13, 14, 15, 16, 17, 18] },
  { id: 3, title: '📈 3. ПРИХОДИ, МАРЖОВЕ & ПЕЧАЛБА (INCOME STATEMENT & MARGINS)', rows: [19, 20, 21, 22, 23, 24, 25, 26, 27] },
  { id: 4, title: '⚖️ 4. БАЛАНСОВ ОТЧЕТ & ЗАДЪЛЖЕНИЯ (BALANCE SHEET & SOLVENCY)', rows: [28, 29, 30, 31, 32, 33, 34, 35] },
  { id: 5, title: '💵 5. ПАРИЧНИ ПОТОЦИ (CASH FLOW ANALYSIS)', rows: [36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47] },
  { id: 6, title: '🏆 6. ДОПЪЛНИТЕЛНИ ФИНАНСОВИ ФЛАГОВЕ & КОЕФИЦИЕНТИ (ADDITIONAL FINANCIAL FLAGS)', rows: [48, 49, 50, 51, 52, 53, 54] },
];

export const ALL_CHECKABLE_ROW_NUMS = CHECKLIST_SECTIONS.flatMap(s => s.rows);

export const CHECKLIST_STORAGE_PREFIX = 'stock_checklist_v1_';

export function getChecklistStorageKey(ticker: string): string {
  return `${CHECKLIST_STORAGE_PREFIX}${ticker.toUpperCase().trim()}`;
}

export interface SavedChecklistPayload {
  ticker: string;
  userInputs: Record<string, string>;
  checkedRows: Record<number, boolean>;
  updatedAt: number;
}

export function getAllLocalChecklists(): Record<string, SavedChecklistPayload> {
  const map: Record<string, SavedChecklistPayload> = {};
  if (typeof window === 'undefined' || !window.localStorage) return map;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(CHECKLIST_STORAGE_PREFIX)) {
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.ticker && parsed.userInputs) {
            map[parsed.ticker.toUpperCase().trim()] = parsed;
          }
        }
      }
    }
  } catch (e) {
    console.warn('Error reading local checklists:', e);
  }
  return map;
}

export function loadSavedChecklist(ticker: string): SavedChecklistPayload | null {
  const cleanSym = ticker.toUpperCase().trim();
  if (!cleanSym) return null;
  try {
    const raw = localStorage.getItem(getChecklistStorageKey(cleanSym));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.userInputs) {
        return parsed;
      }
    }
  } catch (e) {
    console.error('Error loading checklist from localStorage', e);
  }
  return null;
}

export function saveChecklistToStorage(
  ticker: string,
  userInputs: Record<string, string>,
  checkedRows: Record<number, boolean>
): boolean {
  const cleanSym = ticker.toUpperCase().trim();
  if (!cleanSym) return false;
  const payload: SavedChecklistPayload = {
    ticker: cleanSym,
    userInputs,
    checkedRows,
    updatedAt: Date.now()
  };

  try {
    localStorage.setItem(getChecklistStorageKey(cleanSym), JSON.stringify(payload));
  } catch (e) {
    console.error('Error saving checklist to localStorage', e);
  }

  // Real-time Firestore Cloud Sync across devices (Mobile, Desktop, Laptop)
  try {
    const user = auth.currentUser;
    if (user) {
      const userDocId = `user_${user.uid}`;
      const docRef = doc(db, 'user_checklists', userDocId);
      setDoc(docRef, { [cleanSym]: payload }, { merge: true }).catch(err => {
        console.warn('Firestore checklist cloud save error:', err);
      });
    }
  } catch (err) {
    console.warn('Error initiating cloud checklist save:', err);
  }

  return true;
}

export function removeChecklistFromStorage(ticker: string): boolean {
  const cleanSym = ticker.toUpperCase().trim();
  if (!cleanSym) return false;
  try {
    localStorage.removeItem(getChecklistStorageKey(cleanSym));
  } catch (e) {
    console.warn('Error removing checklist from localStorage', e);
  }

  try {
    const user = auth.currentUser;
    if (user) {
      const userDocId = `user_${user.uid}`;
      const docRef = doc(db, 'user_checklists', userDocId);
      updateDoc(docRef, { [cleanSym]: deleteField() }).catch(err => {
        console.warn('Firestore checklist delete error:', err);
      });
    }
  } catch (err) {
    console.warn('Error deleting cloud checklist:', err);
  }

  return true;
}

export function syncChecklistsWithCloud(
  user: FirebaseUser,
  onChecklistsUpdated?: (updatedTicker?: string) => void
): () => void {
  const userDocId = `user_${user.uid}`;
  const docRef = doc(db, 'user_checklists', userDocId);

  // Read local checklists to check for items that need cloud migration
  const localMap = getAllLocalChecklists();

  const unsub = onSnapshot(docRef, (docSnap) => {
    const isFromCache = docSnap.metadata.fromCache;
    if (docSnap.exists()) {
      const cloudData = (docSnap.data() || {}) as Record<string, SavedChecklistPayload>;
      const toUploadToCloud: Record<string, SavedChecklistPayload> = {};
      let hasLocalChanges = false;

      // 1. Sync from Cloud -> Local
      Object.entries(cloudData).forEach(([sym, cloudPayload]) => {
        if (!cloudPayload || !cloudPayload.ticker) return;
        const clean = sym.toUpperCase().trim();
        const localItem = localMap[clean];
        if (!localItem || (cloudPayload.updatedAt || 0) >= (localItem.updatedAt || 0)) {
          try {
            localStorage.setItem(getChecklistStorageKey(clean), JSON.stringify(cloudPayload));
            localMap[clean] = cloudPayload;
            hasLocalChanges = true;
          } catch (err) {}
        }
      });

      // 2. Migrate any local checklists that don't exist in cloud or are newer
      Object.entries(localMap).forEach(([sym, localPayload]) => {
        const clean = sym.toUpperCase().trim();
        const cloudItem = cloudData[clean];
        if (!cloudItem || (localPayload.updatedAt || 0) > (cloudItem.updatedAt || 0)) {
          toUploadToCloud[clean] = localPayload;
        }
      });

      if (Object.keys(toUploadToCloud).length > 0) {
        setDoc(docRef, toUploadToCloud, { merge: true }).catch(err => {
          console.warn('Error uploading local checklists migration to cloud:', err);
        });
      }

      if (hasLocalChanges) {
        onChecklistsUpdated?.();
      }
    } else {
      // Never overwrite cloud checklists from an offline cache miss
      if (isFromCache) return;
      // Cloud document doesn't exist yet: upload all existing local checklists to initialize cloud
      if (Object.keys(localMap).length > 0) {
        setDoc(docRef, localMap, { merge: true }).catch(err => {
          console.warn('Error seeding cloud checklists:', err);
        });
      }
    }
  }, (err) => {
    console.warn('Firebase User Checklists listener error:', err);
  });

  return unsub;
}

export function parseNum(val: string | undefined): number {
  if (!val) return 0;
  const upper = val.trim().toUpperCase();
  let multiplier = 1;
  if (upper.endsWith('T')) multiplier = 1e12;
  else if (upper.endsWith('B')) multiplier = 1e9;
  else if (upper.endsWith('M')) multiplier = 1e6;
  else if (upper.endsWith('K')) multiplier = 1e3;
  
  const clean = val.replace(/[^0-9.-]/g, '');
  const base = parseFloat(clean) || 0;
  return base * multiplier;
}

export function formatLargeNum(num: number | null | undefined): string {
  if (num === null || num === undefined || isNaN(num) || num === 0) return '';
  if (num >= 1e12) return `$${(num / 1e12).toFixed(2)}T`;
  if (num >= 1e9) return `$${(num / 1e9).toFixed(2)}B`;
  if (num >= 1e6) return `$${(num / 1e6).toFixed(2)}M`;
  return num.toLocaleString('en-US');
}

export default function StockChecklistModal({ isOpen, onClose, stock, stocks = [], onSaveToTable, onLiveTickerLoaded, liveTickerData = null, clearSignal = 0, externalViewMode, baseCurrency = 'USD', embedded = false }: StockChecklistModalProps) {
  const [selectedTicker, setSelectedTicker] = useState<string>(stock?.ticker || '');
  const lastLoadedBySelfRef = useRef<string>('');
  const [activeInfoModalRow, setActiveInfoModalRow] = useState<SheetRowDefinition | null>(null);
  const [savedSuccessMsg, setSavedSuccessMsg] = useState<string | null>(null);
  const [selectedRow, setSelectedRow] = useState<number | null>(null);
  const [isFetchingQuote, setIsFetchingQuote] = useState(false);
  const [isAutoSaved, setIsAutoSaved] = useState(false);
  
  // Interactive Checklist State: Track checked rows (load from storage if stock exists)
  const [checkedRows, setCheckedRows] = useState<Record<number, boolean>>(() => {
    if (stock?.ticker) {
      const saved = loadSavedChecklist(stock.ticker);
      if (saved && saved.checkedRows) {
        return saved.checkedRows;
      }
    }
    return {};
  });

  // Historical Returns State (3Y, 5Y, 10Y and custom monthly periods)
  const [returnsData, setReturnsData] = useState<StockReturnsResult | null>(null);
  const [isLoadingReturns, setIsLoadingReturns] = useState(false);
  const [customPeriodMonths, setCustomPeriodMonths] = useState<number>(12);
  const [showReturnsBar, setShowReturnsBar] = useState(true);

  // View mode: 'cards' on mobile screens by default, 'table' on desktop
  const [viewMode, setViewMode] = useState<'cards' | 'table'>(() => {
    if (externalViewMode) return externalViewMode;
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return 'cards';
    }
    return 'table';
  });

  useEffect(() => {
    if (externalViewMode) {
      setViewMode(externalViewMode);
    }
  }, [externalViewMode]);

  const toolsMenuRef = useRef<HTMLDivElement>(null);
  const searchDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(e.target as Node)) {
        setIsToolsMenuOpen(false);
      }
      if (searchDropdownRef.current && !searchDropdownRef.current.contains(e.target as Node)) {
        setIsSearchDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, []);

  // Tools Menu & Calculators Modals State
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const [showProfitCalculatorModal, setShowProfitCalculatorModal] = useState(false);
  const [showRoiCalculatorModal, setShowRoiCalculatorModal] = useState(false);
  const [roiCalcInitial, setRoiCalcInitial] = useState<{ invested?: number; returned?: number; years?: number }>({});
  const [showInvestmentCalculatorModal, setShowInvestmentCalculatorModal] = useState(false);

  // Ticker Search Bar State
  const [tickerSearchQuery, setTickerSearchQuery] = useState<string>(stock?.ticker || '');
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState(false);

  // List of all saved checklists across local and cloud
  const [savedChecklists, setSavedChecklists] = useState<SavedChecklistPayload[]>(() => {
    return Object.values(getAllLocalChecklists()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  });

  const refreshSavedChecklists = () => {
    setSavedChecklists(Object.values(getAllLocalChecklists()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));
  };

  // Real-time Firestore Cloud Sync Listener
  useEffect(() => {
    refreshSavedChecklists();
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (user) {
        const unsubCloud = syncChecklistsWithCloud(user, (updatedTicker) => {
          refreshSavedChecklists();
          const curTicker = (selectedTickerRef.current || userInputsRef.current['2'] || (stock?.ticker ? stock.ticker.toUpperCase().trim() : '')).trim();
          if (curTicker && (!updatedTicker || updatedTicker === curTicker)) {
            const fresh = loadSavedChecklist(curTicker);
            if (fresh && fresh.userInputs) {
              setUserInputs(prev => ({ ...prev, ...fresh.userInputs }));
              setCheckedRows(fresh.checkedRows || {});
            }
          }
        });
        return () => unsubCloud();
      }
    });
    return () => unsubAuth();
  }, [stock]);

  // Combined list of stocks for ticker search - saved audits shown first!
  const allAvailableStocks = useMemo(() => {
    const list: Array<{ ticker: string; companyName: string; price?: number; hasSavedChecklist?: boolean }> = [];
    const seen = new Set<string>();

    // 1. Priority 1: any stock with a saved checklist
    savedChecklists.forEach(saved => {
      const sym = saved.ticker.toUpperCase().trim();
      if (!seen.has(sym)) {
        seen.add(sym);
        const found = stocks.find(s => s.ticker.toUpperCase() === sym) || POPULAR_STOCKS_DB[sym];
        list.push({
          ticker: sym,
          companyName: saved.userInputs['1'] || found?.companyName || sym,
          price: parseNum(saved.userInputs['7']) || (found && 'currentPrice' in found ? found.currentPrice : (found as any)?.price),
          hasSavedChecklist: true
        });
      }
    });

    // 2. Stocks in Interactive Table
    stocks.forEach(s => {
      const sym = s.ticker.toUpperCase().trim();
      if (!seen.has(sym)) {
        seen.add(sym);
        list.push({
          ticker: sym,
          companyName: s.companyName || sym,
          price: s.currentPrice,
          hasSavedChecklist: false
        });
      }
    });

    // 3. Fallback popular stocks
    Object.entries(POPULAR_STOCKS_DB).forEach(([tk, data]) => {
      const sym = tk.toUpperCase().trim();
      if (!seen.has(sym)) {
        seen.add(sym);
        list.push({
          ticker: sym,
          companyName: data.companyName,
          price: data.price,
          hasSavedChecklist: false
        });
      }
    });

    return list;
  }, [stocks, savedChecklists]);

  // Filter stocks by ticker symbol primarily
  const filteredStocks = useMemo(() => {
    const query = tickerSearchQuery.trim().toUpperCase();
    if (!query) {
      return allAvailableStocks.slice(0, 15);
    }
    const exactTicker = allAvailableStocks.filter(s => s.ticker === query);
    const startsTicker = allAvailableStocks.filter(s => s.ticker.startsWith(query) && s.ticker !== query);
    const containsTicker = allAvailableStocks.filter(s => s.ticker.includes(query) && !s.ticker.startsWith(query));
    const nameMatches = allAvailableStocks.filter(s => 
      s.companyName.toUpperCase().includes(query) && !s.ticker.includes(query)
    );

    return [...exactTicker, ...startsTicker, ...containsTicker, ...nameMatches].slice(0, 20);
  }, [allAvailableStocks, tickerSearchQuery]);

  const loadReturnsForTicker = async (tickerToFetch: string, priceHint?: number) => {
    if (!tickerToFetch) {
      setReturnsData(null);
      return;
    }
    setIsLoadingReturns(true);
    try {
      const curPrice = priceHint && priceHint > 0 
        ? priceHint 
        : (parseNum(userInputsRef.current['7']) || (tickerToFetch.startsWith('GOOG') ? 318.6 : 0));
      const data = await fetchStockReturns(tickerToFetch, curPrice > 0 ? curPrice : undefined);
      setReturnsData(data);
      if (data) {
        setUserInputs(prev => {
          const next = { ...prev };
          // Row 16: Annualized ROI (от 3-годишната възвръщаемост)
          if (data.ret3y?.cagr != null) {
            next['16'] = `${data.ret3y.cagr >= 0 ? '+' : ''}${data.ret3y.cagr.toFixed(1)}%`;
          }
          // Row 17: Annualized ROI 5 - 10 years avg (5Y & 10Y темп)
          if (data.ret5y?.cagr != null) {
            next['17'] = `${data.ret5y.cagr >= 0 ? '+' : ''}${data.ret5y.cagr.toFixed(1)}%`;
          }
          if (data.ret10y?.cagr != null) {
            next['17_10'] = `${data.ret10y.cagr >= 0 ? '+' : ''}${data.ret10y.cagr.toFixed(1)}%`;
          }
          return next;
        });

        // Автоматично отмятане на редовете за възвръщаемост (ROI) като проверени
        setCheckedRows(prev => {
          const next = { ...prev };
          if (data.ret3y?.cagr != null) next[16] = true;
          if (data.ret5y?.cagr != null || data.ret10y?.cagr != null) next[17] = true;
          return next;
        });
      }
    } catch (e) {
      console.warn('Could not load returns for', tickerToFetch, e);
    } finally {
      setIsLoadingReturns(false);
    }
  };

  const selectedCustomReturn = useMemo(() => {
    if (!returnsData?.allPeriods) return null;
    return returnsData.allPeriods[customPeriodMonths] || null;
  }, [returnsData, customPeriodMonths]);

  const [userInputs, setUserInputs] = useState<Record<string, string>>(() => {
    if (stock?.ticker) {
      const saved = loadSavedChecklist(stock.ticker);
      if (saved && saved.userInputs) {
        return saved.userInputs;
      }
    }
    const init: Record<string, string> = {};
    EXACT_SHEET_ROWS.forEach(r => { init[String(r.rowNum)] = ''; });
    init['8_high'] = '';
    init['10_level'] = '';
    init['12_div'] = '';
    init['15_10'] = '';
    init['17_10'] = '';
    init['20_5'] = '';
    init['25_10'] = '';
    init['37_10'] = '';
    init['39_10'] = '';
    return init;
  });

  // Synchronous refs to guarantee latest state upon modal exit / unmount
  const userInputsRef = useRef(userInputs);
  userInputsRef.current = userInputs;

  const checkedRowsRef = useRef(checkedRows);
  checkedRowsRef.current = checkedRows;

  const selectedTickerRef = useRef(selectedTicker);
  selectedTickerRef.current = selectedTicker;

  // Debounced Auto-Save effect: save whenever userInputs or checkedRows change
  useEffect(() => {
    const curTicker = (selectedTicker || userInputs['2'] || (stock?.ticker ? stock.ticker.toUpperCase().trim() : '')).trim();
    if (!curTicker) return;
    const timer = setTimeout(() => {
      saveChecklistToStorage(curTicker, userInputs, checkedRows);
      setIsAutoSaved(true);
    }, 350);
    return () => clearTimeout(timer);
  }, [userInputs, checkedRows, selectedTicker, stock]);

  // Save immediately on window unload
  useEffect(() => {
    const handleBeforeUnload = () => {
      const curTicker = (selectedTickerRef.current || userInputsRef.current['2'] || (stock?.ticker ? stock.ticker.toUpperCase().trim() : '')).trim();
      if (curTicker) {
        saveChecklistToStorage(curTicker, userInputsRef.current, checkedRowsRef.current);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      const curTicker = (selectedTickerRef.current || userInputsRef.current['2'] || (stock?.ticker ? stock.ticker.toUpperCase().trim() : '')).trim();
      if (curTicker) {
        saveChecklistToStorage(curTicker, userInputsRef.current, checkedRowsRef.current);
      }
    };
  }, [stock]);

  const getMetricFlagType = (rowNum: number, valStr: string): 'green' | 'yellow' | 'red' | null => {
    // Current Price (ред 7) и базовите параметри (редове 1-9) са строго изключени от сигналите
    if (rowNum === 7 || rowNum < 10) return null;

    if (rowNum === 10) {
      const lvl = userInputs['10_level'] || (valStr && valStr.toLowerCase().includes('ниско') ? 'low' : valStr && valStr.toLowerCase().includes('средно') ? 'mid' : valStr && valStr.toLowerCase().includes('високо') ? 'high' : null);
      if (lvl === 'low') return 'green';
      if (lvl === 'mid') return 'yellow';
      if (lvl === 'high') return 'red';
      if (!valStr || valStr.trim() === '' || valStr.trim() === '—' || valStr.trim() === '-' || valStr.trim() === 'N/A') return null;
      const numVal = parseNum(valStr);
      if (numVal <= 0) return 'red';
      if (numVal <= 15) return 'green';
      if (numVal <= 25) return 'yellow';
      return 'red';
    }

    if (rowNum === 12) {
      let yld = parseNum(userInputs['12']);
      if (yld === 0 && valStr) {
        const match = valStr.match(/([0-9.]+)\s*%/);
        if (match) yld = parseFloat(match[1]);
        else yld = parseNum(valStr);
      }
      if (yld <= 0) return null;
      if (yld >= 2.5 && yld <= 6.5) return 'green';
      if ((yld >= 0.5 && yld < 2.5) || (yld > 6.5 && yld <= 10)) return 'yellow';
      return 'red';
    }

    if (!valStr || valStr.trim() === '' || valStr.trim() === '—' || valStr.trim() === '-' || valStr.trim() === 'N/A') return null;
    const numVal = parseNum(valStr);
    if (isNaN(numVal)) return null;

    switch (rowNum) {

      case 11: // Price to FCF (≤ 15: green, 15 - 25: yellow, > 25 or ≤ 0: red)
        if (numVal <= 0) return 'red';
        if (numVal <= 15) return 'green';
        if (numVal <= 25) return 'yellow';
        return 'red';

      case 13: // Dividend Payout Ratio (≤ 50%: green, 50% - 75%: yellow, > 75%: red)
        if (numVal <= 0) return 'yellow';
        if (numVal <= 50) return 'green';
        if (numVal <= 75) return 'yellow';
        return 'red';

      case 14: // CASH Dividend Payout Ratio (≤ 50%: green, 50% - 70%: yellow, > 70%: red)
        if (numVal <= 0) return 'yellow';
        if (numVal <= 50) return 'green';
        if (numVal <= 70) return 'yellow';
        return 'red';

      case 15: // Dividend Growth Rate 5 - 10 year avg (8%+: green, 4% - 8%: yellow, < 4%: red)
        if (numVal >= 8) return 'green';
        if (numVal >= 4) return 'yellow';
        return 'red';

      case 16: // Annualized ROI (10%+: green, 6% - 10%: yellow, < 6%: red)
      case 17: // Annualized ROI 5 - 10 years avg (10%+: green, 6% - 10%: yellow, < 6%: red)
        if (numVal >= 10) return 'green';
        if (numVal >= 6) return 'yellow';
        return 'red';

      case 20: // Revenue avg increase 3 - 5 yrs (10%+: green, 5% - 10%: yellow, < 5%: red)
        if (numVal >= 10) return 'green';
        if (numVal >= 5) return 'yellow';
        return 'red';

      case 21: // Gross Profit Margin (40%+: green, 30% - 40%: yellow, < 30%: red)
        if (numVal >= 40) return 'green';
        if (numVal >= 30) return 'yellow';
        return 'red';

      case 22: // Research & Development (R&D Ratio) (< 30%: green, 30% - 40%: yellow, > 40%: red)
      case 23: // Selling, General & Admin (SG&A Ratio) (< 30%: green, 30% - 40%: yellow, > 40%: red)
        if (numVal <= 30) return 'green';
        if (numVal <= 40) return 'yellow';
        return 'red';

      case 25: // EPS Growth 5 - 10 yrs (10%+: green, 5% - 10%: yellow, < 5%: red)
        if (numVal >= 10) return 'green';
        if (numVal >= 5) return 'yellow';
        return 'red';

      case 27: // Net Profit Margin (20%+: green, 10% - 20%: yellow, < 10%: red)
        if (numVal >= 20) return 'green';
        if (numVal >= 10) return 'yellow';
        return 'red';

      case 28: // Return on Equity (ROE) (15%+: green, 5% - 15%: yellow, < 5%: red)
      case 30: // Return on Capital (ROIC) (15%+: green, 5% - 15%: yellow, < 5%: red)
        if (numVal >= 15) return 'green';
        if (numVal >= 5) return 'yellow';
        return 'red';

      case 29: // Return on Assets (ROA) (5%+: green, 2% - 5%: yellow, < 2%: red)
        if (numVal >= 5) return 'green';
        if (numVal >= 2) return 'yellow';
        return 'red';

      case 31: // Current Ratio (1.5 - 3.0: green, 1.0 - 1.5 or > 3.0: yellow, < 1.0: red)
        if (numVal >= 1.5 && numVal <= 3.0) return 'green';
        if ((numVal >= 1.0 && numVal < 1.5) || (numVal > 3.0 && numVal <= 4.0)) return 'yellow';
        return 'red';

      case 35: // Debt / Equity (< 1.0: green, 1.0 - 2.0: yellow, > 2.0: red)
        if (numVal <= 1.0) return 'green';
        if (numVal <= 2.0) return 'yellow';
        return 'red';

      case 37: // CFFO 5 - 10 years avg increase (10%+: green, 5% - 10%: yellow, < 5%: red)
      case 39: // FCF 5 - 10 years avg increase (10%+: green, 5% - 10%: yellow, < 5%: red)
        if (numVal >= 10) return 'green';
        if (numVal >= 5) return 'yellow';
        return 'red';

      case 40: // Cash Flow Margin (15%+: green, 10% - 15%: yellow, < 10%: red)
      case 41: // Free Cash Flow Margin (15%+: green, 10% - 15%: yellow, < 10%: red)
        if (numVal >= 15) return 'green';
        if (numVal >= 10) return 'yellow';
        return 'red';

      case 42: // Free Cash Flow Yield (5%+: green, 3% - 5%: yellow, < 3%: red)
        if (numVal >= 5) return 'green';
        if (numVal >= 3) return 'yellow';
        return 'red';

      case 43: // Earnings Yield (7%+: green, 4% - 7%: yellow, < 4%: red)
        if (numVal >= 7) return 'green';
        if (numVal >= 4) return 'yellow';
        return 'red';

      case 44: // Free Cash Flow / Net Income (100%+: green, 70% - 100%: yellow, < 70%: red)
        if (numVal >= 100) return 'green';
        if (numVal >= 70) return 'yellow';
        return 'red';

      case 45: // Cash Flow Coverage Ratio (> 1.0: green, 0.5 - 1.0: yellow, < 0.5: red)
      case 46: // Operating Cash Flow Ratio (> 1.0: green, 0.5 - 1.0: yellow, < 0.5: red)
        if (numVal >= 1.0) return 'green';
        if (numVal >= 0.5) return 'yellow';
        return 'red';

      case 47: // Cash ROA (5%+: green, 2% - 5%: yellow, < 2%: red)
        if (numVal >= 5) return 'green';
        if (numVal >= 2) return 'yellow';
        return 'red';

      case 48: // EBITDA Margin (20%+: green, 10% - 20%: yellow, < 10%: red)
        if (numVal >= 20) return 'green';
        if (numVal >= 10) return 'yellow';
        return 'red';

      case 49: // Interest Coverage Rate (> 5.0: green, 2.0 - 5.0: yellow, < 2.0: red)
        if (numVal >= 5) return 'green';
        if (numVal >= 2) return 'yellow';
        return 'red';

      case 50: // Goodwill in Assets (< 10%: green, 10% - 20%: yellow, > 20%: red)
        if (numVal <= 10) return 'green';
        if (numVal <= 20) return 'yellow';
        return 'red';

      case 51: // Asset Turnover Ratio (> 3.0: green, 1.0 - 3.0: yellow, < 1.0: red)
        if (numVal >= 3.0) return 'green';
        if (numVal >= 1.0) return 'yellow';
        return 'red';

      case 52: // Quick Ratio (≥ 1.0: green, 0.8 - 1.0: yellow, < 0.8: red)
        if (numVal >= 1.0) return 'green';
        if (numVal >= 0.8) return 'yellow';
        return 'red';

      case 53: // Stock-based Compensation (% of Net Income) (< 5%: green, 5% - 10%: yellow, > 10%: red)
        if (numVal <= 5) return 'green';
        if (numVal <= 10) return 'yellow';
        return 'red';

      case 54: // CapEx (% of Net Income) (< 15%: green, 15% - 25%: yellow, > 25%: red)
        if (numVal <= 15) return 'green';
        if (numVal <= 25) return 'yellow';
        return 'red';

      default:
        return null;
    }
  };

  const updateStockRowDetails = (sym: string) => {
    const cleanSym = sym.toUpperCase().trim();
    if (!cleanSym) return;

    // Search directly in main INTERACTIVE TABLE stocks array first, fallback to passed stock prop or popular DB (handling GOOG <-> GOOGL aliases)
    const altSym = cleanSym === 'GOOG' ? 'GOOGL' : (cleanSym === 'GOOGL' ? 'GOOG' : null);
    const found = stocks.find(s => s.ticker.toUpperCase() === cleanSym) 
      || (altSym ? stocks.find(s => s.ticker.toUpperCase() === altSym) : undefined)
      || (stock?.ticker?.toUpperCase() === cleanSym ? stock : undefined);
    const dbStock = POPULAR_STOCKS_DB[cleanSym] || (altSym ? POPULAR_STOCKS_DB[altSym] : undefined);

    const compName = found?.companyName || dbStock?.companyName || `${cleanSym} Corp.`;
    const sectorName = getSectorForStock(cleanSym, found?.sector || dbStock?.sector, compName);
    const indName = found?.industry || dbStock?.industry || `${sectorName} Products & Services`;
    
    // 1. Current Price (Direct from INTERACTIVE TABLE, stock prop, or DB)
    const currentPrice = found?.currentPrice || (stock?.ticker?.toUpperCase() === cleanSym ? stock?.currentPrice : 0) || dbStock?.price || 0;
    
    // 2. 52-week Low / High (Direct from INTERACTIVE TABLE, stock prop, or DB)
    const low52Val = found?.low52 || (stock?.ticker?.toUpperCase() === cleanSym ? stock?.low52 : 0) || dbStock?.low52 || (currentPrice ? currentPrice * 0.75 : 0);
    const high52Val = found?.high52 || (stock?.ticker?.toUpperCase() === cleanSym ? stock?.high52 : 0) || dbStock?.high52 || (currentPrice ? currentPrice * 1.35 : 0);

    // 3. Market Cap (in thousands)
    const mcapRaw = found?.marketCap || (stock?.ticker?.toUpperCase() === cleanSym ? stock?.marketCap : 0) || dbStock?.marketCap || 0;
    const mcapDisplay = mcapRaw > 0 ? Math.round(mcapRaw / 1000).toLocaleString('en-US') : '';

    // 4. P/E Ratio & EPS (Direct from INTERACTIVE TABLE)
    let peVal = (found?.peRatio !== undefined && found?.peRatio !== null && found.peRatio > 0) 
      ? found.peRatio 
      : ((stock?.ticker?.toUpperCase() === cleanSym && stock?.peRatio) ? stock.peRatio : (dbStock?.pe || 0));
    const epsVal = (found?.eps !== undefined && found?.eps !== null && found.eps > 0) 
      ? found.eps 
      : ((stock?.ticker?.toUpperCase() === cleanSym && stock?.eps) ? stock.eps : 0);

    const peDisplay = peVal > 0 ? peVal.toFixed(2) : '';

    // 5. Shares Outstanding (Calculated from INTERACTIVE TABLE Market Cap / Price)
    let sharesRaw = dbStock?.shares || 0;
    if (!sharesRaw && mcapRaw > 0 && currentPrice > 0) {
      sharesRaw = mcapRaw / currentPrice;
    }
    const sharesDisplay = sharesRaw > 0 ? formatLargeNum(sharesRaw) : '';

    // 6. Financials
    const revRaw = dbStock?.revenue || 0;
    const netIncRaw = dbStock?.netIncome || 0;
    const fcfRaw = dbStock?.fcf || 0;

    let peLevel = '';
    if (peVal > 0) {
      if (peVal <= 15) peLevel = 'low';
      else if (peVal <= 25) peLevel = 'mid';
      else peLevel = 'high';
    }

    setUserInputs(prev => {
      const low52Str = low52Val > 0 ? low52Val.toFixed(2) : (prev['8']?.includes('/') ? prev['8'].split('/')[0].trim() : (prev['8'] || ''));
      const high52Str = high52Val > 0 ? high52Val.toFixed(2) : (prev['8']?.includes('/') ? prev['8'].split('/')[1].trim() : (prev['8_high'] || ''));

      return {
        ...prev,
        '1': compName,
        '2': cleanSym,
        '3': indName,
        '4': sectorName,
        '7': currentPrice > 0 ? currentPrice.toFixed(2) : (prev['7'] || ''),
        '8': low52Str,
        '8_high': high52Str,
        '9': mcapDisplay || (prev['9'] || ''),
        '10': peDisplay || (prev['10'] || ''),
        '10_level': peLevel || (prev['10_level'] || ''),
        '12': '',
        '12_div': '',
        '18': prev['18'] || '',
        '19': prev['19'] || '',
        '24': epsVal > 0 ? epsVal.toFixed(2) : (prev['24'] || ''),
        '26': prev['26'] || '',
        '37': prev['37'] || '',
        '38': prev['38'] || '',
        '39': prev['39'] || '',
      };
    });

    // Auto check filled rows for selected ticker
    const initialChecked: Record<number, boolean> = {};
    [1, 2, 3, 4, 7, 8, 9, 10].forEach(r => { initialChecked[r] = true; });
    if (epsVal > 0) initialChecked[24] = true;
    setCheckedRows(prev => ({ ...prev, ...initialChecked }));
  };

  const handleClearAll = (removeFromStorage = false) => {
    const curSym = (selectedTicker || userInputs['2'] || '').toUpperCase().trim();
    if (removeFromStorage && curSym) {
      removeChecklistFromStorage(curSym);
      refreshSavedChecklists();
    }
    setSelectedTicker('');
    setTickerSearchQuery('');
    setIsSearchDropdownOpen(false);
    const cleared: Record<string, string> = {};
    EXACT_SHEET_ROWS.forEach(r => { cleared[String(r.rowNum)] = ''; });
    cleared['8_high'] = '';
    cleared['10_level'] = '';
    cleared['12_div'] = '';
    cleared['15_10'] = '';
    cleared['17_10'] = '';
    cleared['20_5'] = '';
    cleared['25_10'] = '';
    cleared['37_10'] = '';
    cleared['39_10'] = '';
    setUserInputs(cleared);
    setCheckedRows({});
    setReturnsData(null);
    setSelectedRow(null);
    setIsAutoSaved(false);
  };

  const applyLiveTickerDataToChecklist = (liveData: LiveTickerData, fallbackSym: string) => {
    const cleanSym = (liveData.symbol || fallbackSym).toUpperCase().trim();
    setSelectedTicker(cleanSym);
    setTickerSearchQuery(cleanSym);
    lastLoadedBySelfRef.current = cleanSym;

    setUserInputs(prev => {
      const next = { ...prev };
      const curName = (next['1'] || '').trim();
      const isPlaceholderName = !curName || curName === cleanSym || curName === `${cleanSym} Corp.` || curName === fallbackSym;
      if (liveData.companyName && isPlaceholderName) {
        next['1'] = liveData.companyName;
      }
      next['2'] = cleanSym;
      const curInd = (next['3'] || '').trim();
      const isPlaceholderInd = !curInd || curInd.endsWith('Products & Services');
      if (liveData.industry && isPlaceholderInd) {
        next['3'] = liveData.industry;
      }
      if (liveData.sector && (!next['4'] || isPlaceholderInd)) {
        next['4'] = liveData.sector;
      }
      if (liveData.currentPrice != null && liveData.currentPrice > 0) {
        next['7'] = liveData.currentPrice.toFixed(2);
      }
      if (liveData.low52 != null && liveData.low52 > 0) {
        next['8'] = liveData.low52.toFixed(2);
      }
      if (liveData.high52 != null && liveData.high52 > 0) {
        next['8_high'] = liveData.high52.toFixed(2);
      }
      if (liveData.marketCapK != null && liveData.marketCapK > 0) {
        next['9'] = Math.round(liveData.marketCapK).toLocaleString('en-US');
      }
      if (liveData.peRatio != null && liveData.peRatio > 0) {
        next['10'] = liveData.peRatio.toFixed(2);
        if (liveData.peRatio <= 15) next['10_level'] = 'low';
        else if (liveData.peRatio <= 25) next['10_level'] = 'mid';
        else next['10_level'] = 'high';
      }
      if (liveData.marketCapK != null && liveData.marketCapK > 0 && liveData.fcfK != null && liveData.fcfK > 0 && !next['11']) {
        next['11'] = (liveData.marketCapK / liveData.fcfK).toFixed(2);
      }
      if (liveData.dividendPerShare != null && liveData.dividendPerShare > 0 && !next['12_div']) {
        next['12_div'] = liveData.dividendPerShare.toFixed(2);
      }
      if (liveData.dividendYield && liveData.dividendYield !== '0.00%' && !next['12']) {
        next['12'] = liveData.dividendYield.replace('%', '').trim();
      }
      if (liveData.sharesK != null && liveData.sharesK > 0 && !next['18']) {
        next['18'] = Math.round(liveData.sharesK).toLocaleString('en-US');
      }
      if (liveData.revenueK != null && liveData.revenueK > 0 && !next['19']) {
        next['19'] = Math.round(liveData.revenueK).toLocaleString('en-US');
      }
      if (liveData.eps != null && liveData.eps !== 0 && !next['24']) {
        next['24'] = liveData.eps.toFixed(2);
      }
      if (liveData.netIncomeK != null && liveData.netIncomeK !== 0 && !next['26']) {
        next['26'] = Math.round(liveData.netIncomeK).toLocaleString('en-US');
      }
      if (liveData.fcfK != null && liveData.fcfK !== 0 && !next['38']) {
        next['38'] = Math.round(liveData.fcfK).toLocaleString('en-US');
      }
      if (liveData.ebitdaK != null && liveData.revenueK != null && liveData.revenueK > 0 && !next['48']) {
        next['48'] = `${((liveData.ebitdaK / liveData.revenueK) * 100).toFixed(2)}%`;
      }
      return next;
    });

    setCheckedRows(prev => {
      const nextChecked = { ...prev, 1: true, 2: true, 7: true };
      if (liveData.industry) nextChecked[3] = true;
      if (liveData.sector) nextChecked[4] = true;
      if (liveData.low52 && liveData.high52) nextChecked[8] = true;
      if (liveData.marketCapK) nextChecked[9] = true;
      if (liveData.peRatio) nextChecked[10] = true;
      if (liveData.marketCapK && liveData.fcfK && liveData.fcfK > 0) nextChecked[11] = true;
      if (liveData.sharesK) nextChecked[18] = true;
      if (liveData.revenueK) nextChecked[19] = true;
      if (liveData.eps) nextChecked[24] = true;
      if (liveData.netIncomeK) nextChecked[26] = true;
      if (liveData.fcfK) nextChecked[38] = true;
      return nextChecked;
    });
  };

  useEffect(() => {
    if (clearSignal > 0) {
      lastLoadedBySelfRef.current = '';
      handleClearAll(true);
    }
  }, [clearSignal]);

  useEffect(() => {
    if (isOpen) {
      const propTicker = (stock?.ticker || '').toUpperCase().trim();
      if (propTicker) {
        // Avoid redundant re-fetch if this checklist instance just loaded this exact ticker itself
        if (lastLoadedBySelfRef.current === propTicker && selectedTickerRef.current === propTicker) {
          return;
        }
        setSelectedTicker(propTicker);
        setTickerSearchQuery(propTicker);
        // If parent (Overview) already fetched live multi-provider data for this ticker, hydrate immediately (0ms!)
        if (liveTickerData && (liveTickerData.symbol || '').toUpperCase().trim() === propTicker) {
          const altSym = propTicker === 'GOOG' ? 'GOOGL' : (propTicker === 'GOOGL' ? 'GOOG' : null);
          const saved = loadSavedChecklist(propTicker) || (altSym ? loadSavedChecklist(altSym) : null);
          if (saved && saved.userInputs) {
            setUserInputs(saved.userInputs);
            setCheckedRows(saved.checkedRows || {});
            setIsAutoSaved(true);
          } else {
            updateStockRowDetails(propTicker);
          }
          applyLiveTickerDataToChecklist(liveTickerData, propTicker);
          void loadReturnsForTicker(
            propTicker,
            (liveTickerData.currentPrice || stock?.currentPrice || 0) > 0
              ? (liveTickerData.currentPrice || stock!.currentPrice)
              : undefined
          );
          return;
        }
        void handleSelectTicker(propTicker, true);
        void loadReturnsForTicker(propTicker, (stock?.currentPrice || 0) > 0 ? stock!.currentPrice : undefined);
      } else {
        // Opened without a ticker: LOAD COMPLETELY EMPTY!
        lastLoadedBySelfRef.current = '';
        handleClearAll();
      }
    }
  }, [isOpen, stock?.ticker, liveTickerData?.symbol]);

  const handleSelectTicker = async (sym: string, notifyParent = true) => {
    if (!sym) {
      handleClearAll();
      return;
    }
    // Smart parse: "Samsung Electronics Co., Ltd. (KRX:005930)" -> cleanSym: "KRX:005930", parsedName: "Samsung Electronics Co., Ltd."
    const parenMatch = sym.match(/^(.*?)\(\s*([A-Za-z0-9_.:\-\s]+)\s*\)\s*$/);
    const parsedName = parenMatch ? parenMatch[1].trim().replace(/[-–—]+$/, '').trim() : undefined;
    let cleanSym = (parenMatch ? parenMatch[2] : sym).trim().toUpperCase().replace(/\s+/g, '');
    if (/^\d{6}$/.test(cleanSym)) cleanSym = `KRX:${cleanSym}`;

    // Auto-save previous ticker before switching
    const prevTicker = selectedTickerRef.current;
    if (prevTicker && prevTicker !== cleanSym) {
      saveChecklistToStorage(prevTicker, userInputsRef.current, checkedRowsRef.current);
    }

    setSelectedTicker(cleanSym);
    setTickerSearchQuery(cleanSym);
    lastLoadedBySelfRef.current = cleanSym;

    // 1. Check if we already have saved checklist data for this ticker in localStorage!
    const altSym = cleanSym === 'GOOG' ? 'GOOGL' : (cleanSym === 'GOOGL' ? 'GOOG' : null);
    const saved = loadSavedChecklist(cleanSym) || (altSym ? loadSavedChecklist(altSym) : null);
    let resolvedInitialPrice = 0;
    if (saved && saved.userInputs) {
      const found = stocks.find(s => s.ticker.toUpperCase() === cleanSym) 
        || (altSym ? stocks.find(s => s.ticker.toUpperCase() === altSym) : undefined)
        || (stock?.ticker?.toUpperCase() === cleanSym ? stock : undefined);
      const curPrice = found?.currentPrice || parseNum(saved.userInputs['7']);
      resolvedInitialPrice = curPrice;

      setUserInputs({
        ...saved.userInputs,
        ...(parsedName && (!saved.userInputs['1'] || saved.userInputs['1'].includes('Corp.')) ? { '1': parsedName } : {}),
        ...(curPrice > 0 ? { '7': curPrice.toFixed(2) } : {})
      });
      setCheckedRows(saved.checkedRows || {});
      setIsAutoSaved(true);
    } else {
      updateStockRowDetails(cleanSym); // fill immediately from local stocks/DB as baseline
      if (parsedName) {
        setUserInputs(prev => ({ ...prev, '1': parsedName }));
      }
      const found = stocks.find(s => s.ticker.toUpperCase() === cleanSym) 
        || (altSym ? stocks.find(s => s.ticker.toUpperCase() === altSym) : undefined)
        || (stock?.ticker?.toUpperCase() === cleanSym ? stock : undefined);
      resolvedInitialPrice = found?.currentPrice || POPULAR_STOCKS_DB[cleanSym]?.price || (altSym ? POPULAR_STOCKS_DB[altSym]?.price : 0) || 0;
    }

    void loadReturnsForTicker(cleanSym, resolvedInitialPrice > 0 ? resolvedInitialPrice : undefined);

    // Primary live fetch from unified multi-provider /api/ticker-lookup
    // (SEC EDGAR GAAP + Yahoo Finance + CNBC Harmony + NASDAQ + Twelve Data + EODHD + TradingView/BSE Sofia)
    setIsFetchingQuote(true);
    try {
      const liveData = await fetchLiveTickerData(cleanSym).catch(() => null);
      if (liveData && (liveData.currentPrice != null || liveData.revenueK != null || liveData.marketCapK != null)) {
        applyLiveTickerDataToChecklist(liveData, cleanSym);

        // Sync loaded ticker & live multi-provider financials into Overview + all 10 Fair Value calculators
        if (notifyParent) {
          onLiveTickerLoaded?.(liveData);
        }

        if (liveData.currentPrice != null && liveData.currentPrice > 0) {
          void loadReturnsForTicker(cleanSym, liveData.currentPrice);
        }
      } else {
        // Fallback to /api/stock-quotes if ticker-lookup returned null
        const res = await fetch(`/api/stock-quotes?symbols=${encodeURIComponent(cleanSym)}`);
        if (res.ok) {
          const data = await res.json();
          const quotes = data.quotes || data;
          const q = quotes[cleanSym] || quotes[cleanSym.split('.')[0]] || (Object.values(quotes)[0] as any);
          if (q) {
            setUserInputs(prev => {
              const next = { ...prev };
              if (q.companyName && !next['1']) next['1'] = q.companyName;
              if (q.currentPrice > 0) next['7'] = q.currentPrice.toFixed(2);
              const lowVal = q.low52 ?? q.fiftyTwoWeekLow;
              const highVal = q.high52 ?? q.fiftyTwoWeekHigh;
              if (lowVal != null && Number(lowVal) > 0 && !next['8']) {
                next['8'] = Number(lowVal).toFixed(2);
              }
              if (highVal != null && Number(highVal) > 0 && !next['8_high']) {
                next['8_high'] = Number(highVal).toFixed(2);
              }
              if (q.marketCap && q.marketCap > 0 && !next['9']) {
                next['9'] = Math.round(q.marketCap / 1000).toLocaleString('en-US');
              }
              if (q.peRatio && q.peRatio > 0 && !next['10']) {
                next['10'] = q.peRatio.toFixed(2);
                if (!next['10_level']) {
                  if (q.peRatio <= 15) next['10_level'] = 'low';
                  else if (q.peRatio <= 25) next['10_level'] = 'mid';
                  else next['10_level'] = 'high';
                }
              }
              if (q.eps && q.eps !== 0 && !next['24']) next['24'] = q.eps.toFixed(2);
              return next;
            });

            setCheckedRows(prev => {
              const nextChecked = { ...prev, 1: true, 2: true, 7: true };
              if (q.peRatio) nextChecked[10] = true;
              return nextChecked;
            });

            if (q.currentPrice > 0) {
              void loadReturnsForTicker(cleanSym, q.currentPrice);
            }
          }
        }
      }
    } catch (e) {
      // silently fall back to local data already filled
    } finally {
      setIsFetchingQuote(false);
    }
  };

  const handleInputChange = (key: string | number, val: string) => {
    const strKey = String(key);

    if (strKey === '7') {
      setUserInputs(prev => ({ ...prev, '7': val }));
      return;
    }

    if (strKey === '10') {
      const num = parseNum(val);
      setUserInputs(prev => {
        const next = { ...prev, '10': val };
        if (num > 0) {
          if (num <= 15) next['10_level'] = 'low';
          else if (num <= 25) next['10_level'] = 'mid';
          else next['10_level'] = 'high';
        } else {
          next['10_level'] = '';
        }
        return next;
      });
      if (val.trim() !== '') {
        setCheckedRows(prev => ({ ...prev, 10: true }));
      }
      return;
    }

    if (strKey === '12_div') {
      const divAmt = parseNum(val);
      setUserInputs(prev => {
        const next = { ...prev, '12_div': val };
        const stockPrice = parseNum(prev['7']);
        if (stockPrice > 0 && divAmt >= 0) {
          const calcYield = (divAmt / stockPrice) * 100;
          next['12'] = calcYield > 0 ? calcYield.toFixed(2) : (divAmt === 0 ? '0.00' : '');
        }
        return next;
      });
      if (val.trim() !== '') {
        setCheckedRows(prev => ({ ...prev, 12: true }));
      }
      return;
    }

    if (strKey === '12') {
      const yieldPct = parseNum(val);
      setUserInputs(prev => {
        const next = { ...prev, '12': val };
        const stockPrice = parseNum(prev['7']);
        if (stockPrice > 0 && yieldPct > 0 && (!prev['12_div'] || prev['12_div'].trim() === '')) {
          const calcDiv = (yieldPct / 100) * stockPrice;
          next['12_div'] = calcDiv.toFixed(2);
        }
        return next;
      });
      if (val.trim() !== '') {
        setCheckedRows(prev => ({ ...prev, 12: true }));
      }
      return;
    }

    setUserInputs(prev => ({ ...prev, [strKey]: val }));

    const numKey = typeof key === 'number' ? key : parseInt(key, 10);
    if (!isNaN(numKey) && val.trim() !== '') {
      setCheckedRows(prev => ({ ...prev, [numKey]: true }));
    }

    if (strKey === '2' && val.trim().length >= 1) {
      const cleanSym = val.toUpperCase().trim();
      setSelectedTicker(cleanSym);
      setTickerSearchQuery(cleanSym);
      updateStockRowDetails(cleanSym);
      if (val.trim().length >= 2) {
        void handleSelectTicker(cleanSym);
      }
    }
  };

  const handleToggleCheck = (rowNum: number) => {
    setCheckedRows(prev => ({ ...prev, [rowNum]: !prev[rowNum] }));
  };

  // Keyboard Edit Snapshot & Handlers: Enter to Save row, ESC to Cancel / Revert
  const editingRowSnapshotRef = useRef<{
    rowNum: number;
    values: Record<string, string>;
    wasChecked: boolean;
  } | null>(null);

  const getRowInputKeys = (rowNum: number): string[] => {
    const str = String(rowNum);
    if (rowNum === 8) return ['8', '8_high'];
    if (rowNum === 10) return ['10', '10_level'];
    if (rowNum === 12) return ['12', '12_div'];
    if (rowNum === 15) return ['15', '15_10'];
    if (rowNum === 20) return ['20', '20_5'];
    if (rowNum === 17 || rowNum === 25 || rowNum === 37 || rowNum === 39) {
      return [str, `${str}_10`];
    }
    return [str];
  };

  const handleFocusRow = (rowNum: number) => {
    if (editingRowSnapshotRef.current && editingRowSnapshotRef.current.rowNum === rowNum) {
      return;
    }
    const keys = getRowInputKeys(rowNum);
    const snapValues: Record<string, string> = {};
    keys.forEach(k => {
      snapValues[k] = userInputs[k] || '';
    });
    editingRowSnapshotRef.current = {
      rowNum,
      values: snapValues,
      wasChecked: !!checkedRows[rowNum],
    };
  };

  const handleKeyDownRow = (e: React.KeyboardEvent, rowNum: number) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      // 1. Automatically check / mark row as saved & audited
      setCheckedRows(prev => ({ ...prev, [rowNum]: true }));
      // 2. Clear snapshot so changes are committed
      editingRowSnapshotRef.current = null;
      // 3. Blur the input
      (e.target as HTMLElement)?.blur();
      // 4. Toast notification
      const rowDef = EXACT_SHEET_ROWS.find(r => r.rowNum === rowNum);
      const label = rowDef ? `Ред ${rowNum} (${rowDef.label})` : `Ред ${rowNum}`;
      setSavedSuccessMsg(`${label} е запазен! ✓`);
      setTimeout(() => {
        setSavedSuccessMsg(prev => (prev?.includes(`Ред ${rowNum}`) ? null : prev));
      }, 2500);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      // 1. Revert values from snapshot
      if (editingRowSnapshotRef.current && editingRowSnapshotRef.current.rowNum === rowNum) {
        const snap = editingRowSnapshotRef.current;
        setUserInputs(prev => ({
          ...prev,
          ...snap.values,
        }));
        setCheckedRows(prev => {
          const next = { ...prev };
          if (snap.wasChecked) {
            next[rowNum] = true;
          } else {
            delete next[rowNum];
          }
          return next;
        });
        if (rowNum === 2) {
          const oldTicker = snap.values['2'] || '';
          setSelectedTicker(oldTicker);
          setTickerSearchQuery(oldTicker);
        }
        editingRowSnapshotRef.current = null;
      }
      // 2. Blur the input
      (e.target as HTMLElement)?.blur();
      // 3. Toast notification for cancellation
      const rowDef = EXACT_SHEET_ROWS.find(r => r.rowNum === rowNum);
      const label = rowDef ? `Ред ${rowNum}` : `Ред`;
      setSavedSuccessMsg(`Промените по ${label} бяха отменени (ESC)`);
      setTimeout(() => {
        setSavedSuccessMsg(prev => (prev?.includes('отменени') ? null : prev));
      }, 2000);
    }
  };

  const handleSelectPeLevel = (level: 'low' | 'mid' | 'high' | '' | 'auto') => {
    if (level === 'auto' || level === '') {
      setUserInputs(prev => {
        const num = parseNum(prev['10']);
        let autoLevel = '';
        if (num > 0) {
          if (num <= 15) autoLevel = 'low';
          else if (num <= 25) autoLevel = 'mid';
          else autoLevel = 'high';
        }
        return { ...prev, '10_level': autoLevel };
      });
    } else {
      setUserInputs(prev => {
        const next = { ...prev, '10_level': level };
        const currentNum = parseNum(prev['10']);
        if (
          !currentNum ||
          (level === 'low' && currentNum > 15) ||
          (level === 'mid' && (currentNum <= 15 || currentNum > 25)) ||
          (level === 'high' && currentNum <= 25)
        ) {
          if (level === 'low') next['10'] = '12.00';
          else if (level === 'mid') next['10'] = '18.00';
          else if (level === 'high') next['10'] = '30.00';
        }
        return next;
      });
      setCheckedRows(prev => ({ ...prev, 10: true }));
    }
  };

  const currentPeLevel = useMemo(() => {
    if (userInputs['10_level'] === 'low') return 'low';
    if (userInputs['10_level'] === 'mid') return 'mid';
    if (userInputs['10_level'] === 'high') return 'high';
    const num = parseNum(userInputs['10']);
    if (num > 0) {
      if (num <= 15) return 'low';
      if (num <= 25) return 'mid';
      return 'high';
    }
    return null;
  }, [userInputs['10'], userInputs['10_level']]);

  const handleAutoCheckGreen = () => {
    const newChecked = { ...checkedRows };
    EXACT_SHEET_ROWS.forEach(row => {
      if (row.rowNum === 7 || row.rowNum < 10 || !row.flagRules) return; // Строго изключва Current Price и общите редове
      const flagVal = getEffectiveMetricVal(row.rowNum);
      const flag = getMetricFlagType(row.rowNum, flagVal);
      if (flag === 'green') {
        newChecked[row.rowNum] = true;
      }
    });
    setCheckedRows(newChecked);
  };

  // Sync audited company metrics to main Interactive Table without modal alert (used on exit)
  const syncToMainTable = (cleanSym: string) => {
    if (!cleanSym || !onSaveToTable) return;
    const inputs = userInputsRef.current;
    const compName = inputs['1'] || `${cleanSym} Corp.`;
    const sectorName = inputs['4'] || 'Technology';
    const price = parseNum(inputs['7']);
    const low52 = parseNum(inputs['8']);
    const high52 = parseNum(inputs['8_high']);
    const pe = parseNum(inputs['10']);
    const divYield = parseNum(inputs['12']);
    const divAmt = parseNum(inputs['12_div']);
    let finalDividendStr = '';
    if (divAmt > 0 && divYield > 0) {
      finalDividendStr = `$${divAmt.toFixed(2)} (${divYield.toFixed(2)}%)`;
    } else if (divYield > 0) {
      finalDividendStr = `${divYield.toFixed(2)}%`;
    } else if (divAmt > 0) {
      finalDividendStr = `$${divAmt.toFixed(2)}`;
    }
    const mcapRawVal = parseNum(inputs['9']);
    const mcap = mcapRawVal > 0 ? (mcapRawVal < 1e9 ? mcapRawVal * 1000 : mcapRawVal) : undefined;
    const defaultPrice = price > 0 ? price : 100;

    try {
      onSaveToTable({
        watch: '',
        ticker: cleanSym,
        companyName: compName,
        date: new Date().toLocaleDateString('bg-BG'),
        priceOfCalc: price > 0 ? price : defaultPrice,
        dailyChangePct: 0,
        currentPrice: defaultPrice,
        fairPrice: null,
        difference: null,
        buySell: 'ДРУГИ',
        sector: sectorName,
        peRatio: pe > 0 ? pe : 16,
        eps: 4.0,
        profileLink: `https://finance.yahoo.com/quote/${cleanSym}`,
        dividend: finalDividendStr || '-',
        signal: 'Hold',
        low52: low52 > 0 ? low52 : null,
        high52: high52 > 0 ? high52 : null,
        dividendYield: divYield > 0 ? divYield : 0,
        marketCap: mcap || 2500000000,
        currency: 'USD',
        ...(price > 0 ? { currentPrice: price } : {}),
        ...(low52 > 0 ? { low52 } : {}),
        ...(high52 > 0 ? { high52 } : {}),
        ...(pe > 0 ? { peRatio: pe } : {}),
        ...(finalDividendStr ? { dividend: finalDividendStr, dividendYield: divYield } : {}),
        ...(mcap ? { marketCap: mcap } : {}),
      });
    } catch (e) {
      console.warn('Could not sync to main table on close', e);
    }
  };

  // Exit Checklist and guarantee data is saved to localStorage and synced to table
  const handleCloseAndSave = () => {
    const curTicker = (selectedTickerRef.current || userInputsRef.current['2'] || (stock?.ticker ? stock.ticker.toUpperCase().trim() : '')).trim();
    if (curTicker) {
      saveChecklistToStorage(curTicker, userInputsRef.current, checkedRowsRef.current);
      syncToMainTable(curTicker);
    }
    onClose();
  };

  // Global ESC key listener to exit and save when not actively editing an input
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const activeTag = (document.activeElement as HTMLElement)?.tagName;
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
          return; // Let the input-specific handler revert or cancel the input
        }
        if (activeInfoModalRow) {
          setActiveInfoModalRow(null);
          return;
        }
        if (isSearchDropdownOpen) {
          setIsSearchDropdownOpen(false);
          return;
        }
        if (isToolsMenuOpen) {
          setIsToolsMenuOpen(false);
          return;
        }
        if (!embedded) {
          handleCloseAndSave();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeInfoModalRow, isSearchDropdownOpen, isToolsMenuOpen, onClose, stock, embedded]);

  // Save / Sync audited company data to main Interactive Table manually
  const handleSaveToMainTable = () => {
    const cleanSym = (selectedTicker || userInputs['2'] || '').toUpperCase().trim();
    if (!cleanSym) {
      alert('Моля, изберете или въведете тикер на компания първо!');
      return;
    }

    saveChecklistToStorage(cleanSym, userInputs, checkedRows);
    syncToMainTable(cleanSym);

    setSavedSuccessMsg(`Акцията ${cleanSym} и данните от чек-листа са запазени успешно! ✓`);
    setTimeout(() => setSavedSuccessMsg(null), 4000);
  };

  // Dynamic Computed Formulas
  const computedValues = useMemo(() => {
    const rev = parseNum(userInputs['19']);
    const netInc = parseNum(userInputs['26']);
    const fcf = parseNum(userInputs['38']);
    const cffo = parseNum(userInputs['36']);
    const price = parseNum(userInputs['7']);
    const mcap = parseNum(userInputs['9']);
    const shares = parseNum(userInputs['18']);
    const deRatio = parseNum(userInputs['35']);

    let epsCalc = parseNum(userInputs['24']);
    if (shares > 0 && netInc !== 0) {
      epsCalc = netInc / shares;
    }

    const calculated: Record<string, string> = {};

    if (mcap > 0 && fcf > 0) calculated['11'] = (mcap / fcf).toFixed(2);
    if (shares > 0 && netInc !== 0) calculated['24'] = epsCalc.toFixed(2);
    if (rev > 0 && netInc !== 0) calculated['27'] = `${((netInc / rev) * 100).toFixed(2)}%`;
    if (rev > 0 && cffo > 0) calculated['40'] = `${((cffo / rev) * 100).toFixed(2)}%`;
    if (rev > 0 && fcf > 0) calculated['41'] = `${((fcf / rev) * 100).toFixed(2)}%`;
    if (mcap > 0 && fcf > 0) calculated['42'] = `${((fcf / mcap) * 100).toFixed(2)}%`;
    if (price > 0 && (epsCalc !== 0 || (userInputs['24'] !== undefined && userInputs['24'].trim() !== ''))) calculated['43'] = `${((epsCalc / price) * 100).toFixed(2)}%`;
    if (netInc !== 0 && fcf > 0) calculated['44'] = `${((fcf / netInc) * 100).toFixed(2)}%`;


    return calculated;
  }, [userInputs]);

  // Helper to resolve effective metric value including multi-input fields (5y/10y, 3y/5y)
  const getEffectiveMetricVal = (rowNum: number): string => {
    const rawUserVal = userInputs[String(rowNum)];
    const displayVal = computedValues[String(rowNum)] !== undefined 
      ? computedValues[String(rowNum)] 
      : (rawUserVal !== undefined ? rawUserVal : '');
    
    if (rowNum === 8) {
      if (userInputs['8'] && userInputs['8_high']) {
        return `${userInputs['8']} / ${userInputs['8_high']}`;
      }
      return userInputs['8'] || userInputs['8_high'] || '';
    }

    if (rowNum === 10) {
      const level = userInputs['10_level'];
      if (level === 'low') return userInputs['10'] ? `${userInputs['10']} (Ниско)` : 'Ниско';
      if (level === 'mid') return userInputs['10'] ? `${userInputs['10']} (Средно)` : 'Средно';
      if (level === 'high') return userInputs['10'] ? `${userInputs['10']} (Високо)` : 'Високо';
      return userInputs['10'] || '';
    }

    if (rowNum === 12) {
      const divAmt = userInputs['12_div'];
      const yieldVal = userInputs['12'];
      if (divAmt && yieldVal) {
        return `$${divAmt} (${yieldVal}%)`;
      }
      if (yieldVal) {
        return `${yieldVal}%`;
      }
      if (divAmt) {
        const price = parseNum(userInputs['7']);
        if (price > 0) {
          const calcYld = ((parseNum(divAmt) / price) * 100).toFixed(2);
          return `$${divAmt} (${calcYld}%)`;
        }
        return `$${divAmt}`;
      }
      return '';
    }

    if (rowNum === 15 || rowNum === 17 || rowNum === 20 || rowNum === 25 || rowNum === 37 || rowNum === 39) {
      return userInputs[String(rowNum)] || userInputs[`${rowNum}_10`] || userInputs[`${rowNum}_5`] || '';
    }
    return displayVal;
  };

  // Live Score Calculator
  const flagsSummary = useMemo(() => {
    let green = 0, yellow = 0, red = 0;
    EXACT_SHEET_ROWS.forEach(row => {
      // Current Price (ред 7) и общите редове са напълно изключени от калкулирането на сигнали
      if (row.rowNum === 7 || row.rowNum < 10 || !row.flagRules) return;
      const flagVal = getEffectiveMetricVal(row.rowNum);
      const flag = getMetricFlagType(row.rowNum, flagVal);
      if (flag === 'green') green++;
      else if (flag === 'yellow') yellow++;
      else if (flag === 'red') red++;
    });
    return { green, yellow, red };
  }, [userInputs, computedValues]);

  // Total checked progress calculation across all rendered rows
  const totalAudited = useMemo(() => {
    return ALL_CHECKABLE_ROW_NUMS.filter(r => Boolean(checkedRows[r])).length;
  }, [checkedRows]);

  const totalCheckableRows = ALL_CHECKABLE_ROW_NUMS.length;
  const isAllChecked = totalCheckableRows > 0 && totalAudited === totalCheckableRows;
  const isPartiallyChecked = totalAudited > 0 && totalAudited < totalCheckableRows;
  const progressPercent = totalCheckableRows > 0 ? Math.round((totalAudited / totalCheckableRows) * 100) : 0;

  const handleToggleAllRows = () => {
    if (isAllChecked) {
      setCheckedRows({});
    } else {
      const all: Record<number, boolean> = {};
      ALL_CHECKABLE_ROW_NUMS.forEach(r => { all[r] = true; });
      setCheckedRows(all);
    }
  };

  const handleAutoCheckFilled = () => {
    const newChecked = { ...checkedRows };
    ALL_CHECKABLE_ROW_NUMS.forEach(r => {
      const userVal = userInputs[String(r)] || '';
      const compVal = computedValues[String(r)] || '';
      const subVal = userInputs[`${r}_10`] || userInputs[`${r}_5`] || userInputs[`${r}_high`] || userInputs[`${r}_level`] || '';
      if ((userVal && userVal.trim() !== '') || (compVal && compVal.trim() !== '') || (subVal && subVal.trim() !== '')) {
        newChecked[r] = true;
      }
    });
    setCheckedRows(newChecked);
  };

  const handleToggleSection = (sectionRows: number[]) => {
    const allChecked = sectionRows.every(r => checkedRows[r]);
    setCheckedRows(prev => {
      const next = { ...prev };
      sectionRows.forEach(r => {
        next[r] = !allChecked;
      });
      return next;
    });
  };

  if (!isOpen) return null;

  // Helper to render dynamic status badge (Green, Yellow, Red Signals)
  const renderStatusBadge = (rowNum: number, valStr: string) => {
    const flagType = getMetricFlagType(rowNum, valStr);
    if (!flagType) return null;

    let badgeText = flagType === 'green' ? '🟢 Зелен' : flagType === 'yellow' ? '🟡 Жълт' : '🔴 Червен';
    if (rowNum === 10) {
      badgeText = flagType === 'green' ? '🟢 Ниско' : flagType === 'yellow' ? '🟡 Средно' : '🔴 Високо';
    }

    return (
      <span className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 border flex items-center gap-1 ${
        flagType === 'green' ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' :
        flagType === 'yellow' ? 'bg-amber-500/15 text-amber-400 border-amber-500/30' :
        'bg-rose-500/15 text-rose-400 border-rose-500/30'
      }`}>
        {badgeText}
      </span>
    );
  };

  // Helper to render interactive checklist table row
  const renderRowItem = (rowNum: number) => {
    const row = EXACT_SHEET_ROWS.find(r => r.rowNum === rowNum);
    if (!row) return null;

    const isSelected = selectedRow === rowNum;
    const isChecked = !!checkedRows[rowNum];
    const rawUserVal = userInputs[String(rowNum)];
    const displayVal = computedValues[String(rowNum)] !== undefined 
      ? computedValues[String(rowNum)] 
      : (rawUserVal !== undefined ? rawUserVal : '');

    const isReadOnlyCell = row.cellType === 'green-formula' || row.cellType.startsWith('flag-') || [24, 27, 40, 41, 42, 43, 44].includes(row.rowNum);

    return (
      <tr
        key={rowNum}
        onClick={(e) => {
          if (
            (e.target as HTMLElement).tagName !== 'BUTTON' && 
            (e.target as HTMLElement).tagName !== 'A' && 
            (e.target as HTMLElement).tagName !== 'INPUT'
          ) {
            setSelectedRow(rowNum);
          }
        }}
        className={`transition-all duration-150 group cursor-pointer border-b border-border/40 ${
          isSelected 
            ? 'bg-indigo-500/20 text-ink ring-2 ring-indigo-500/50 shadow-md font-bold' 
            : (isChecked ? 'bg-emerald-500/5 dark:bg-emerald-950/20' : 'hover:bg-indigo-500/10')
        }`}
      >
        {/* Row Number */}
        <td className="py-2.5 px-3 text-center w-12 font-mono text-xs font-bold border-r border-border/40">
          <span className={isSelected ? "text-indigo-400 font-extrabold" : "text-ink-faint"}>
            {row.rowNum}
          </span>
        </td>

        {/* Checkbox Cell */}
        <td className="py-2.5 px-3 text-center w-10 border-r border-border/40">
          <button
            type="button"
            onClick={() => handleToggleCheck(rowNum)}
            className="w-7 h-7 rounded-lg hover:bg-indigo-500/10 text-ink-muted hover:text-emerald-400 cursor-pointer transition-all inline-flex items-center justify-center active:scale-90"
            title={isChecked ? "Маркиран като прегледан" : "Маркирай като прегледан"}
          >
            {isChecked ? (
              <CheckSquare className="w-4 h-4 text-emerald-400 fill-emerald-500/20" />
            ) : (
              <Square className="w-4 h-4 text-ink-faint hover:text-ink" />
            )}
          </button>
        </td>

        {/* Metric Label & Dynamic Signal Badge */}
        <td className="py-2.5 px-4 border-r border-border/40">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className={`text-xs font-bold ${isChecked ? 'text-indigo-400 font-extrabold' : 'text-ink'}`}>
                {row.label}
              </span>
              {isReadOnlyCell && (
                <Lock className="w-3.5 h-3.5 text-indigo-400 shrink-0" title="Автоматично изчислено" />
              )}
            </div>
            {rowNum !== 7 && renderStatusBadge(rowNum, getEffectiveMetricVal(rowNum))}
          </div>
        </td>

        {/* Value Box / Split Inputs */}
        <td className="py-2 px-4 border-r border-border/40">
          {rowNum === 7 ? (
            <div className="flex justify-end">
              <div className="flex items-center gap-1.5 bg-bg border border-border focus-within:border-indigo-500 rounded-lg px-2.5 py-1.5 h-8 w-48 transition-colors shadow-xs">
                <span className="text-xs text-ink-muted font-bold">$</span>
                <input
                  type="text"
                  value={userInputs['7'] || ''}
                  onFocus={() => handleFocusRow(7)}
                  onKeyDown={e => handleKeyDownRow(e, 7)}
                  onChange={e => handleInputChange('7', e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
            </div>
          ) : rowNum === 8 ? (
            <div className="flex items-center gap-2 justify-end">
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-8">
                <span className="text-xs text-ink-faint font-bold">Low:</span>
                <input
                  type="text"
                  value={userInputs['8'] || ''}
                  onFocus={() => handleFocusRow(8)}
                  onKeyDown={e => handleKeyDownRow(e, 8)}
                  onChange={e => handleInputChange('8', e.target.value)}
                  placeholder="..."
                  className="w-16 sm:w-20 bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-8">
                <span className="text-xs text-ink-faint font-bold">High:</span>
                <input
                  type="text"
                  value={userInputs['8_high'] || ''}
                  onFocus={() => handleFocusRow(8)}
                  onKeyDown={e => handleKeyDownRow(e, 8)}
                  onChange={e => handleInputChange('8_high', e.target.value)}
                  placeholder="..."
                  className="w-16 sm:w-20 bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
            </div>
          ) : rowNum === 10 ? (
            <div className="flex items-center gap-2 justify-end">
              <input
                type="text"
                value={userInputs['10'] || ''}
                onFocus={() => handleFocusRow(10)}
                onKeyDown={e => handleKeyDownRow(e, 10)}
                onChange={e => handleInputChange('10', e.target.value)}
                placeholder="P/E..."
                className="w-20 sm:w-24 h-8 px-2.5 py-1.5 rounded-lg border bg-bg border-border focus:border-indigo-500 font-mono font-bold text-xs outline-none text-right text-ink transition-all"
              />
              <div className="relative inline-flex items-center">
                <select
                  value={currentPeLevel || ''}
                  onFocus={() => handleFocusRow(10)}
                  onKeyDown={e => handleKeyDownRow(e, 10)}
                  onChange={e => handleSelectPeLevel(e.target.value as any)}
                  className={`h-8 pl-3 pr-8 rounded-lg border text-xs font-extrabold appearance-none transition-all cursor-pointer outline-none shadow-xs select-none hover:scale-102 active:scale-98 ${
                    currentPeLevel === 'low'
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/25'
                      : currentPeLevel === 'mid'
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-400 hover:bg-amber-500/25'
                      : currentPeLevel === 'high'
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-400 hover:bg-rose-500/25'
                      : 'bg-bg border-border text-ink-muted hover:border-indigo-500/40 hover:text-ink'
                  }`}
                  title="Изберете оценка за P/E: Ниско (≤ 15), Средно (15 - 25), Високо (> 25)"
                >
                  <option value="" className="bg-bg-card text-ink-muted">-- P/E Ниво --</option>
                  <option value="low" className="bg-bg-card text-emerald-400 font-bold">🟢 Ниско (≤ 15)</option>
                  <option value="mid" className="bg-bg-card text-amber-400 font-bold">🟡 Средно (15 - 25)</option>
                  <option value="high" className="bg-bg-card text-rose-400 font-bold">🔴 Високо (&gt; 25)</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 pointer-events-none text-current opacity-70" />
              </div>
            </div>
          ) : rowNum === 12 ? (
            <div className="flex items-center gap-2 justify-end">
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-8 focus-within:border-indigo-500 transition-colors" title="Annual Dividends Per Share (Годишен дивидент на акция)">
                <span className="text-xs text-ink-faint font-bold">Dividend:</span>
                <span className="text-xs text-ink-muted font-bold">$</span>
                <input
                  type="text"
                  value={userInputs['12_div'] || ''}
                  onFocus={() => handleFocusRow(12)}
                  onKeyDown={e => handleKeyDownRow(e, 12)}
                  onChange={e => handleInputChange('12_div', e.target.value)}
                  placeholder="0.00"
                  className="w-16 sm:w-20 bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-8 focus-within:border-indigo-500 transition-colors" title="Dividend Yield = (Annual Dividends Per Share / Stock Price) * 100%">
                <span className="text-xs text-ink-faint font-bold">Yield:</span>
                <input
                  type="text"
                  value={userInputs['12'] || ''}
                  onFocus={() => handleFocusRow(12)}
                  onKeyDown={e => handleKeyDownRow(e, 12)}
                  onChange={e => handleInputChange('12', e.target.value)}
                  placeholder="0.00"
                  className="w-14 sm:w-16 bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
                <span className="text-xs text-ink-muted font-bold">%</span>
              </div>
            </div>
          ) : rowNum === 15 ? (
            <div className="flex items-center gap-2 justify-end">
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-8">
                <span className="text-xs text-ink-faint font-bold">5y:</span>
                <input
                  type="text"
                  value={userInputs['15'] || ''}
                  onFocus={() => handleFocusRow(15)}
                  onKeyDown={e => handleKeyDownRow(e, 15)}
                  onChange={e => handleInputChange('15', e.target.value)}
                  placeholder="..."
                  className="w-16 bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-8">
                <span className="text-xs text-ink-faint font-bold">10y:</span>
                <input
                  type="text"
                  value={userInputs['15_10'] || ''}
                  onFocus={() => handleFocusRow(15)}
                  onKeyDown={e => handleKeyDownRow(e, 15)}
                  onChange={e => handleInputChange('15_10', e.target.value)}
                  placeholder="..."
                  className="w-16 bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
            </div>
          ) : rowNum === 20 ? (
            <div className="flex items-center gap-2 justify-end">
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-8">
                <span className="text-xs text-ink-faint font-bold">3y:</span>
                <input
                  type="text"
                  value={userInputs['20'] || ''}
                  onFocus={() => handleFocusRow(20)}
                  onKeyDown={e => handleKeyDownRow(e, 20)}
                  onChange={e => handleInputChange('20', e.target.value)}
                  placeholder="..."
                  className="w-16 bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-8">
                <span className="text-xs text-ink-faint font-bold">5y:</span>
                <input
                  type="text"
                  value={userInputs['20_5'] || ''}
                  onFocus={() => handleFocusRow(20)}
                  onKeyDown={e => handleKeyDownRow(e, 20)}
                  onChange={e => handleInputChange('20_5', e.target.value)}
                  placeholder="..."
                  className="w-16 bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
            </div>
          ) : (rowNum === 17 || rowNum === 25 || rowNum === 37 || rowNum === 39) ? (
            <div className="flex items-center gap-2 justify-end">
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-8">
                <span className="text-xs text-ink-faint font-bold">5y:</span>
                <input
                  type="text"
                  value={userInputs[String(rowNum)] || ''}
                  onFocus={() => handleFocusRow(rowNum)}
                  onKeyDown={e => handleKeyDownRow(e, rowNum)}
                  onChange={e => handleInputChange(rowNum, e.target.value)}
                  placeholder="..."
                  className="w-16 bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-8">
                <span className="text-xs text-ink-faint font-bold">10y:</span>
                <input
                  type="text"
                  value={userInputs[`${rowNum}_10`] || ''}
                  onFocus={() => handleFocusRow(rowNum)}
                  onKeyDown={e => handleKeyDownRow(e, rowNum)}
                  onChange={e => handleInputChange(`${rowNum}_10`, e.target.value)}
                  placeholder="..."
                  className="w-16 bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
            </div>
          ) : (
            <div className="flex justify-end">
              <input
                type="text"
                value={displayVal}
                readOnly={isReadOnlyCell}
                placeholder={isReadOnlyCell ? "🔒 Изчислено" : "Попълнете..."}
                onFocus={() => !isReadOnlyCell && handleFocusRow(rowNum)}
                onKeyDown={e => !isReadOnlyCell && handleKeyDownRow(e, rowNum)}
                onChange={e => handleInputChange(rowNum, e.target.value)}
                style={{ opacity: 1, WebkitTextFillColor: 'currentColor' }}
                className={`w-48 h-8 px-3 py-1.5 rounded-lg border font-mono font-bold text-xs outline-none text-right transition-all ${
                  isReadOnlyCell
                    ? 'bg-indigo-500/10 border-indigo-500/20 text-indigo-300'
                    : 'bg-bg border-border focus:border-indigo-500 text-ink'
                }`}
              />
            </div>
          )}
        </td>

        {/* Info Formula Button Cell */}
        <td className="py-2 px-2 text-center w-12">
          {(row.note || row.formulaStr || row.flagRules) ? (
            <button
              type="button"
              onClick={() => setActiveInfoModalRow(row)}
              className="w-7 h-7 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 hover:text-indigo-300 border border-indigo-500/20 hover:border-indigo-500/40 transition-all cursor-pointer inline-flex items-center justify-center shadow-xs hover:scale-105 active:scale-95"
              title="Формула, правила за оцветяване & разяснения"
            >
              <Info className="w-3.5 h-3.5" />
            </button>
          ) : (
            <span className="opacity-20 text-[10px]">-</span>
          )}
        </td>
      </tr>
    );
  };

  // Helper to render responsive mobile card for each metric
  const renderRowCard = (rowNum: number) => {
    const row = EXACT_SHEET_ROWS.find(r => r.rowNum === rowNum);
    if (!row) return null;

    const isSelected = selectedRow === rowNum;
    const isChecked = !!checkedRows[rowNum];
    const rawUserVal = userInputs[String(rowNum)];
    const displayVal = computedValues[String(rowNum)] !== undefined 
      ? computedValues[String(rowNum)] 
      : (rawUserVal !== undefined ? rawUserVal : '');

    const isReadOnlyCell = row.cellType === 'green-formula' || row.cellType.startsWith('flag-') || [24, 27, 40, 41, 42, 43, 44].includes(row.rowNum);
    const effectiveVal = getEffectiveMetricVal(rowNum);

    return (
      <div
        key={`card-${rowNum}`}
        onClick={() => setSelectedRow(rowNum)}
        className={`p-3 rounded-xl border transition-all space-y-2.5 ${
          isSelected 
            ? 'bg-indigo-500/15 border-indigo-500/50 shadow-md ring-1 ring-indigo-500/30' 
            : isChecked
            ? 'bg-emerald-500/5 border-emerald-500/25'
            : 'bg-card/70 border-border/80 hover:border-indigo-500/30'
        }`}
      >
        {/* Top Header of Card: Checkbox, Row #, Label & Info Button */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleToggleCheck(rowNum);
              }}
              className="mt-0.5 w-6 h-6 rounded-lg text-ink-muted hover:text-emerald-400 cursor-pointer transition-all inline-flex items-center justify-center shrink-0 active:scale-90"
              title={isChecked ? "Маркиран като прегледан" : "Маркирай като прегледан"}
            >
              {isChecked ? (
                <CheckSquare className="w-5 h-5 text-emerald-400 fill-emerald-500/20" />
              ) : (
                <Square className="w-5 h-5 text-ink-faint hover:text-ink" />
              )}
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-bg border border-border text-ink-faint">
                  #{row.rowNum}
                </span>
                <span className={`text-xs font-bold leading-snug ${isChecked ? 'text-indigo-400 font-extrabold' : 'text-ink'}`}>
                  {row.label}
                </span>
                {isReadOnlyCell && (
                  <Lock className="w-3.5 h-3.5 text-indigo-400 shrink-0" title="Автоматично изчислено" />
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {rowNum !== 7 && renderStatusBadge(rowNum, effectiveVal)}
            {(row.note || row.formulaStr || row.flagRules) && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveInfoModalRow(row);
                }}
                className="w-7 h-7 rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 inline-flex items-center justify-center cursor-pointer hover:bg-indigo-500/20 active:scale-95"
                title="Формула, правила за оцветяване & разяснения"
              >
                <Info className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Value Input Area */}
        <div className="pt-0.5">
          {rowNum === 7 ? (
            <div className="flex items-center gap-1.5 bg-bg border border-border focus-within:border-indigo-500 rounded-lg px-2.5 py-1.5 h-9 w-full transition-colors shadow-xs">
              <span className="text-xs text-ink-muted font-bold">$</span>
              <input
                type="text"
                value={userInputs['7'] || ''}
                onFocus={() => handleFocusRow(7)}
                onKeyDown={e => handleKeyDownRow(e, 7)}
                onChange={e => handleInputChange('7', e.target.value)}
                placeholder="0.00"
                className="w-full bg-transparent text-xs font-mono font-bold outline-none text-ink"
              />
            </div>
          ) : rowNum === 8 ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-9">
                <span className="text-xs text-ink-faint font-bold">Low:</span>
                <input
                  type="text"
                  value={userInputs['8'] || ''}
                  onFocus={() => handleFocusRow(8)}
                  onKeyDown={e => handleKeyDownRow(e, 8)}
                  onChange={e => handleInputChange('8', e.target.value)}
                  placeholder="..."
                  className="w-full bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-9">
                <span className="text-xs text-ink-faint font-bold">High:</span>
                <input
                  type="text"
                  value={userInputs['8_high'] || ''}
                  onFocus={() => handleFocusRow(8)}
                  onKeyDown={e => handleKeyDownRow(e, 8)}
                  onChange={e => handleInputChange('8_high', e.target.value)}
                  placeholder="..."
                  className="w-full bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
            </div>
          ) : rowNum === 10 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={userInputs['10'] || ''}
                onFocus={() => handleFocusRow(10)}
                onKeyDown={e => handleKeyDownRow(e, 10)}
                onChange={e => handleInputChange('10', e.target.value)}
                placeholder="P/E стойност..."
                className="w-full h-9 px-3 py-1.5 rounded-lg border bg-bg border-border focus:border-indigo-500 font-mono font-bold text-xs outline-none text-ink transition-all"
              />
              <div className="relative inline-flex items-center w-full">
                <select
                  value={currentPeLevel || ''}
                  onFocus={() => handleFocusRow(10)}
                  onKeyDown={e => handleKeyDownRow(e, 10)}
                  onChange={e => handleSelectPeLevel(e.target.value as any)}
                  className={`w-full h-9 pl-3 pr-8 rounded-lg border text-xs font-extrabold appearance-none transition-all cursor-pointer outline-none shadow-xs select-none ${
                    currentPeLevel === 'low'
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                      : currentPeLevel === 'mid'
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                      : currentPeLevel === 'high'
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                      : 'bg-bg border-border text-ink-muted'
                  }`}
                  title="Изберете оценка за P/E: Ниско (≤ 15), Средно (15 - 25), Високо (> 25)"
                >
                  <option value="" className="bg-bg-card text-ink-muted">-- P/E Ниво --</option>
                  <option value="low" className="bg-bg-card text-emerald-400 font-bold">🟢 Ниско (≤ 15)</option>
                  <option value="mid" className="bg-bg-card text-amber-400 font-bold">🟡 Средно (15 - 25)</option>
                  <option value="high" className="bg-bg-card text-rose-400 font-bold">🔴 Високо (&gt; 25)</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 pointer-events-none text-current opacity-70" />
              </div>
            </div>
          ) : rowNum === 12 ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-9 focus-within:border-indigo-500 transition-colors">
                <span className="text-[11px] text-ink-faint font-bold">Div: $</span>
                <input
                  type="text"
                  value={userInputs['12_div'] || ''}
                  onFocus={() => handleFocusRow(12)}
                  onKeyDown={e => handleKeyDownRow(e, 12)}
                  onChange={e => handleInputChange('12_div', e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-9 focus-within:border-indigo-500 transition-colors">
                <span className="text-[11px] text-ink-faint font-bold">Yield:</span>
                <input
                  type="text"
                  value={userInputs['12'] || ''}
                  onFocus={() => handleFocusRow(12)}
                  onKeyDown={e => handleKeyDownRow(e, 12)}
                  onChange={e => handleInputChange('12', e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
                <span className="text-xs text-ink-muted font-bold">%</span>
              </div>
            </div>
          ) : rowNum === 15 ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-9">
                <span className="text-xs text-ink-faint font-bold">5y:</span>
                <input
                  type="text"
                  value={userInputs['15'] || ''}
                  onFocus={() => handleFocusRow(15)}
                  onKeyDown={e => handleKeyDownRow(e, 15)}
                  onChange={e => handleInputChange('15', e.target.value)}
                  placeholder="..."
                  className="w-full bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-9">
                <span className="text-xs text-ink-faint font-bold">10y:</span>
                <input
                  type="text"
                  value={userInputs['15_10'] || ''}
                  onFocus={() => handleFocusRow(15)}
                  onKeyDown={e => handleKeyDownRow(e, 15)}
                  onChange={e => handleInputChange('15_10', e.target.value)}
                  placeholder="..."
                  className="w-full bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
            </div>
          ) : rowNum === 20 ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-9">
                <span className="text-xs text-ink-faint font-bold">3y:</span>
                <input
                  type="text"
                  value={userInputs['20'] || ''}
                  onFocus={() => handleFocusRow(20)}
                  onKeyDown={e => handleKeyDownRow(e, 20)}
                  onChange={e => handleInputChange('20', e.target.value)}
                  placeholder="..."
                  className="w-full bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-9">
                <span className="text-xs text-ink-faint font-bold">5y:</span>
                <input
                  type="text"
                  value={userInputs['20_5'] || ''}
                  onFocus={() => handleFocusRow(20)}
                  onKeyDown={e => handleKeyDownRow(e, 20)}
                  onChange={e => handleInputChange('20_5', e.target.value)}
                  placeholder="..."
                  className="w-full bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
            </div>
          ) : (rowNum === 17 || rowNum === 25 || rowNum === 37 || rowNum === 39) ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-9">
                <span className="text-xs text-ink-faint font-bold">5y:</span>
                <input
                  type="text"
                  value={userInputs[String(rowNum)] || ''}
                  onFocus={() => handleFocusRow(rowNum)}
                  onKeyDown={e => handleKeyDownRow(e, rowNum)}
                  onChange={e => handleInputChange(rowNum, e.target.value)}
                  placeholder="..."
                  className="w-full bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
              <div className="flex items-center gap-1 bg-bg border border-border rounded-lg px-2.5 py-1.5 h-9">
                <span className="text-xs text-ink-faint font-bold">10y:</span>
                <input
                  type="text"
                  value={userInputs[`${rowNum}_10`] || ''}
                  onFocus={() => handleFocusRow(rowNum)}
                  onKeyDown={e => handleKeyDownRow(e, rowNum)}
                  onChange={e => handleInputChange(`${rowNum}_10`, e.target.value)}
                  placeholder="..."
                  className="w-full bg-transparent text-xs font-mono font-bold outline-none text-ink text-right"
                />
              </div>
            </div>
          ) : (
            <input
              type="text"
              value={displayVal}
              readOnly={isReadOnlyCell}
              placeholder={isReadOnlyCell ? "🔒 Автоматично изчислено" : "Попълнете стойност..."}
              onFocus={() => !isReadOnlyCell && handleFocusRow(rowNum)}
              onKeyDown={e => !isReadOnlyCell && handleKeyDownRow(e, rowNum)}
              onChange={e => handleInputChange(rowNum, e.target.value)}
              style={{ opacity: 1, WebkitTextFillColor: 'currentColor' }}
              className={`w-full h-9 px-3 py-1.5 rounded-lg border font-mono font-bold text-xs outline-none transition-all ${
                isReadOnlyCell
                  ? 'bg-indigo-500/10 border-indigo-500/20 text-indigo-300'
                  : 'bg-bg border-border focus:border-indigo-500 text-ink'
              }`}
            />
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className={
        embedded
          ? 'w-full bg-bg border border-border rounded-2xl flex flex-col font-sans text-ink shadow-xs overflow-hidden animate-in fade-in duration-150'
          : 'fixed inset-0 z-[999999] w-full h-[100dvh] max-h-[100dvh] bg-bg flex flex-col font-sans text-ink overflow-hidden animate-in fade-in duration-150'
      }
      onClick={e => e.stopPropagation()}
    >
      
      {/* Clean App Header Bar - Fully Responsive */}
      <div className="bg-bg-card border-b border-border px-3 sm:px-6 py-2 sm:py-2.5 flex flex-col gap-2 shrink-0 shadow-md">
        
        {/* Top Row: Title, Ticker, Primary Actions & Close Button (standalone modal mode only) */}
        {!embedded && (
        <div className="flex items-center justify-between gap-2 w-full">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 sm:p-2 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 shrink-0">
              <CheckSquare className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-black text-sm sm:text-base text-ink tracking-tight truncate">
                <span className="hidden sm:inline">Stock Valuation Checklist Table</span>
                <span className="sm:hidden">Check List</span>
              </h2>
            </div>
            {selectedTicker && (
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="font-mono font-extrabold text-[11px] sm:text-xs px-2 py-0.5 rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                  {selectedTicker}
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20 shadow-2xs" title="Всички въведени стойности и отметки се запазват автоматично при изход">
                  <Check className="w-3 h-3" />
                  Запазено
                </span>
              </div>
            )}
          </div>

          {/* Action Buttons: Add, Tools, Close */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Save to Table Button */}
            <button
              onClick={handleSaveToMainTable}
              className="h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs inline-flex items-center justify-center gap-1.5 transition-all shadow-md shadow-emerald-500/20 cursor-pointer select-none"
              title="Запази пресметнатата акция в Интерактивната Таблица на платформата"
            >
              <PlusCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">➕ Добави към Таблицата</span>
              <span className="sm:hidden">Запази</span>
            </button>

            {/* Tools Dropdown Button */}
            <div ref={toolsMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setIsToolsMenuOpen(!isToolsMenuOpen)}
                className={`h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl border font-sans text-xs font-extrabold uppercase transition-all duration-150 inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0 shadow-xs select-none ${
                  isToolsMenuOpen
                    ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                    : 'bg-card text-ink-muted hover:text-ink border-border hover:bg-card-hover hover:border-indigo-500/30'
                }`}
                title="Tools & Calculators"
              >
                <Wrench className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                <span className="hidden sm:inline">Tools</span>
                <ChevronDown className={`w-3 h-3 text-ink-faint transition-transform duration-200 shrink-0 ${isToolsMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {isToolsMenuOpen && (
                <div 
                  onMouseDown={(e) => e.stopPropagation()}
                  className="absolute right-0 top-full mt-2 w-64 bg-card border border-border rounded-xl shadow-2xl p-2 z-[1000001] flex flex-col gap-1 origin-top-right animate-in fade-in zoom-in-95 duration-100"
                >
                  <div className="px-2 py-1 border-b border-border/40 text-[10px] uppercase font-bold text-ink-faint">
                    🛠️ Tools & Calculators
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      setShowProfitCalculatorModal(true);
                    }}
                    className="w-full text-left flex items-center gap-2 px-3 py-2 text-xs font-bold text-ink hover:bg-stone-100 dark:hover:bg-stone-800 rounded-lg transition-colors cursor-pointer group"
                    title="Отвори Stock Profit Calculator"
                  >
                    <Calculator className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="flex-1">Stock Profit Calculator</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      setShowRoiCalculatorModal(true);
                    }}
                    className="w-full text-left flex items-center gap-2 px-3 py-2 text-xs font-bold text-ink hover:bg-stone-100 dark:hover:bg-stone-800 rounded-lg transition-colors cursor-pointer group"
                    title="Отвори CAGR Calculator (ROI)"
                  >
                    <Calculator className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="flex-1">CAGR Calculator (ROI)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      setShowInvestmentCalculatorModal(true);
                    }}
                    className="w-full text-left flex items-center gap-2 px-3 py-2 text-xs font-bold text-ink hover:bg-stone-100 dark:hover:bg-stone-800 rounded-lg transition-colors cursor-pointer group"
                    title="Отвори Сложна Лихва & Растеж"
                  >
                    <TrendingUp className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span className="flex-1">Сложна Лихва & Растеж</span>
                  </button>
                </div>
              )}
            </div>

            {/* Open in New Window & Close Buttons — modal mode only */}
            {!embedded && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const symParam = selectedTicker ? `?ticker=${encodeURIComponent(selectedTicker)}` : '';
                    window.open(`${window.location.origin}${window.location.pathname}#checklist${symParam}`, '_blank');
                  }}
                  className="h-8 sm:h-9 px-2.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 hover:text-indigo-300 font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer select-none shrink-0"
                  title="Отвори в самостоятелен прозорец"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Нов прозорец</span>
                </button>

                <button
                  onClick={handleCloseAndSave}
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-border bg-card/80 hover:bg-border/60 transition-colors text-ink-muted hover:text-ink cursor-pointer inline-flex items-center justify-center select-none shrink-0"
                  title="Запази и затвори (Save & Close)"
                >
                  <X className="w-4 h-4 sm:w-5 sm:h-5" />
                </button>
              </>
            )}
          </div>
        </div>
        )}

        {/* Bottom Row: Ticker Search Bar + View Mode Switcher + Secondary Actions */}
        <div className="flex items-center gap-2 w-full flex-wrap sm:flex-nowrap">
          {embedded && selectedTicker && (
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-mono font-extrabold text-xs px-2 py-1 rounded-lg bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                {selectedTicker}
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded-lg border border-emerald-500/20">
                <Check className="w-3 h-3" />
                Запазено
              </span>
            </div>
          )}
          {/* Ticker Search Bar with Instant Autocomplete */}
          <div 
            ref={searchDropdownRef}
            className="relative flex-1 min-w-[180px] flex items-center gap-2 bg-bg px-3 py-1.5 rounded-xl border border-border focus-within:border-indigo-500/50 transition-colors shadow-xs"
          >
            <Search className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <input
              type="text"
              value={tickerSearchQuery}
              placeholder="Търси по тикър (AAPL, NVDA...)"
              onChange={(e) => {
                const val = e.target.value;
                setTickerSearchQuery(val);
                setIsSearchDropdownOpen(true);
              }}
              onFocus={() => setIsSearchDropdownOpen(true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (filteredStocks.length > 0) {
                    const chosen = filteredStocks[0].ticker;
                    void handleSelectTicker(chosen);
                  } else if (tickerSearchQuery.trim()) {
                    void handleSelectTicker(tickerSearchQuery.trim().toUpperCase());
                  }
                  setIsSearchDropdownOpen(false);
                } else if (e.key === 'Escape') {
                  setIsSearchDropdownOpen(false);
                }
              }}
              className="w-full bg-transparent text-ink font-mono font-bold text-xs outline-none uppercase placeholder:normal-case placeholder:font-sans placeholder:text-ink-faint placeholder:font-medium"
            />

            {tickerSearchQuery && (
              <button
                type="button"
                onClick={() => {
                  setTickerSearchQuery('');
                  handleClearAll();
                }}
                className="p-0.5 rounded-md hover:bg-card-hover text-ink-faint hover:text-ink cursor-pointer transition-colors"
                title="Изчисти"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {isFetchingQuote && (
              <span className="text-[10px] text-indigo-400 font-bold animate-pulse flex items-center gap-1 shrink-0">
                <svg className="w-3 h-3 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
                </svg>
                Live…
              </span>
            )}

            {/* Dropdown Suggestions Menu */}
            {isSearchDropdownOpen && (
              <div 
                className="absolute left-0 top-full mt-2 w-full sm:w-80 max-w-[calc(100vw-2rem)] bg-card border border-border rounded-xl shadow-2xl p-1.5 z-[1000002] flex flex-col gap-0.5 max-h-72 overflow-y-auto origin-top-left animate-in fade-in zoom-in-95 duration-100 custom-scrollbar"
              >
                <div className="px-2 py-1 text-[10px] uppercase font-bold text-ink-faint border-b border-border/40 flex items-center justify-between">
                  <span>Търсене по тикър символ</span>
                  <span>{filteredStocks.length} намерени</span>
                </div>

                {filteredStocks.map(s => (
                  <button
                    key={s.ticker}
                    type="button"
                    onClick={() => {
                      void handleSelectTicker(s.ticker);
                      setIsSearchDropdownOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 text-xs flex items-center justify-between rounded-lg cursor-pointer transition-colors group ${
                      selectedTicker === s.ticker 
                        ? 'bg-indigo-500/15 text-indigo-300' 
                        : 'hover:bg-card-hover text-ink'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-black text-indigo-400 group-hover:text-indigo-300 text-xs bg-indigo-500/10 px-1.5 py-0.5 rounded border border-indigo-500/20 shrink-0">
                        {s.ticker}
                      </span>
                      <span className="text-ink font-semibold truncate text-[11px]">{s.companyName}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 ml-2">
                      {s.hasSavedChecklist && (
                        <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 rounded flex items-center gap-1">
                          <Check className="w-2.5 h-2.5" /> Попълнен
                        </span>
                      )}
                      {s.price ? (
                        <span className="text-ink-faint font-mono text-[11px]">${s.price.toFixed(2)}</span>
                      ) : null}
                    </div>
                  </button>
                ))}

                {filteredStocks.length === 0 && (
                  <div className="px-3 py-3 text-center text-xs text-ink-faint">
                    Няма намерен локален актив за &quot;{tickerSearchQuery}&quot;
                  </div>
                )}

                {tickerSearchQuery.trim() && !allAvailableStocks.some(s => s.ticker === tickerSearchQuery.trim().toUpperCase()) && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleSelectTicker(tickerSearchQuery.trim().toUpperCase());
                      setIsSearchDropdownOpen(false);
                    }}
                    className="w-full text-left px-2.5 py-2 text-xs flex items-center justify-between hover:bg-emerald-500/10 dark:hover:bg-emerald-500/20 rounded-lg cursor-pointer transition-colors border-t border-border/40 text-emerald-400 font-bold"
                  >
                    <div className="flex items-center gap-2">
                      <Search className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Зареди &quot;{tickerSearchQuery.trim().toUpperCase()}&quot; (SEC / Yahoo / Global)</span>
                    </div>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* View Mode Switcher [ 📱 Карти | 📊 Таблица ] (moved to bottom bar when embedded) */}
          {!embedded && (
            <div className="flex items-center bg-bg border border-border rounded-xl p-0.5 text-xs font-bold shrink-0 shadow-2xs">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`px-2.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                  viewMode === 'cards'
                    ? 'bg-indigo-600 text-white font-black shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
                title="Преглед като адаптивни мобилни карти (без скрити елементи)"
              >
                <span>📱</span>
                <span className="text-[11px]">Карти</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-2.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                  viewMode === 'table'
                    ? 'bg-indigo-600 text-white font-black shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
                title="Преглед като класическа електронна таблица"
              >
                <span>📊</span>
                <span className="text-[11px]">Таблица</span>
              </button>
            </div>
          )}

          {/* Secondary Quick Buttons */}
          <div className="flex items-center gap-1.5 shrink-0">
            {!embedded && (
              <button
                onClick={() => {
                  window.open(window.location.origin + window.location.pathname + '#checklist', '_blank');
                }}
                className="h-8 px-2.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 font-extrabold text-xs border border-indigo-500/20 inline-flex items-center justify-center gap-1 transition-all cursor-pointer select-none shadow-xs"
                title="Отвори в нов прозорец"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Нов прозорец</span>
              </button>
            )}

            {!showReturnsBar && (
              <button
                onClick={() => setShowReturnsBar(true)}
                className="h-8 px-2.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 font-extrabold text-xs border border-indigo-500/20 inline-flex items-center justify-center gap-1 transition-all cursor-pointer select-none shadow-xs"
                title="Покажи лентата за историческа доходност"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Доходност</span>
              </button>
            )}

            {!embedded && (
              <button
                onClick={() => {
                  const sym = selectedTicker || userInputs['2'];
                  if (window.confirm(`Сигурни ли сте, че искате да изчистите чек-листа${sym ? ` за ${sym}` : ''}?`)) {
                    handleClearAll(true);
                  }
                }}
                className="h-8 px-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 font-extrabold text-xs border border-red-500/20 inline-flex items-center justify-center gap-1 transition-all cursor-pointer select-none shadow-xs"
                title="Изчисти данните"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Изчисти</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Toast Notification Banner */}
      {savedSuccessMsg && (
        <div className={`px-4 sm:px-6 py-2 flex items-center justify-between text-xs font-bold shadow-md animate-in slide-in-from-top duration-200 text-white ${
          savedSuccessMsg.includes('отменени') ? 'bg-amber-600/95' : 'bg-emerald-500'
        }`}>
          <span className="flex items-center gap-2">
            {savedSuccessMsg.includes('отменени') ? (
              <RotateCcw className="w-4 h-4" />
            ) : (
              <Check className="w-4 h-4" />
            )}
            {savedSuccessMsg}
          </span>
          <button onClick={() => setSavedSuccessMsg(null)} className="opacity-80 hover:opacity-100 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Historical Returns Performance Bar */}
      {showReturnsBar && (
        <div className="bg-bg-card border-b border-border px-3 sm:px-6 py-2 flex items-center justify-between gap-3 text-xs shrink-0 shadow-xs overflow-x-auto touch-pan-x no-scrollbar">
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 text-indigo-400 font-extrabold text-[11px] uppercase tracking-wider bg-indigo-500/10 px-2 py-1 rounded-lg border border-indigo-500/20 shrink-0">
              <TrendingUp className="w-3.5 h-3.5" />
              <span className="whitespace-nowrap">Доходност / ROI:</span>
              <button
                type="button"
                onClick={() => {
                  const targetSym = selectedTicker || userInputs['2'] || (stock?.ticker ? stock.ticker.toUpperCase().trim() : '');
                  if (targetSym) {
                    clearReturnsCache(targetSym);
                    const curP = parseNum(userInputsRef.current['7']) || (targetSym.startsWith('GOOG') ? 318.6 : 0);
                    void loadReturnsForTicker(targetSym, curP > 0 ? curP : undefined);
                  }
                }}
                disabled={isLoadingReturns}
                className="p-0.5 rounded hover:bg-indigo-500/20 text-indigo-400 hover:text-indigo-300 transition-colors cursor-pointer ml-0.5"
                title="Презареди историческата доходност и изчисли ROI"
              >
                <RotateCcw className={`w-3 h-3 ${isLoadingReturns ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* 3 Year Return Card */}
            <div 
              onClick={() => {
                setSelectedRow(16);
                if (returnsData?.ret3y?.cagr != null) {
                  setUserInputs(prev => ({ ...prev, '16': `${returnsData.ret3y!.cagr! >= 0 ? '+' : ''}${returnsData.ret3y!.cagr!.toFixed(1)}%` }));
                  setCheckedRows(prev => ({ ...prev, 16: true }));
                }
                if (returnsData?.ret3y?.pastPrice && returnsData?.ret3y?.currentPrice) {
                  setRoiCalcInitial({
                    invested: returnsData.ret3y.pastPrice,
                    returned: returnsData.ret3y.currentPrice,
                    years: 3
                  });
                }
              }}
              className="flex items-center gap-1.5 bg-bg hover:bg-bg-hover hover:border-indigo-500/40 px-2.5 py-1.5 rounded-lg border border-border shrink-0 cursor-pointer transition-colors shadow-2xs group" 
              title={returnsData?.ret3y?.isFromInception ? `Възвръщаемост от IPO (${returnsData.ret3y.inceptionYears || ''} г.) и темп (CAGR)` : "3 Year Return: 3-годишна обща възвръщаемост (Total ROI) и средногодишен темп (CAGR/Годишен ROI). Кликнете за Ред 16."}
            >
              <span className="text-[11px] text-ink-faint font-bold group-hover:text-indigo-400 transition-colors whitespace-nowrap">3 Year Return:</span>
              {isLoadingReturns ? (
                <span className="text-xs font-mono text-ink-faint animate-pulse">...</span>
              ) : returnsData?.ret3y ? (
                <div className="flex items-center gap-1 font-mono text-xs font-extrabold">
                  <span className={returnsData.ret3y.returnPct >= 0 ? "text-emerald-400" : "text-rose-400"}>
                    {returnsData.ret3y.returnPct >= 0 ? '+' : ''}{returnsData.ret3y.returnPct.toFixed(1)}%
                  </span>
                  <span className="text-[10px] text-ink-faint font-semibold">ROI</span>
                  {returnsData.ret3y.isFromInception && (
                    <span className="text-[9px] uppercase px-1 py-0.5 rounded bg-amber-500/10 text-amber-400 font-bold border border-amber-500/20" title={`От листване (IPO ${returnsData.ret3y.inceptionYears ? returnsData.ret3y.inceptionYears + ' г.' : ''})`}>
                      IPO
                    </span>
                  )}
                  {returnsData.ret3y.cagr != null && (
                    <span className="text-[10px] text-ink-faint font-medium">
                      ({returnsData.ret3y.cagr >= 0 ? '+' : ''}{returnsData.ret3y.cagr.toFixed(1)}%/г)
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-xs font-mono text-ink-faint" title="Няма налични исторически данни">N/A</span>
              )}
            </div>

            {/* 5 Year Return Card */}
            <div 
              onClick={() => {
                setSelectedRow(17);
                if (returnsData?.ret5y?.cagr != null) {
                  setUserInputs(prev => ({ ...prev, '17': `${returnsData.ret5y!.cagr! >= 0 ? '+' : ''}${returnsData.ret5y!.cagr!.toFixed(1)}%` }));
                  setCheckedRows(prev => ({ ...prev, 17: true }));
                }
                if (returnsData?.ret5y?.pastPrice && returnsData?.ret5y?.currentPrice) {
                  setRoiCalcInitial({
                    invested: returnsData.ret5y.pastPrice,
                    returned: returnsData.ret5y.currentPrice,
                    years: 5
                  });
                }
              }}
              className="flex items-center gap-1.5 bg-bg hover:bg-bg-hover hover:border-indigo-500/40 px-2.5 py-1.5 rounded-lg border border-border shrink-0 cursor-pointer transition-colors shadow-2xs group" 
              title={returnsData?.ret5y?.isFromInception ? `Възвръщаемост от IPO (${returnsData.ret5y.inceptionYears || ''} г.) и темп (CAGR)` : "5 Year Return: 5-годишна обща възвръщаемост (Total ROI) и средногодишен темп (CAGR/Годишен ROI). Кликнете за Ред 17 (5y)."}
            >
              <span className="text-[11px] text-ink-faint font-bold group-hover:text-indigo-400 transition-colors whitespace-nowrap">5 Year Return:</span>
              {isLoadingReturns ? (
                <span className="text-xs font-mono text-ink-faint animate-pulse">...</span>
              ) : returnsData?.ret5y ? (
                <div className="flex items-center gap-1 font-mono text-xs font-extrabold">
                  <span className={returnsData.ret5y.returnPct >= 0 ? "text-emerald-400" : "text-rose-400"}>
                    {returnsData.ret5y.returnPct >= 0 ? '+' : ''}{returnsData.ret5y.returnPct.toFixed(1)}%
                  </span>
                  <span className="text-[10px] text-ink-faint font-semibold">ROI</span>
                  {returnsData.ret5y.isFromInception && (
                    <span className="text-[9px] uppercase px-1 py-0.5 rounded bg-amber-500/10 text-amber-400 font-bold border border-amber-500/20" title={`От листване (IPO ${returnsData.ret5y.inceptionYears ? returnsData.ret5y.inceptionYears + ' г.' : ''})`}>
                      IPO
                    </span>
                  )}
                  {returnsData.ret5y.cagr != null && (
                    <span className="text-[10px] text-ink-faint font-medium">
                      ({returnsData.ret5y.cagr >= 0 ? '+' : ''}{returnsData.ret5y.cagr.toFixed(1)}%/г)
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-xs font-mono text-ink-faint" title="Няма налични исторически данни">N/A</span>
              )}
            </div>

            {/* 10 Year Return Card */}
            <div 
              onClick={() => {
                setSelectedRow(17);
                if (returnsData?.ret10y?.cagr != null) {
                  setUserInputs(prev => ({ ...prev, '17_10': `${returnsData.ret10y!.cagr! >= 0 ? '+' : ''}${returnsData.ret10y!.cagr!.toFixed(1)}%` }));
                  setCheckedRows(prev => ({ ...prev, 17: true }));
                }
                if (returnsData?.ret10y?.pastPrice && returnsData?.ret10y?.currentPrice) {
                  setRoiCalcInitial({
                    invested: returnsData.ret10y.pastPrice,
                    returned: returnsData.ret10y.currentPrice,
                    years: 10
                  });
                }
              }}
              className="flex items-center gap-1.5 bg-bg hover:bg-bg-hover hover:border-indigo-500/40 px-2.5 py-1.5 rounded-lg border border-border shrink-0 cursor-pointer transition-colors shadow-2xs group" 
              title={returnsData?.ret10y?.isFromInception ? `Възвръщаемост от IPO (${returnsData.ret10y.inceptionYears || ''} г.) и темп (CAGR)` : "10 Year Return: 10-годишна обща възвръщаемост (Total ROI) и средногодишен темп (CAGR/Годишен ROI). Кликнете за Ред 17 (10y)."}
            >
              <span className="text-[11px] text-ink-faint font-bold group-hover:text-indigo-400 transition-colors whitespace-nowrap">10 Year Return:</span>
              {isLoadingReturns ? (
                <span className="text-xs font-mono text-ink-faint animate-pulse">...</span>
              ) : returnsData?.ret10y ? (
                <div className="flex items-center gap-1 font-mono text-xs font-extrabold">
                  <span className={returnsData.ret10y.returnPct >= 0 ? "text-emerald-400" : "text-rose-400"}>
                    {returnsData.ret10y.returnPct >= 0 ? '+' : ''}{returnsData.ret10y.returnPct.toFixed(1)}%
                  </span>
                  <span className="text-[10px] text-ink-faint font-semibold">ROI</span>
                  {returnsData.ret10y.isFromInception && (
                    <span className="text-[9px] uppercase px-1 py-0.5 rounded bg-amber-500/10 text-amber-400 font-bold border border-amber-500/20" title={`От листване (IPO ${returnsData.ret10y.inceptionYears ? returnsData.ret10y.inceptionYears + ' г.' : ''})`}>
                      IPO
                    </span>
                  )}
                  {returnsData.ret10y.cagr != null && (
                    <span className="text-[10px] text-ink-faint font-medium">
                      ({returnsData.ret10y.cagr >= 0 ? '+' : ''}{returnsData.ret10y.cagr.toFixed(1)}%/г)
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-xs font-mono text-ink-faint" title="Няма налични исторически данни">N/A</span>
              )}
            </div>
          </div>

          {/* Custom Period: 1, 3, 6, 12, 24, 36, 48, 60, 72, 120, 144 Months & ROI Calculator */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Quick Open ROI Calculator */}
            <button
              type="button"
              onClick={() => {
                const currentP = selectedCustomReturn?.currentPrice || returnsData?.currentPrice || parseNum(userInputsRef.current['7']) || (selectedTicker?.startsWith('GOOG') ? 318.6 : 100);
                if (selectedCustomReturn?.pastPrice) {
                  setRoiCalcInitial({
                    invested: selectedCustomReturn.pastPrice,
                    returned: selectedCustomReturn.currentPrice || currentP,
                    years: Number((selectedCustomReturn.months / 12).toFixed(2))
                  });
                } else if (returnsData?.ret3y?.pastPrice) {
                  setRoiCalcInitial({
                    invested: returnsData.ret3y.pastPrice,
                    returned: returnsData.ret3y.currentPrice || currentP,
                    years: 3
                  });
                } else if (returnsData?.ret5y?.pastPrice) {
                  setRoiCalcInitial({
                    invested: returnsData.ret5y.pastPrice,
                    returned: returnsData.ret5y.currentPrice || currentP,
                    years: 5
                  });
                }
                setShowRoiCalculatorModal(true);
              }}
              className="flex items-center gap-1 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-2 py-1 rounded-lg transition-colors cursor-pointer font-bold text-[11px] shrink-0"
              title="Отвори детайлния ROI калкулатор за избрания период"
            >
              <Calculator className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">ROI Калкулатор</span>
            </button>

            <div className="flex items-center gap-1.5 bg-bg px-2.5 py-1 rounded-lg border border-border shrink-0">
              <label className="text-[11px] font-bold text-ink-faint uppercase flex items-center gap-1">
                <Clock className="w-3 h-3 text-indigo-400" />
                <span className="hidden sm:inline">Период:</span>
              </label>
              <select
                value={customPeriodMonths}
                onChange={e => setCustomPeriodMonths(Number(e.target.value))}
                className="bg-transparent text-ink font-mono font-bold text-xs outline-none cursor-pointer"
              >
                {AVAILABLE_RETURN_MONTHS.map(m => (
                  <option key={m.months} value={m.months} className="bg-bg-card text-ink">
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Custom Result Badge */}
            {isLoadingReturns ? (
              <span className="text-xs font-mono text-ink-faint animate-pulse px-2 py-1 shrink-0">Изчисляване...</span>
            ) : selectedCustomReturn ? (
              <div 
                onClick={() => {
                  if (selectedCustomReturn.cagr != null) {
                    if (customPeriodMonths >= 60) {
                      setSelectedRow(17);
                      if (customPeriodMonths >= 120) {
                        setUserInputs(prev => ({ ...prev, '17_10': `${selectedCustomReturn.cagr! >= 0 ? '+' : ''}${selectedCustomReturn.cagr!.toFixed(1)}%` }));
                      } else {
                        setUserInputs(prev => ({ ...prev, '17': `${selectedCustomReturn.cagr! >= 0 ? '+' : ''}${selectedCustomReturn.cagr!.toFixed(1)}%` }));
                      }
                      setCheckedRows(prev => ({ ...prev, 17: true }));
                    } else {
                      setSelectedRow(16);
                      setUserInputs(prev => ({ ...prev, '16': `${selectedCustomReturn.cagr! >= 0 ? '+' : ''}${selectedCustomReturn.cagr!.toFixed(1)}%` }));
                      setCheckedRows(prev => ({ ...prev, 16: true }));
                    }
                  }
                  if (selectedCustomReturn.pastPrice && (selectedCustomReturn.currentPrice || parseNum(userInputsRef.current['7']))) {
                    setRoiCalcInitial({
                      invested: selectedCustomReturn.pastPrice,
                      returned: selectedCustomReturn.currentPrice || parseNum(userInputsRef.current['7']) || 100,
                      years: Number((selectedCustomReturn.months / 12).toFixed(2))
                    });
                  }
                }}
                className="flex items-center gap-1.5 bg-bg hover:bg-bg-hover hover:border-indigo-500/40 px-2.5 py-1 rounded-lg border border-border shrink-0 cursor-pointer transition-colors"
                title={`Минала цена: ${selectedCustomReturn.pastPrice} | Текуща цена: ${selectedCustomReturn.currentPrice} | Кликнете за прилагане в ${customPeriodMonths >= 60 ? 'Ред 17' : 'Ред 16'} и ROI Калкулатора`}
              >
                <span className={`font-mono text-xs font-extrabold ${selectedCustomReturn.returnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {selectedCustomReturn.returnPct >= 0 ? '+' : ''}{selectedCustomReturn.returnPct.toFixed(2)}%
                </span>
                <span className="text-[10px] text-ink-faint font-semibold">ROI</span>
                {selectedCustomReturn.isFromInception && (
                  <span className="text-[9px] uppercase px-1 py-0.5 rounded bg-amber-500/10 text-amber-400 font-bold border border-amber-500/20" title={`От листване (IPO ${selectedCustomReturn.inceptionYears ? selectedCustomReturn.inceptionYears + ' г.' : ''})`}>
                    IPO
                  </span>
                )}
                {selectedCustomReturn.cagr != null && (
                  <span className="text-[11px] font-mono text-ink-muted">
                    CAGR: <strong className={selectedCustomReturn.cagr >= 0 ? 'text-emerald-400' : 'text-rose-400'}>{selectedCustomReturn.cagr >= 0 ? '+' : ''}{selectedCustomReturn.cagr.toFixed(2)}%/г</strong>
                  </span>
                )}
              </div>
            ) : (
              <span className="text-xs font-mono text-ink-faint px-2 py-1 shrink-0">N/A</span>
            )}

            {/* Quick Hide Button */}
            <button
              type="button"
              onClick={() => setShowReturnsBar(false)}
              className="w-6 h-6 rounded-md hover:bg-border/60 text-ink-faint hover:text-ink transition-colors inline-flex items-center justify-center cursor-pointer ml-1 shrink-0"
              title="Скрий лентата за доходност"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Progress & Quick Actions Bar */}
      <div className="bg-bg-card/60 border-b border-border/80 px-3 sm:px-6 py-2 flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-xs shrink-0">
        
        {/* Audit Checklist Status */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-extrabold text-ink whitespace-nowrap">Анализ на Компанията</span>
          {selectedTicker && (
            <span className="text-xs font-mono font-extrabold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 shrink-0">
              {selectedTicker.toUpperCase()}
            </span>
          )}
          {selectedRow && (
            <span className="text-xs font-extrabold px-2 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 flex items-center gap-1 truncate max-w-[240px] sm:max-w-none">
              📍 #{selectedRow}: {EXACT_SHEET_ROWS.find(r => r.rowNum === selectedRow)?.label}
            </span>
          )}
        </div>

        {/* Live Audit Checklist Progress & Signals Summary */}
        <div className="flex items-center gap-2 shrink-0 overflow-x-auto touch-pan-x no-scrollbar pb-0.5">
          <div className="flex items-center gap-1.5 bg-bg px-2.5 py-1 rounded-lg border border-border text-xs font-mono shrink-0" title="Реално време сигнали">
            <span className="text-emerald-400 font-extrabold flex items-center gap-1">🟢 {flagsSummary.green}</span>
            <span className="text-amber-400 font-extrabold flex items-center gap-1">🟡 {flagsSummary.yellow}</span>
            <span className="text-rose-400 font-extrabold flex items-center gap-1">🔴 {flagsSummary.red}</span>
          </div>

          <button
            type="button"
            onClick={handleAutoCheckGreen}
            className="h-7 sm:h-8 px-2.5 sm:px-3 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 font-bold text-xs border border-emerald-500/20 inline-flex items-center justify-center gap-1 transition-all cursor-pointer shadow-xs whitespace-nowrap shrink-0 select-none"
            title="Автоматично отметни всички зелени показатели"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>Зелени</span>
          </button>

          <button
            type="button"
            onClick={handleAutoCheckFilled}
            className="h-7 sm:h-8 px-2.5 sm:px-3 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 font-bold text-xs border border-indigo-500/20 inline-flex items-center justify-center gap-1 transition-all cursor-pointer shadow-xs whitespace-nowrap shrink-0 select-none"
            title="Автоматично отметни всички редове с въведени или изчислени стойности"
          >
            <Check className="w-3.5 h-3.5 text-indigo-400" />
            <span>Попълнени</span>
          </button>

          <button
            type="button"
            onClick={handleToggleAllRows}
            className={`h-7 sm:h-8 px-2.5 sm:px-3 rounded-lg font-bold text-xs border inline-flex items-center justify-center gap-1 transition-all cursor-pointer shadow-xs whitespace-nowrap shrink-0 select-none ${
              isAllChecked
                ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 border-amber-500/30'
                : 'bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border-indigo-500/30'
            }`}
            title={isAllChecked ? "Премахни всички отметки" : "Отметни всички 51 реда в таблицата"}
          >
            {isAllChecked ? (
              <>
                <Square className="w-3.5 h-3.5" />
                <span>Изчисти</span>
              </>
            ) : (
              <>
                <CheckSquare className="w-3.5 h-3.5" />
                <span>Всички</span>
              </>
            )}
          </button>

          <div className="flex items-center gap-2 bg-bg px-2.5 py-1 rounded-lg border border-border shrink-0">
            <span className="text-[11px] font-bold text-ink-muted">Прогрес:</span>
            <div className="w-16 sm:w-24 bg-border/60 rounded-full h-2 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  progressPercent === 100 ? 'bg-emerald-400' : 'bg-emerald-500'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <span className={`font-mono font-bold text-xs ${
              progressPercent === 100 ? 'text-emerald-300' : 'text-emerald-400'
            }`}>
              {progressPercent}%
            </span>
            <span className="text-[10px] text-ink-faint font-mono font-semibold">
              ({totalAudited}/{totalCheckableRows})
            </span>
          </div>
        </div>
      </div>

      {/* Main Checklist Content Area */}
      <div className="flex-1 overflow-auto p-2 sm:p-4 md:p-6 bg-bg pb-safe">
        {viewMode === 'cards' ? (
          /* Cards View: Perfectly optimized for Mobile & Touch screens - Nothing is hidden! */
          <div className="max-w-4xl mx-auto space-y-4">
            {CHECKLIST_SECTIONS.map(section => {
              const sectionChecked = section.rows.filter(r => checkedRows[r]).length;
              const isSectionComplete = sectionChecked === section.rows.length;
              return (
                <div key={section.id} className="bg-bg-card rounded-2xl border border-border p-3 sm:p-4 space-y-3 shadow-md">
                  <div className="bg-indigo-500/10 border border-indigo-500/20 rounded-xl p-2.5 sm:p-3 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => handleToggleSection(section.rows)}
                      className="hover:opacity-80 transition-opacity cursor-pointer inline-flex items-center gap-2 text-left"
                      title={isSectionComplete ? "Премахни отметките за тази секция" : "Отметни цялата секция"}
                    >
                      {isSectionComplete ? (
                        <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : sectionChecked > 0 ? (
                        <div className="w-4 h-4 rounded-xs border-2 border-indigo-400 flex items-center justify-center bg-indigo-500/20 shrink-0">
                          <div className="w-1.5 h-1.5 bg-indigo-400 rounded-xs" />
                        </div>
                      ) : (
                        <Square className="w-4 h-4 text-indigo-400/60 shrink-0" />
                      )}
                      <span className="text-xs font-extrabold text-indigo-400 uppercase tracking-wide">
                        {section.title}
                      </span>
                    </button>
                    <span className={`text-[11px] font-mono px-2 py-0.5 rounded-md border font-bold shrink-0 ${
                      isSectionComplete
                        ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                        : 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30'
                    }`}>
                      {sectionChecked} / {section.rows.length}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {section.rows.map(r => renderRowCard(r))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Table View: Full Spreadsheet Table with Horizontal Scroll */
          <div className="max-w-6xl mx-auto bg-bg-card rounded-2xl border border-border shadow-xl overflow-hidden">
            <div className="overflow-x-auto touch-pan-x no-scrollbar">
              <table className="min-w-[680px] w-full border-collapse text-left">
                <thead>
                  <tr className="bg-border/40 text-ink-muted text-xs font-bold uppercase tracking-wider border-b border-border">
                    <th className="py-3 px-3 text-center w-12 border-r border-border/40">#</th>
                    <th className="py-3 px-3 text-center w-10 border-r border-border/40">
                      <button
                        type="button"
                        onClick={handleToggleAllRows}
                        className="w-7 h-7 rounded-lg hover:bg-indigo-500/20 transition-colors cursor-pointer inline-flex items-center justify-center text-ink-muted hover:text-indigo-400"
                        title={isAllChecked ? "Премахни всички отметки" : "Отметни цялата таблица (100%)"}
                      >
                        {isAllChecked ? (
                          <CheckSquare className="w-4 h-4 text-emerald-400" />
                        ) : isPartiallyChecked ? (
                          <div className="w-3.5 h-3.5 rounded-xs border-2 border-indigo-400 flex items-center justify-center bg-indigo-500/20">
                            <div className="w-1.5 h-1.5 bg-indigo-400 rounded-xs" />
                          </div>
                        ) : (
                          <Square className="w-4 h-4 text-ink-faint" />
                        )}
                      </button>
                    </th>
                    <th className="py-3 px-4 border-r border-border/40">Показател (Financial Metric)</th>
                    <th className="py-3 px-4 text-right border-r border-border/40">Стойност (Value / Input)</th>
                    <th className="py-3 px-2 text-center w-12">Инфо</th>
                  </tr>
                </thead>
                <tbody>
                  {CHECKLIST_SECTIONS.map(section => {
                    const sectionChecked = section.rows.filter(r => checkedRows[r]).length;
                    const isSectionComplete = sectionChecked === section.rows.length;
                    return (
                      <React.Fragment key={section.id}>
                        <tr className="bg-indigo-500/10 border-y border-indigo-500/20">
                          <td colSpan={5} className="py-2 px-4 text-xs font-extrabold text-indigo-400 uppercase tracking-wider">
                            <div className="flex items-center justify-between">
                              <button
                                type="button"
                                onClick={() => handleToggleSection(section.rows)}
                                className="hover:opacity-80 transition-opacity cursor-pointer inline-flex items-center gap-1.5 text-left"
                                title={isSectionComplete ? "Премахни отметките за тази секция" : "Отметни цялата секция"}
                              >
                                {isSectionComplete ? (
                                  <CheckSquare className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                ) : sectionChecked > 0 ? (
                                  <div className="w-3.5 h-3.5 rounded-xs border-2 border-indigo-400 flex items-center justify-center bg-indigo-500/20 shrink-0">
                                    <div className="w-1.5 h-1.5 bg-indigo-400 rounded-xs" />
                                  </div>
                                ) : (
                                  <Square className="w-3.5 h-3.5 text-indigo-400/60 shrink-0" />
                                )}
                                <span>{section.title}</span>
                              </button>
                              <span className={`text-[11px] font-mono px-2 py-0.5 rounded-md border font-bold ${
                                isSectionComplete
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30'
                              }`}>
                                {sectionChecked} / {section.rows.length}
                              </span>
                            </div>
                          </td>
                        </tr>
                        {section.rows.map(r => renderRowItem(r))}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Info Popover Modal for (i) Button */}
      {activeInfoModalRow && (
        <div className="fixed inset-0 z-[1000005] flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-150" onClick={() => setActiveInfoModalRow(null)}>
          <div className="relative w-full max-w-md max-h-[85vh] overflow-y-auto custom-scrollbar bg-bg-card border border-border/80 rounded-2xl shadow-2xl p-4 sm:p-5 space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                  <Info className="w-4 h-4" />
                </div>
                <h3 className="font-extrabold text-sm text-ink">{activeInfoModalRow.label}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveInfoModalRow(null)}
                className="w-8 h-8 rounded-xl border border-border hover:bg-border/60 text-ink-faint hover:text-ink cursor-pointer inline-flex items-center justify-center transition-colors select-none"
                title="Затвори"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Formula */}
            {activeInfoModalRow.formulaStr && (
              <div className="space-y-1">
                <span className="text-[10px] uppercase font-bold text-ink-faint tracking-wider">📐 Точна Формула:</span>
                <div className="font-mono text-xs font-bold text-emerald-400 bg-emerald-500/10 p-2.5 rounded-xl border border-emerald-500/20">
                  {activeInfoModalRow.formulaStr}
                </div>
              </div>
            )}

            {/* Flag Rules */}
            {activeInfoModalRow.flagRules && (
              <div className="space-y-1">
                <span className="text-[10px] uppercase font-bold text-ink-faint tracking-wider">🚦 Граници за оцветяване:</span>
                <div className="grid grid-cols-3 gap-2 font-mono text-xs font-bold text-center">
                  <div className="bg-emerald-500/10 text-emerald-400 p-2 rounded-xl border border-emerald-500/20">
                    🟢 {activeInfoModalRow.flagRules.green}
                  </div>
                  <div className="bg-amber-500/10 text-amber-400 p-2 rounded-xl border border-amber-500/20">
                    🟡 {activeInfoModalRow.flagRules.yellow}
                  </div>
                  <div className="bg-rose-500/10 text-rose-400 p-2 rounded-xl border border-rose-500/20">
                    🔴 {activeInfoModalRow.flagRules.red}
                  </div>
                </div>
              </div>
            )}

            {/* Specialized P/E Ratio Dropdown Guide */}
            {activeInfoModalRow.rowNum === 10 && (
              <div className="space-y-1">
                <span className="text-[10px] uppercase font-bold text-indigo-400 tracking-wider">🎯 Бутон за бърз избор (Ниско / Средно / Високо):</span>
                <div className="bg-indigo-500/10 border border-indigo-500/20 rounded-xl p-3 text-xs space-y-2 text-ink-muted">
                  <div className="flex items-start gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0 mt-1" />
                    <div>
                      <span className="font-bold text-emerald-400">Ниско (≤ 15):</span>
                      <span className="ml-1 text-ink">Изгодна, подценена акция. Инвестирате за реална стойност на добра цена.</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0 mt-1" />
                    <div>
                      <span className="font-bold text-amber-400">Средно (15 – 25):</span>
                      <span className="ml-1 text-ink">Умерена, балансирана и справедлива оценка за стабилни растящи компании.</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-400 shrink-0 mt-1" />
                    <div>
                      <span className="font-bold text-rose-400">Високо (&gt; 25):</span>
                      <span className="ml-1 text-ink">Скъпа оценка. Пазарът очаква огромен бъдещ растеж или има спекулативна надценка.</span>
                    </div>
                  </div>
                  <div className="text-[11px] text-ink-faint pt-1.5 border-t border-border/40">
                    💡 <em>Можете да изберете нивото директно от бутона с падащо меню до полето, или да въведете число и системата автоматично ще го определи.</em>
                  </div>
                </div>
              </div>
            )}

            {/* Specialized Dividend / Yield Guide */}
            {activeInfoModalRow.rowNum === 12 && (
              <div className="space-y-1">
                <span className="text-[10px] uppercase font-bold text-indigo-400 tracking-wider">💡 Формула & Автоматично Изчисление:</span>
                <div className="bg-indigo-500/10 border border-indigo-500/20 rounded-xl p-3 text-xs space-y-2 text-ink-muted">
                  <div className="text-ink">
                    <span className="font-bold text-emerald-400">Dividend Yield = </span>
                    <span className="font-mono">(Annual Dividends Per Share / Stock Price) × 100%</span>
                  </div>
                  <div className="text-[11px] text-ink-faint pt-1.5 border-t border-border/40 space-y-1">
                    <p>• Когато попълните годишния дивидент в полето <strong>Dividend ($)</strong>, доходността в <strong>Yield (%)</strong> се пресмята мигновено на база цената на акцията (ред 7).</p>
                    <p>• При промяна на цената на акцията (ред 7), доходността се преизчислява автоматично.</p>
                  </div>
                </div>
              </div>
            )}

            {/* Note */}
            {activeInfoModalRow.note && (
              <div className="space-y-1">
                <span className="text-[10px] uppercase font-bold text-ink-faint tracking-wider">💡 Бележка & Разяснения:</span>
                <p className="text-xs text-ink-muted leading-relaxed bg-bg/50 p-3 rounded-xl border border-border/30 whitespace-pre-line">
                  {activeInfoModalRow.note}
                </p>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setActiveInfoModalRow(null)}
                className="h-9 px-5 bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs rounded-xl shadow-md shadow-indigo-500/20 cursor-pointer inline-flex items-center justify-center transition-all hover:scale-102 active:scale-98 select-none"
              >
                Разбрах
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1. Stock Profit Calculator Modal */}
      <ProfitCalculatorModal
        isOpen={showProfitCalculatorModal}
        onClose={() => setShowProfitCalculatorModal(false)}
        stocks={stocks}
        baseCurrency={baseCurrency}
        initialTicker={selectedTicker}
      />

      {/* 2. ROI Calculator Modal */}
      <RoiCalculatorModal
        isOpen={showRoiCalculatorModal}
        onClose={() => setShowRoiCalculatorModal(false)}
        baseCurrency={baseCurrency}
        initialInvested={roiCalcInitial.invested}
        initialReturned={roiCalcInitial.returned}
        initialYears={roiCalcInitial.years}
      />

      {/* 3. Compound Interest & Investment Calculator Modal */}
      <InvestmentCalculatorModal
        isOpen={showInvestmentCalculatorModal}
        onClose={() => setShowInvestmentCalculatorModal(false)}
        baseCurrency={baseCurrency}
      />
    </div>
  );
}
