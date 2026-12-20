export interface MetricTooltipEntry {
  title: string;
  description: string;
  formula?: string;
  note?: string;
}

/**
 * Complete dictionary of financial metric explanations and exact formulas
 * for the Statistics dashboard (and shared financial views).
 */
export const STATISTICS_TOOLTIPS: Record<string, MetricTooltipEntry> = {
  // ─── 1. Total Valuation ───
  'Market Cap': {
    title: 'Market Cap (Пазарна капитализация)',
    description:
      'Общата пазарна стойност на всички издадени акции на компанията. Показва размера на компанията според текущата цена на борсата.',
    formula: 'Market Cap = Share Price × Shares Outstanding',
  },
  'Enterprise Value': {
    title: 'Enterprise Value (Стойност на предприятието)',
    description:
      'Измерва пълната стойност на компанията — пазарната капитализация, коригирана с общия дълг и наличните парични средства и краткосрочни инвестиции. Представлява теоретичната цена за придобиване на целия бизнес.',
    formula: 'Enterprise Value = Market Cap + Total Debt - Cash & Equivalents - Short-Term Investments',
  },

  // ─── 2. Important Dates ───
  'Earnings Date': {
    title: 'Earnings Date (Дата на финансов отчет)',
    description:
      'Очакваната или потвърдена дата, на която компанията ще публикува следващия си тримесечен или годишен финансов отчет.',
  },
  'Ex-Dividend Date': {
    title: 'Ex-Dividend Date (Екс-дивидент дата)',
    description:
      'Първият борсов ден, на който акцията се търгува без право на предстоящия дивидент. За да получите дивидента, трябва да притежавате акцията преди тази дата.',
  },

  // ─── 3. Share Statistics ───
  'Current Share Class': {
    title: 'Current Share Class (Клас акции)',
    description:
      'Броят акции от текущия търгуван клас акции (при компании с множество класове акции, напр. Class A / Class B).',
  },
  'Shares Outstanding': {
    title: 'Shares Outstanding (Акции в обращение)',
    description:
      'Общият брой издадени акции на компанията, държани от всички акционери — институционални инвеститори, инсайдери и индивидуални инвеститори.',
  },
  'Shares Change (YoY)': {
    title: 'Shares Change (YoY)',
    description:
      'Процентната промяна в броя на акциите в обращение спрямо същия период на предходната година. Отрицателната стойност показва обратно изкупуване (buybacks), а положителната — разводняване (dilution).',
    formula: 'Shares Change (YoY) = (Current Shares - Prior Year Shares) / Prior Year Shares',
  },
  'Shares Change (QoQ)': {
    title: 'Shares Change (QoQ)',
    description:
      'Процентната промяна в броя на акциите в обращение спрямо предходното тримесечие.',
    formula: 'Shares Change (QoQ) = (Current Shares - Prior Quarter Shares) / Prior Quarter Shares',
  },
  'Owned by Insiders (%)': {
    title: 'Owned by Insiders (%)',
    description:
      'Делът от акциите на компанията, притежаван от мениджъри, директори и основатели. Високият инсайдерски дял често синхронизира интересите на ръководството с тези на акционерите.',
  },
  'Owned by Institutions (%)': {
    title: 'Owned by Institutions (%)',
    description:
      'Процентът от акциите в обращение, държан от големи институционални инвеститори — пенсионни фондове, взаимни фондове, ETF-и и хедж фондове.',
  },
  'Float': {
    title: 'Float (Свободно търгувани акции)',
    description:
      'Броят акции, които реално са достъпни за свободна търговия на борсата (след приспадане на ограничените и инсайдерските акции).',
    formula: 'Float = Shares Outstanding - Restricted & Closely Held Shares',
  },

  // ─── 4. Valuation Ratios ───
  'PE Ratio': {
    title: 'PE Ratio (Цена / Печалба)',
    description:
      'Съотношението между текущата цена на акцията и нетната печалба на акция за последните 12 месеца (TTM). Показва колко долара/евро плащат инвеститорите за 1 единица годишна печалба.',
    formula: 'PE Ratio = Share Price / EPS (TTM)  =  Market Cap / Net Income (TTM)',
  },
  'Forward PE': {
    title: 'Forward PE (Прогнозно P/E)',
    description:
      'Съотношението на текущата цена на акцията към прогнозната печалба на акция (EPS) за следващите 12 месеца според консенсуса на анализаторите.',
    formula: 'Forward PE = Share Price / Forward EPS (NTM)',
  },
  'PS Ratio': {
    title: 'PS Ratio (Цена / Продажби)',
    description:
      'Сравнява пазарната капитализация на компанията с общите ѝ приходи за последните 12 месеца. Особено полезно за бързорастящи компании с ниска или временна отрицателна печалба.',
    formula: 'PS Ratio = Market Cap / Revenue (TTM)',
  },
  'Forward PS': {
    title: 'Forward PS (Прогнозно P/S)',
    description:
      'Съотношението между текущата пазарна капитализация и очакваните приходи на компанията за следващите 12 месеца.',
    formula: 'Forward PS = Market Cap / Forward Revenue (NTM)',
  },
  'PB Ratio': {
    title: 'PB Ratio (Цена / Балансова стойност)',
    description:
      'Сравнява пазарната цена на акцията със счетоводната (балансовата) стойност на собствения капитал на акция. Ключов показател за банки, застрахователи и капиталоемки компании.',
    formula: 'PB Ratio = Share Price / Book Value Per Share  =  Market Cap / Shareholders Equity',
  },
  'P/TBV Ratio': {
    title: 'P/TBV Ratio (Цена / Материална балансова стойност)',
    description:
      'Сравнява пазарната капитализация с материалната балансова стойност (собствен капитал минус гудуил и нематериални активи).',
    formula: 'P/TBV = Market Cap / (Shareholders Equity - Goodwill - Intangible Assets)',
  },
  'P/FCF Ratio': {
    title: 'P/FCF Ratio (Цена / Свободен паричен поток)',
    description:
      'Измерва колко пъти свободния паричен поток (Free Cash Flow) струва компанията. Много стойностни инвеститори го предпочитат пред P/E, защото паричният поток е по-труден за манипулиране.',
    formula: 'P/FCF Ratio = Market Cap / Free Cash Flow (TTM)',
  },
  'P/OCF Ratio': {
    title: 'P/OCF Ratio (Цена / Оперативен паричен поток)',
    description:
      'Съотношението между пазарната капитализация и оперативния паричен поток за последните 12 месеца (преди капиталовите разходи CapEx).',
    formula: 'P/OCF Ratio = Market Cap / Operating Cash Flow (TTM)',
  },
  'PEG Ratio': {
    title: 'PEG Ratio (P/E към растежа на печалбата)',
    description:
      'Коригира коефициента P/E спрямо очаквания темп на растеж на печалбата. Стойности около или под 1.0 традиционно се считат за разумна цена спрямо растежа.',
    formula: 'PEG Ratio = PE Ratio / Expected Annual EPS Growth Rate (%)',
  },

  // ─── 5. Enterprise Valuation ───
  'EV / Earnings': {
    title: 'EV / Earnings',
    description:
      'Съотношението между стойността на предприятието (Enterprise Value) и нетната печалба за последните 12 месеца. Подобно на P/E, но отчита дълга и наличния кеш.',
    formula: 'EV / Earnings = Enterprise Value / Net Income (TTM)',
  },
  'EV / Sales': {
    title: 'EV / Sales (EV / Приходи)',
    description:
      'Сравнява пълната стойност на предприятието с годишните приходи. По-прецизна алтернатива на P/S при сравняване на компании с различна дългова структура.',
    formula: 'EV / Sales = Enterprise Value / Revenue (TTM)',
  },
  'EV / EBITDA': {
    title: 'EV / EBITDA',
    description:
      'Един от най-използваните институционални мултипликатори за оценка. Измерва стойността на бизнеса спрямо оперативната печалба преди лихви, данъци и амортизации.',
    formula: 'EV / EBITDA = Enterprise Value / EBITDA (TTM)',
  },
  'EV / EBIT': {
    title: 'EV / EBIT',
    description:
      'Сравнява стойността на предприятието с оперативната печалба (EBIT). Отчита реалното износване на активите (амортизациите), за разлика от EV/EBITDA.',
    formula: 'EV / EBIT = Enterprise Value / EBIT (TTM)',
  },
  'EV / FCF': {
    title: 'EV / FCF',
    description:
      'Съотношението между стойността на предприятието и свободния паричен поток за последните 12 месеца. По-ниска стойност подсказва по-атрактивна оценка спрямо реалния генериран кеш.',
    formula: 'EV / FCF = Enterprise Value / Free Cash Flow (TTM)',
  },

  // ─── 6. Financial Position ───
  'Current Ratio': {
    title: 'Current Ratio (Коефициент на текуща ликвидност)',
    description:
      'Измерва способността на компанията да покрива краткосрочните си задължения (до 1 година) с краткосрочните си активи. Стойност над 1.0 показва стабилна ликвидност.',
    formula: 'Current Ratio = Current Assets / Current Liabilities',
  },
  'Quick Ratio': {
    title: 'Quick Ratio (Бърза ликвидност)',
    description:
      'По-строг тест за краткосрочна ликвидност от Current Ratio, тъй като изключва материалните запаси (инвентара) и разчита само на най-ликвидните активи.',
    formula: 'Quick Ratio = (Cash & Equivalents + Short-Term Investments + Receivables) / Current Liabilities',
  },
  'Debt / Equity': {
    title: 'Debt / Equity (Дълг / Собствен капитал)',
    description:
      'Показва степента на финансов ливъридж — колко дълг използва компанията спрямо собствения капитал на акционерите.',
    formula: 'Debt / Equity = Total Debt / Shareholders Equity',
  },
  'Debt / EBITDA': {
    title: 'Debt / EBITDA',
    description:
      'Измерва колко години оперативна печалба (EBITDA) биха били нужни за пълното погасяване на общия дълг. Стойности под 3.0 обикновено се считат за комфортни.',
    formula: 'Debt / EBITDA = Total Debt / EBITDA (TTM)',
  },
  'Debt / FCF': {
    title: 'Debt / FCF',
    description:
      'Показва за колко години компанията би могла да изплати целия си дълг, ако насочи 100% от свободния си паричен поток към погасяване.',
    formula: 'Debt / FCF = Total Debt / Free Cash Flow (TTM)',
  },
  'Interest Coverage': {
    title: 'Interest Coverage (Покритие на лихвите)',
    description:
      'Измерва колко пъти оперативната печалба (EBIT) покрива годишните разходи за лихви по дълга. По-високата стойност означава по-нисък кредитен риск.',
    formula: 'Interest Coverage = Operating Income (EBIT) / Interest Expense',
  },

  // ─── 7. Financial Efficiency ───
  'Return on Equity (ROE)': {
    title: 'Return on Equity (ROE)',
    description:
      'Възвръщаемост на собствения капитал — показва колко ефективно компанията генерира нетна печалба от капитала на акционерите.',
    formula: 'ROE = Net Income (TTM) / Average Shareholders Equity',
  },
  'Return on Assets (ROA)': {
    title: 'Return on Assets (ROA)',
    description:
      'Възвръщаемост на активите — измерва колко нетна печалба генерира компанията спрямо всички свои активи.',
    formula: 'ROA = Net Income (TTM) / Average Total Assets',
  },
  'Return on Invested Capital (ROIC)': {
    title: 'Return on Invested Capital (ROIC)',
    description:
      'Възвръщаемост на инвестирания капитал — златен стандарт за качество на бизнеса. Когато ROIC трайно надвишава WACC, компанията създава устойчива стойност.',
    formula: 'ROIC = NOPAT / Invested Capital  =  EBIT × (1 - Tax Rate) / (Total Debt + Equity - Cash)',
  },
  'Return on Capital Employed (ROCE)': {
    title: 'Return on Capital Employed (ROCE)',
    description:
      'Измерва оперативната рентабилност спрямо дългосрочния капитал, вложен в бизнеса (общи активи минус краткосрочни задължения).',
    formula: 'ROCE = EBIT / (Total Assets - Current Liabilities)',
  },
  'Weighted Average Cost of Capital (WACC)': {
    title: 'Weighted Average Cost of Capital (WACC)',
    description:
      'Среднопретеглената цена на капитала (собствен капитал + дълг). Представлява минималната възвръщаемост, която бизнесът трябва да постига, за да създава стойност.',
    formula: 'WACC = (E/V × Cost of Equity) + (D/V × Cost of Debt × (1 - Tax Rate))',
  },
  'Revenue Per Employee': {
    title: 'Revenue Per Employee (Приходи на служител)',
    description:
      'Средните годишни приходи, генерирани от един служител на пълно работно време. Индикатор за продуктивност и мащабируемост на бизнес модела.',
    formula: 'Revenue Per Employee = Revenue (TTM) / Employee Count',
  },
  'Profits Per Employee': {
    title: 'Profits Per Employee (Печалба на служител)',
    description:
      'Средната годишна нетна печалба, падаща се на един служител.',
    formula: 'Profits Per Employee = Net Income (TTM) / Employee Count',
  },
  'Employee Count': {
    title: 'Employee Count (Брой служители)',
    description:
      'Общият брой служители на пълно работно време според последния годишен отчет на компанията.',
  },
  'Asset Turnover': {
    title: 'Asset Turnover (Обръщаемост на активите)',
    description:
      'Измерва колко приходи генерира компанията за всяка 1 единица активи. По-високата стойност означава по-ефективно използване на активите.',
    formula: 'Asset Turnover = Revenue (TTM) / Average Total Assets',
  },
  'Inventory Turnover': {
    title: 'Inventory Turnover (Обръщаемост на запасите)',
    description:
      'Показва колко пъти годишно компанията продава и подменя материалните си запаси.',
    formula: 'Inventory Turnover = Cost of Revenue / Average Inventory',
  },

  // ─── 8. Taxes ───
  'Income Tax': {
    title: 'Income Tax (Корпоративен данък)',
    description:
      'Общият разход за данък върху печалбата, начислен от компанията за последните 12 месеца.',
  },
  'Effective Tax Rate': {
    title: 'Effective Tax Rate (Ефективна данъчна ставка)',
    description:
      'Реалният процент от печалбата преди данъци, който компанията плаща под формата на корпоративен данък.',
    formula: 'Effective Tax Rate = Income Tax Expense / Pretax Income',
  },

  // ─── 9. Stock Price Statistics ───
  'Beta (5Y)': {
    title: 'Beta (5Y)',
    description:
      'Измерва волатилността на акцията спрямо широкия пазар (S&P 500) за последните 5 години. Бета = 1.0 означава движение като пазара; > 1.0 е по-волатилна, < 1.0 е по-дефанзивна.',
    formula: 'Beta = Covariance(Stock Return, Market Return) / Variance(Market Return)',
  },
  '52-Week Price Change': {
    title: '52-Week Price Change (52-седмична промяна)',
    description:
      'Процентната промяна в цената на акцията през последните 52 седмици (1 година).',
    formula: '52W Change = (Current Price - Price 52 Weeks Ago) / Price 52 Weeks Ago',
  },
  '50-Day Moving Average': {
    title: '50-Day Moving Average (50-дневна пълзяща средна)',
    description:
      'Средната цена на затваряне за последните 50 борсови дни. Използва се за проследяване на средносрочния ценови тренд.',
    formula: '50-Day SMA = Sum of Last 50 Closing Prices / 50',
  },
  '200-Day Moving Average': {
    title: '200-Day Moving Average (200-дневна пълзяща средна)',
    description:
      'Средната цена на затваряне за последните 200 борсови дни. Ключов индикатор за дългосрочния тренд (цена над 200-SMA обикновено се разглежда като възходящ тренд).',
    formula: '200-Day SMA = Sum of Last 200 Closing Prices / 200',
  },
  'Relative Strength Index (RSI)': {
    title: 'Relative Strength Index (RSI 14)',
    description:
      'Моментум осцилатор (0–100) за последните 14 дни. Стойности над 70 традиционно сочат прекупена акция (overbought), а под 30 — препродадена (oversold).',
    formula: 'RSI = 100 - [100 / (1 + Avg Gain / Avg Loss)]',
  },
  'Average Volume (20 Days)': {
    title: 'Average Volume (20 Days)',
    description:
      'Средният дневен брой изтъргувани акции през последните 20 борсови дни. Показва текущата ликвидност на акцията.',
  },

  // ─── 10. Short Selling Information ───
  'Short Interest': {
    title: 'Short Interest (Къси позиции)',
    description:
      'Общият брой акции, продадени на късо от инвеститори, които все още не са закрити (изкупени обратно).',
  },
  'Short Previous Month': {
    title: 'Short Previous Month',
    description:
      'Броят на акциите в къси позиции от предходния отчетен месец — позволява да се види дали мечите залози растат или намаляват.',
  },
  'Short % of Shares Out': {
    title: 'Short % of Shares Out',
    description:
      'Процентът от всички акции в обращение, които са продадени на късо.',
    formula: 'Short % of Shares Out = Short Interest / Shares Outstanding',
  },
  'Short % of Float': {
    title: 'Short % of Float',
    description:
      'Процентът от свободно търгуваните акции (Float), които са в къси позиции. Много високи стойности (> 15–20%) повишават риска от short squeeze.',
    formula: 'Short % of Float = Short Interest / Float',
  },
  'Short Ratio (days to cover)': {
    title: 'Short Ratio (Days to Cover)',
    description:
      'Колко борсови дни при среден дневен обем биха били необходими на продавачите на късо да закрият всички свои позиции.',
    formula: 'Short Ratio = Short Interest / Average Daily Trading Volume',
  },

  // ─── 11. Income Statement ───
  'Revenue': {
    title: 'Revenue (Приходи)',
    description:
      'Общата сума на продажбите от стоки и услуги на компанията за последните 12 месеца (TTM), преди приспадане на разходи.',
  },
  'Gross Profit': {
    title: 'Gross Profit (Брутна печалба)',
    description:
      'Приходите, оставащи след приспадане на преките разходи за производство на продадените стоки и услуги (COGS).',
    formula: 'Gross Profit = Revenue - Cost of Revenue',
  },
  'Operating Income': {
    title: 'Operating Income (Оперативна печалба)',
    description:
      'Печалбата от основната дейност на компанията след приспадане на оперативните разходи (R&D, SG&A, амортизации), преди лихви и данъци.',
    formula: 'Operating Income = Gross Profit - Operating Expenses',
  },
  'Pretax Income': {
    title: 'Pretax Income (Печалба преди данъци / EBT)',
    description:
      'Печалбата на компанията след лихвени и неоперативни приходи/разходи, но преди корпоративния данък.',
    formula: 'Pretax Income = Operating Income + Non-Operating Income - Interest Expense',
  },
  'Net Income': {
    title: 'Net Income (Нетна печалба)',
    description:
      'Крайната печалба на компанията ("bottom line"), оставаща за акционерите след приспадане на всички разходи, лихви и данъци за последните 12 месеца.',
    formula: 'Net Income = Pretax Income - Income Tax Expense',
  },
  'EBITDA': {
    title: 'EBITDA',
    description:
      'Печалба преди лихви, данъци, обезценки и амортизации. Използва се като измерител на оперативната парична мощ на бизнеса.',
    formula: 'EBITDA = Operating Income (EBIT) + Depreciation & Amortization',
  },
  'EBIT': {
    title: 'EBIT (Печалба преди лихви и данъци)',
    description:
      'Печалба преди разходи за лихви и данъци. Обикновено съвпада с оперативната печалба (Operating Income).',
    formula: 'EBIT = Net Income + Interest Expense + Income Tax Expense',
  },
  'Earnings Per Share (EPS)': {
    title: 'Earnings Per Share (EPS — Печалба на акция)',
    description:
      'Нетната печалба за последните 12 месеца, разпределена на една разредена акция.',
    formula: 'EPS (Diluted) = Net Income Available to Common / Diluted Shares Outstanding',
  },

  // ─── 12. Balance Sheet ───
  'Cash & Marketable Securities': {
    title: 'Cash & Marketable Securities',
    description:
      'Наличните парични средства, парични еквиваленти и краткосрочни ликвидни ценни книжа в баланса на компанията.',
    formula: 'Total Cash = Cash & Cash Equivalents + Short-Term Investments',
  },
  'Cash & Cash Equivalents': {
    title: 'Cash & Cash Equivalents (Парични средства)',
    description:
      'Наличните парични средства и краткосрочни високоликвидни инвестиции в баланса на компанията.',
  },
  'Total Debt': {
    title: 'Total Debt (Общ дълг)',
    description:
      'Сборът от всички краткосрочни и дългосрочни лихвоносни задължения и лизингови пасиви на компанията.',
    formula: 'Total Debt = Short-Term Debt + Long-Term Debt + Capital Leases',
  },
  'Net Cash': {
    title: 'Net Cash (Нетен кеш / Нетен дълг)',
    description:
      'Разликата между наличния кеш (+ краткосрочни инвестиции) и общия дълг. Положителна стойност означава нетен кеш, а отрицателна — нетен дълг.',
    formula: 'Net Cash = Cash & Short-Term Investments - Total Debt',
  },
  'Net Cash Per Share': {
    title: 'Net Cash Per Share (Нетен кеш на акция)',
    description:
      'Нетната кешова (или дългова) позиция на компанията, разделена на броя акции в обращение.',
    formula: 'Net Cash Per Share = (Total Cash - Total Debt) / Shares Outstanding',
  },
  'Equity (Book Value)': {
    title: 'Equity (Book Value — Собствен капитал)',
    description:
      'Счетоводната стойност на акционерите — разликата между общите активи и общите пасиви в баланса.',
    formula: 'Shareholders Equity = Total Assets - Total Liabilities',
  },
  'Book Value Per Share': {
    title: 'Book Value Per Share (Балансова стойност на акция)',
    description:
      'Собственият капитал на компанията, разделен на броя акции в обращение.',
    formula: 'Book Value Per Share = Shareholders Equity / Shares Outstanding',
  },
  'Working Capital': {
    title: 'Working Capital (Оборотен капитал)',
    description:
      'Разликата между текущите (краткосрочни) активи и текущите пасиви. Измерва оперативната ликвидност на компанията.',
    formula: 'Working Capital = Current Assets - Current Liabilities',
  },

  // ─── 13. Cash Flow ───
  'Operating Cash Flow': {
    title: 'Operating Cash Flow (Оперативен паричен поток)',
    description:
      'Реалните парични средства, генерирани от основната бизнес дейност на компанията за последните 12 месеца.',
  },
  'Capital Expenditures': {
    title: 'Capital Expenditures (CapEx — Капиталови разходи)',
    description:
      'Парите, инвестирани от компанията за покупка, поддръжка или модернизация на дълготрайни активи (сгради, машини, центрове за данни, оборудване).',
  },
  'Depreciation & Amortization': {
    title: 'Depreciation & Amortization (Амортизации)',
    description:
      'Непаричен разход, отразяващ постепенното износване на материалните (Depreciation) и нематериалните (Amortization) активи.',
  },
  'Net Borrowing': {
    title: 'Net Borrowing (Нетно заемане)',
    description:
      'Разликата между новоиздадения дълг и погасения дълг през последните 12 месеца.',
    formula: 'Net Borrowing = Debt Issued - Debt Repaid',
  },
  'Free Cash Flow': {
    title: 'Free Cash Flow (FCF — Свободен паричен поток)',
    description:
      'Паричният поток, който остава на разположение на компанията след покриване на капиталовите разходи. Може да се използва за дивиденти, buybacks, погасяване на дълг или придобивания.',
    formula: 'Free Cash Flow = Operating Cash Flow - Capital Expenditures',
  },
  'FCF Per Share': {
    title: 'FCF Per Share (Свободен паричен поток на акция)',
    description:
      'Свободният паричен поток за последните 12 месеца, разделен на разредения брой акции.',
    formula: 'FCF Per Share = Free Cash Flow (TTM) / Diluted Shares Outstanding',
  },

  // ─── 14. Margins ───
  'Gross Margin': {
    title: 'Gross Margin (Брутен марж)',
    description:
      'Процентът от приходите, който остава след преките производствени разходи. Високият брутен марж е силен знак за ценова мощ и конкурентно предимство (moat).',
    formula: 'Gross Margin = Gross Profit / Revenue × 100%',
  },
  'Operating Margin': {
    title: 'Operating Margin (Оперативен марж)',
    description:
      'Процентът от приходите, превърнат в оперативна печалба след всички оперативни разходи.',
    formula: 'Operating Margin = Operating Income / Revenue × 100%',
  },
  'Pretax Margin': {
    title: 'Pretax Margin (Марж преди данъци)',
    description:
      'Процентът от приходите, оставащ като печалба преди корпоративни данъци.',
    formula: 'Pretax Margin = Pretax Income / Revenue × 100%',
  },
  'Profit Margin': {
    title: 'Profit Margin (Нетен марж на печалбата)',
    description:
      'Процентът от общите приходи, който остава като чиста нетна печалба за акционерите.',
    formula: 'Profit Margin = Net Income / Revenue × 100%',
  },
  'EBITDA Margin': {
    title: 'EBITDA Margin',
    description:
      'Оперативната рентабилност преди лихви, данъци и амортизации като процент от приходите.',
    formula: 'EBITDA Margin = EBITDA / Revenue × 100%',
  },
  'EBIT Margin': {
    title: 'EBIT Margin',
    description:
      'Печалбата преди лихви и данъци (EBIT) като процент от общите приходи.',
    formula: 'EBIT Margin = EBIT / Revenue × 100%',
  },
  'FCF Margin': {
    title: 'FCF Margin (Марж на свободния паричен поток)',
    description:
      'Показва какъв процент от всеки долар/евро приходи компанията превръща в реален свободен паричен поток.',
    formula: 'FCF Margin = Free Cash Flow / Revenue × 100%',
  },

  // ─── 15. Dividends & Yields ───
  'Dividend Per Share': {
    title: 'Dividend Per Share (Дивидент на акция)',
    description:
      'Общата сума на годишния паричен дивидент, изплащан на акционерите за всяка притежавана акция.',
  },
  'Dividend Yield': {
    title: 'Dividend Yield (Дивидентна доходност)',
    description:
      'Годишният дивидент на акция като процент от текущата пазарна цена на акцията.',
    formula: 'Dividend Yield = Annual Dividend Per Share / Share Price × 100%',
  },
  'Dividend Growth (YoY)': {
    title: 'Dividend Growth (YoY)',
    description:
      'Процентният ръст на изплащания дивидент на акция спрямо предходната година.',
    formula: 'Dividend Growth = (Current Annual DPS - Prior Year DPS) / Prior Year DPS × 100%',
  },
  'Years of Dividend Growth': {
    title: 'Years of Dividend Growth',
    description:
      'Броят поредни години, в които компанията увеличава годишния си дивидент на акция.',
  },
  'Payout Ratio': {
    title: 'Payout Ratio (Коефициент на изплащане)',
    description:
      'Процентът от нетната печалба, който компанията разпределя под формата на дивиденти. По-ниският коефициент дава по-голям буфер за сигурност и бъдещ растеж на дивидента.',
    formula: 'Payout Ratio = Total Dividends Paid / Net Income × 100%',
  },
  'FCF Payout Ratio': {
    title: 'FCF Payout Ratio',
    description:
      'Процентът от свободния паричен поток (FCF), използван за изплащане на дивиденти. Стойност под 70–80% показва добре покрит дивидент с реален кеш.',
    formula: 'FCF Payout Ratio = Total Dividends Paid / Free Cash Flow × 100%',
  },
  'Buyback Yield': {
    title: 'Buyback Yield (Доходност от обратни изкупувания)',
    description:
      'Нетната стойност на обратно изкупените акции (минус новоиздадени) за последните 12 месеца като процент от пазарната капитализация.',
    formula: 'Buyback Yield = (Share Repurchases - Share Issuance) / Market Cap × 100%',
  },
  'Shareholder Yield': {
    title: 'Shareholder Yield (Обща доходност за акционерите)',
    description:
      'Комбинираната доходност, която компанията връща на акционерите чрез дивиденти и нетни обратни изкупувания на акции.',
    formula: 'Shareholder Yield = Dividend Yield + Buyback Yield',
  },
  'Earnings Yield': {
    title: 'Earnings Yield (Доходност от печалбата)',
    description:
      'Обратната стойност на P/E коефициента — показва какъв процент печалба генерира бизнесът спрямо текущата цена на акцията (лесно за сравнение с доходността по облигации).',
    formula: 'Earnings Yield = EPS (TTM) / Share Price × 100%  =  1 / PE Ratio',
  },
  'FCF Yield': {
    title: 'FCF Yield (Доходност на свободния паричен поток)',
    description:
      'Свободният паричен поток за последните 12 месеца като процент от пазарната капитализация. По-висок FCF Yield означава по-висока кешова възвръщаемост при текущата цена.',
    formula: 'FCF Yield = Free Cash Flow (TTM) / Market Cap × 100%',
  },

  // ─── 16. Analyst Forecast ───
  'Price Target': {
    title: 'Price Target (Целева цена на анализаторите)',
    description:
      'Средната 12-месечна прогнозна цена за акцията според консенсуса на Wall Street анализаторите, покриващи компанията.',
  },
  'Price Target Difference': {
    title: 'Price Target Difference (Потенциал до целевата цена)',
    description:
      'Процентната разлика между средната целева цена на анализаторите и текущата пазарна цена на акцията.',
    formula: 'Difference = (Price Target - Current Price) / Current Price × 100%',
  },
  'Analyst Consensus': {
    title: 'Analyst Consensus (Консенсусна препоръка)',
    description:
      'Обобщеният рейтинг на анализаторите (Strong Buy, Buy, Hold, Sell, Strong Sell) на база техните индивидуални препоръки.',
  },
  'Analyst Count': {
    title: 'Analyst Count (Брой анализатори)',
    description:
      'Броят финансови анализатори от инвестиционни банки и брокерски къщи, които официално покриват и оценяват акцията.',
  },
  'Revenue Growth Forecast (3Y)': {
    title: 'Revenue Growth Forecast (3Y)',
    description:
      'Очакваният средногодишен темп на растеж (CAGR) на приходите през следващите 3 години според анализаторския консенсус.',
  },
  'EPS Growth Forecast (3Y)': {
    title: 'EPS Growth Forecast (3Y)',
    description:
      'Очакваният средногодишен темп на растеж (CAGR) на печалбата на акция (EPS) през следващите 3 години.',
  },

  // ─── 17. Fair Value ───
  'Lynch Fair Value': {
    title: 'Peter Lynch Fair Value',
    description:
      'Класическият модел на Питър Линч за справедлива стойност (PEG = 1), съчетаващ растежа на печалбата и дивидентната доходност.',
    formula: 'Lynch Fair Value = EPS × (3Y EPS Growth Rate + Dividend Yield)',
  },
  'Lynch Upside': {
    title: 'Lynch Upside / Downside',
    description:
      'Процентният потенциал нагоре (подценена) или надолу (надценена) на текущата цена спрямо Peter Lynch Fair Value.',
    formula: 'Upside = (Lynch Fair Value - Current Price) / Current Price × 100%',
  },
  'Graham Number': {
    title: 'Benjamin Graham Number',
    description:
      'Консервативната горна граница за справедлива цена на стойностен инвеститор според Бенджамин Греъм (приема P/E ≤ 15 и P/B ≤ 1.5, т.е. P/E × P/B ≤ 22.5).',
    formula: 'Graham Number = √(22.5 × EPS × Book Value Per Share)',
  },
  'Graham Upside': {
    title: 'Graham Number Upside / Downside',
    description:
      'Процентната разлика между Graham Number и текущата пазарна цена на акцията.',
    formula: 'Upside = (Graham Number - Current Price) / Current Price × 100%',
  },
  'Graham Formula Value': {
    title: 'Revised Graham Formula Value',
    description:
      'Ревизираната формула на Бенджамин Греъм за растящи компании, коригирана с текущата доходност по AAA корпоративните облигации (Y).',
    formula: 'Graham Value = EPS × (8.5 + 2 × g) × (4.4 / AAA Corporate Bond Yield)',
  },
  'Graham Formula Upside': {
    title: 'Graham Formula Upside / Downside',
    description:
      'Процентната разлика между стойността по ревизираната формула на Греъм и текущата цена на акцията.',
    formula: 'Upside = (Graham Formula Value - Current Price) / Current Price × 100%',
  },

  // ─── 18. Stock Splits ───
  'Last Split Date': {
    title: 'Last Split Date (Дата на последния сплит)',
    description:
      'Датата, на която компанията последно е извършила разделяне (split) или обединяване (reverse split) на акциите си.',
  },
  'Split Type': {
    title: 'Split Type (Тип сплит)',
    description:
      'Показва дали последният сплит е бил стандартен (Forward Split — увеличава броя акции и намалява цената) или обратен (Reverse Split).',
  },
  'Split Ratio': {
    title: 'Split Ratio (Коефициент на сплит)',
    description:
      'Съотношението при последния сплит (напр. 4:1 означава, че всяка стара акция е разделена на 4 нови акции, без промяна на общата стойност).',
  },

  // ─── 19. Scores ───
  'Altman Z-Score': {
    title: 'Altman Z-Score',
    description:
      'Статистически модел, оценяващ финансовата стабилност и риска от фалит. Над 3.0 = Безопасна зона (нисък риск); 1.8–3.0 = Сива зона; под 1.8 = Повишен финансов риск.',
    formula: 'Z = 1.2×(WC/TA) + 1.4×(RE/TA) + 3.3×(EBIT/TA) + 0.6×(MktCap/TL) + 1.0×(Sales/TA)',
  },
  'Piotroski F-Score': {
    title: 'Piotroski F-Score (0–9)',
    description:
      '9-точкова оценка на фундаменталната сила (рентабилност, ливъридж/ликвидност и оперативна ефективност). 7–9 = Силни фундаменти; 4–6 = Средни; 0–3 = Слаби.',
    formula: 'F-Score = Sum of 9 binary financial health tests (0 to 9)',
  },
};

const NORMALIZED_MAP = new Map<string, MetricTooltipEntry>();
for (const [k, v] of Object.entries(STATISTICS_TOOLTIPS)) {
  NORMALIZED_MAP.set(k.toLowerCase().replace(/[^a-z0-9]+/g, ''), v);
}

/**
 * Case- and punctuation-insensitive lookup for a Statistics metric tooltip.
 */
export function lookupStatisticTooltip(
  label: string,
  extraFormulaHint?: string
): MetricTooltipEntry | null {
  const direct = STATISTICS_TOOLTIPS[label];
  if (direct) {
    return extraFormulaHint && !direct.formula
      ? { ...direct, formula: extraFormulaHint }
      : direct;
  }
  const norm = label.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const fuzzy = NORMALIZED_MAP.get(norm);
  if (fuzzy) {
    return extraFormulaHint && !fuzzy.formula
      ? { ...fuzzy, formula: extraFormulaHint }
      : fuzzy;
  }
  if (extraFormulaHint) {
    return {
      title: label,
      description: extraFormulaHint,
    };
  }
  return null;
}
