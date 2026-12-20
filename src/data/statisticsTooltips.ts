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

  // ─── 20. Overview Market Stats ───
  'Revenue (ttm)': {
    title: 'Revenue (TTM — Приходи за 12 месеца)',
    description:
      'Общите приходи от продажби на компанията за последните 12 месеца (Trailing Twelve Months).',
  },
  'EPS': {
    title: 'EPS (Earnings Per Share — Печалба на акция)',
    description:
      'Нетната печалба за последните 12 месеца, разделена на разредения брой акции в обращение.',
    formula: 'EPS = Net Income (TTM) / Diluted Shares Outstanding',
  },
  'Shares Out': {
    title: 'Shares Outstanding (Акции в обращение)',
    description:
      'Общият брой издадени акции на компанията, държани от всички акционери.',
  },
  'Dividend': {
    title: 'Dividend (Годишен дивидент & Доходност)',
    description:
      'Годишният паричен дивидент на акция и процентната дивидентна доходност спрямо текущата цена.',
    formula: 'Dividend Yield = Annual Dividend Per Share / Share Price × 100%',
  },
  'Volume': {
    title: 'Volume (Дневен обем на търговия)',
    description:
      'Общият брой акции, изтъргувани през текущата или последната борсова сесия.',
  },
  'Open': {
    title: 'Open (Цена на отваряне)',
    description:
      'Първата цена, на която акцията се е изтъргувала при отварянето на редовната борсова сесия.',
  },
  'Previous Close': {
    title: 'Previous Close (Предишно затваряне)',
    description:
      'Официалната цена на затваряне от предходния борсов ден — базата, спрямо която се изчислява дневната промяна.',
  },
  "Day's Range": {
    title: "Day's Range (Дневен ценови диапазон)",
    description:
      'Най-ниската и най-високата цена на акцията през текущата (или последната) търговска сесия.',
  },
  '52-Week Range': {
    title: '52-Week Range (52-седмичен диапазон)',
    description:
      'Най-ниската и най-високата цена на акцията през последните 52 седмици (1 година).',
  },
  'Beta': {
    title: 'Beta (Волатилност спрямо пазара)',
    description:
      'Измерва чувствителността на акцията спрямо движението на пазара (S&P 500). Бета > 1.0 означава по-висока волатилност, а < 1.0 — по-ниска.',
    formula: 'Beta = Covariance(Stock, Market) / Variance(Market)',
  },
  'Analysts': {
    title: 'Analyst Consensus (Рейтинг на анализаторите)',
    description:
      'Обобщената консенсусна препоръка на Wall Street анализаторите (Strong Buy, Buy, Hold, Sell).',
  },

  // ─── 21. Income Statement Line Items ───
  'Revenue Growth (YoY)': {
    title: 'Revenue Growth (YoY — Годишен ръст на приходите)',
    description:
      'Процентната промяна в приходите спрямо предходния съпоставим период.',
    formula: 'Revenue Growth = (Current Revenue - Prior Revenue) / Prior Revenue × 100%',
  },
  'Cost of Revenue': {
    title: 'Cost of Revenue (Себестойност на продажбите / COGS)',
    description:
      'Преките разходи, директно свързани с производството и доставката на продадените стоки и услуги.',
  },
  'Gross Profit Growth (YoY)': {
    title: 'Gross Profit Growth (YoY)',
    description:
      'Процентният ръст на брутната печалба спрямо предходния период.',
    formula: 'Gross Profit Growth = (Current GP - Prior GP) / Prior GP × 100%',
  },
  'Research & Development (R&D)': {
    title: 'Research & Development (Разходи за R&D)',
    description:
      'Инвестициите на компанията в научноизследователска и развойна дейност за нови продукти, технологии и патенти.',
  },
  'Selling, General & Admin (SG&A)': {
    title: 'SG&A (Търговски и административни разходи)',
    description:
      'Непроизводствените оперативни разходи — маркетинг, продажби, заплати на администрацията, наеми и общо управление.',
  },
  'Total Operating Expenses': {
    title: 'Total Operating Expenses (Общо оперативни разходи)',
    description:
      'Сборът от всички оперативни разходи (R&D, SG&A и други) за поддържане на текущата дейност.',
    formula: 'Total OpEx = R&D + SG&A + Other Operating Expenses',
  },
  'Operating Income Growth (YoY)': {
    title: 'Operating Income Growth (YoY)',
    description:
      'Процентната промяна в оперативната печалба (EBIT) спрямо предходния период.',
  },
  'Interest Expense / (Income)': {
    title: 'Interest Expense / (Income)',
    description:
      'Разходите за лихви по дълга на компанията (или нетните лихвени приходи при компании с голям кеш).',
  },
  'Pretax Income (EBT)': {
    title: 'Pretax Income (EBT — Печалба преди данъци)',
    description:
      'Печалбата преди начисляване на корпоративния данък върху дохода.',
    formula: 'EBT = Operating Income - Interest Expense + Other Non-Operating Income',
  },
  'Net Income Growth (YoY)': {
    title: 'Net Income Growth (YoY)',
    description:
      'Процентната промяна на нетната печалба спрямо предходния период.',
  },
  'Net Profit Margin': {
    title: 'Net Profit Margin (Нетен марж)',
    description:
      'Процентът от приходите, който остава като чиста нетна печалба за акционерите.',
    formula: 'Net Profit Margin = Net Income / Revenue × 100%',
  },
  'Shares Outstanding (Basic)': {
    title: 'Shares Outstanding (Basic)',
    description:
      'Среднопретегленият базов брой акции в обращение през периода (без опции и конвертируеми книжа).',
  },
  'Shares Outstanding (Diluted)': {
    title: 'Shares Outstanding (Diluted — Разредени акции)',
    description:
      'Среднопретегленият брой акции, включващ потенциалното разводняване от опции, RSU и конвертируеми облигации.',
  },
  'Shares Change': {
    title: 'Shares Change (Промяна в броя акции)',
    description:
      'Процентната промяна в разредения брой акции. Отрицателна стойност = обратно изкупуване (buybacks); положителна = разводняване.',
  },
  'EPS (Basic)': {
    title: 'EPS (Basic — Базова печалба на акция)',
    description:
      'Нетната печалба, разделена на базовия брой акции в обращение.',
    formula: 'Basic EPS = Net Income / Basic Average Shares',
  },
  'EPS (Diluted)': {
    title: 'EPS (Diluted — Разредена печалба на акция)',
    description:
      'Основният стандарт за печалба на акция — отчита всички опции и възнаграждения в акции.',
    formula: 'Diluted EPS = Net Income / Diluted Average Shares',
  },
  'EPS Growth (YoY)': {
    title: 'EPS Growth (YoY)',
    description:
      'Годишният процентен ръст на разредената печалба на акция (EPS).',
  },
  'Free Cash Flow Per Share': {
    title: 'Free Cash Flow Per Share',
    description:
      'Свободният паричен поток, разпределен на една разредена акция.',
    formula: 'FCF Per Share = Free Cash Flow / Diluted Shares Outstanding',
  },
  'Free Cash Flow Margin': {
    title: 'Free Cash Flow Margin (FCF марж)',
    description:
      'Процентът от приходите, превърнат в реален свободен паричен поток.',
    formula: 'FCF Margin = Free Cash Flow / Revenue × 100%',
  },
  'D&A For EBITDA': {
    title: 'Depreciation & Amortization (D&A)',
    description:
      'Разходите за амортизация на материални и нематериални активи, добавяни обратно към EBIT за изчисляване на EBITDA.',
  },

  // ─── 22. Balance Sheet Line Items ───
  'Short-Term Investments': {
    title: 'Short-Term Investments (Краткосрочни инвестиции)',
    description:
      'Високоликвидни ценни книжа и депозити със срок до 1 година, лесно конвертируеми в пари.',
  },
  'Total Cash & Short-Term Investments': {
    title: 'Total Cash & Short-Term Investments',
    description:
      'Общата ликвидна кешова възглавница на компанията — парични средства + краткосрочни инвестиции.',
    formula: 'Total Cash = Cash & Cash Equivalents + Short-Term Investments',
  },
  'Cash Growth': {
    title: 'Cash Growth (Промяна на кеша)',
    description:
      'Процентната промяна на общите парични средства и краткосрочни инвестиции спрямо предходния период.',
  },
  'Accounts Receivable': {
    title: 'Accounts Receivable (Вземания от клиенти)',
    description:
      'Фактурирани продажби, по които клиентите все още предстои да извършат плащане.',
  },
  'Inventory': {
    title: 'Inventory (Материални запаси)',
    description:
      'Стойността на суровините, незавършеното производство и готовата продукция на склад.',
  },
  'Other Current Assets': {
    title: 'Other Current Assets (Други текущи активи)',
    description:
      'Предплатени разходи и други краткосрочни активи, които се очаква да бъдат реализирани в рамките на 12 месеца.',
  },
  'Total Current Assets': {
    title: 'Total Current Assets (Общо текущи активи)',
    description:
      'Всички активи, които могат да бъдат превърнати в кеш или използвани в рамките на 1 година.',
    formula: 'Current Assets = Total Cash + Receivables + Inventory + Other Current Assets',
  },
  'Property, Plant & Equipment (Net)': {
    title: 'Property, Plant & Equipment (Net PP&E)',
    description:
      'Дълготрайните материални активи (сгради, заводи, сървъри, машини) след приспадане на натрупаната амортизация.',
  },
  'Long-Term Investments': {
    title: 'Long-Term Investments (Дългосрочни инвестиции)',
    description:
      'Облигации, дялови участия и стратегически инвестиции със срок над 1 година.',
  },
  'Goodwill & Intangibles': {
    title: 'Goodwill & Intangibles (Репутация и нематериални активи)',
    description:
      'Премията, платена при придобивания на други компании (Goodwill), плюс патенти, търговски марки и лицензи.',
  },
  'Other Long-Term Assets': {
    title: 'Other Long-Term Assets (Други дългосрочни активи)',
    description:
      'Отсрочени данъчни активи и други нетекущи активи на баланса.',
  },
  'Total Assets': {
    title: 'Total Assets (Общо активи)',
    description:
      'Пълната балансова стойност на всичко, което компанията притежава.',
    formula: 'Total Assets = Total Liabilities + Stockholders Equity',
  },
  'Accounts Payable': {
    title: 'Accounts Payable (Задължения към доставчици)',
    description:
      'Краткосрочни задължения за вече доставени стоки и услуги, които предстои да бъдат платени.',
  },
  'Short-Term / Current Debt': {
    title: 'Short-Term / Current Debt (Краткосрочен дълг)',
    description:
      'Лихвоносни задължения, кредити и лизинги с падеж през следващите 12 месеца.',
  },
  'Other Current Liabilities': {
    title: 'Other Current Liabilities (Други текущи пасиви)',
    description:
      'Начислени разходи, отсрочени приходи и други краткосрочни задължения до 1 година.',
  },
  'Total Current Liabilities': {
    title: 'Total Current Liabilities (Общо текущи пасиви)',
    description:
      'Всички задължения на компанията, които трябва да бъдат уредени в рамките на 12 месеца.',
  },
  'Long-Term Debt': {
    title: 'Long-Term Debt (Дългосрочен дълг)',
    description:
      'Облигации, банкови кредити и дългосрочни лизингови задължения с падеж над 1 година.',
  },
  'Other Long-Term Liabilities': {
    title: 'Other Long-Term Liabilities (Други дългосрочни пасиви)',
    description:
      'Отсрочени данъци, пенсионни задължения и други нетекущи пасиви.',
  },
  'Total Liabilities': {
    title: 'Total Liabilities (Общо пасиви)',
    description:
      'Всички краткосрочни и дългосрочни финансови задължения на компанията.',
  },
  'Common Stock': {
    title: 'Common Stock (Основен акционерен капитал)',
    description:
      'Номиналната стойност на издадените обикновени акции и допълнителния внесен капитал.',
  },
  'Retained Earnings': {
    title: 'Retained Earnings (Неразпределена печалба)',
    description:
      'Натрупаните исторически печалби на компанията, реинвестирани в бизнеса (след изплатени дивиденти).',
  },
  "Total Stockholders' Equity": {
    title: "Total Stockholders' Equity (Собствен капитал)",
    description:
      'Нетната балансова стойност за акционерите — разликата между общите активи и общите пасиви.',
    formula: 'Stockholders Equity = Total Assets - Total Liabilities',
  },
  'Net Cash / (Debt)': {
    title: 'Net Cash / (Debt)',
    description:
      'Разликата между общия кеш и общия дълг. Положителна стойност = нетен кеш; отрицателна = нетен дълг.',
    formula: 'Net Cash / (Debt) = Total Cash & Short-Term Investments - Total Debt',
  },

  // ─── 23. Cash Flow Line Items ───
  'Stock-Based Compensation': {
    title: 'Stock-Based Compensation (SBC)',
    description:
      'Възнаграждения на служители и ръководство под формата на акции/опции. Непаричен разход, който разводнява акционерите, ако не се компенсира с buybacks.',
  },
  'Change in Working Capital': {
    title: 'Change in Working Capital',
    description:
      'Паричният ефект от промените в оборотния капитал (вземания, запаси, задължения към доставчици).',
  },
  'Operating Cash Flow (OCF)': {
    title: 'Operating Cash Flow (OCF)',
    description:
      'Реалните парични средства, генерирани от основната дейност на компанията.',
    formula: 'OCF = Net Income + D&A + SBC + Changes in Working Capital',
  },
  'Operating Cash Flow Growth': {
    title: 'Operating Cash Flow Growth',
    description:
      'Процентният ръст на оперативния паричен поток спрямо предходния период.',
  },
  'Capital Expenditures (CapEx)': {
    title: 'Capital Expenditures (CapEx)',
    description:
      'Паричните разходи за закупуване и поддръжка на дълготрайни активи (сгради, машини, инфраструктура).',
  },
  'Cash Acquisitions': {
    title: 'Cash Acquisitions (Придобивания)',
    description:
      'Паричните средства, похарчени за придобиване на други бизнеси (M&A).',
  },
  'Investment in Securities': {
    title: 'Investment in Securities',
    description:
      'Нетният паричен поток от покупки и продажби на финансови инвестиции и ценни книжа.',
  },
  'Investing Cash Flow': {
    title: 'Investing Cash Flow (Инвестиционен паричен поток)',
    description:
      'Общият паричен поток от капиталови разходи (CapEx), придобивания и инвестиции.',
  },
  'Long-Term Debt Issued': {
    title: 'Long-Term Debt Issued (Новоиздаден дълг)',
    description:
      'Привлечените парични средства от нови облигации или дългосрочни кредити.',
  },
  'Long-Term Debt Repaid': {
    title: 'Long-Term Debt Repaid (Погасен дълг)',
    description:
      'Паричните средства, използвани за изплащане на главници по съществуващ дълг.',
  },
  'Issuance of Common Stock': {
    title: 'Issuance of Common Stock (Емисия на акции)',
    description:
      'Паричните постъпления от издаване на нови обикновени акции или упражняване на опции.',
  },
  'Share Repurchases (Buybacks)': {
    title: 'Share Repurchases (Обратно изкупуване на акции)',
    description:
      'Паричните средства, похарчени от компанията за обратно изкупуване на собствени акции от пазара.',
  },
  'Dividends Paid': {
    title: 'Dividends Paid (Изплатени дивиденти)',
    description:
      'Общата сума на паричните дивиденти, изплатени на акционерите през периода.',
  },
  'Financing Cash Flow': {
    title: 'Financing Cash Flow (Финансов паричен поток)',
    description:
      'Нетният паричен поток от операции с капитал и дълг — дивиденти, buybacks, нови заеми и погашения.',
  },
  'Net Change in Cash': {
    title: 'Net Change in Cash (Нетна промяна на кеша)',
    description:
      'Общото увеличение или намаление на паричните средства за периода.',
    formula: 'Net Change in Cash = Operating CF + Investing CF + Financing CF + FX Effect',
  },
  'Free Cash Flow (FCF)': {
    title: 'Free Cash Flow (FCF)',
    description:
      'Свободният паричен поток след капиталови разходи — реалният кеш, достъпен за акционерите.',
    formula: 'FCF = Operating Cash Flow - Capital Expenditures',
  },
  'Free Cash Flow Growth': {
    title: 'Free Cash Flow Growth',
    description:
      'Процентният ръст на свободния паричен поток спрямо предходния период.',
  },

  // ─── 24. Ratios & KPIs Aliases ───
  'Market Capitalization': {
    title: 'Market Capitalization (Пазарна капитализация)',
    description:
      'Общата пазарна стойност на всички издадени акции на компанията.',
    formula: 'Market Cap = Share Price × Shares Outstanding',
  },
  'P/E Ratio': {
    title: 'P/E Ratio (Цена / Печалба)',
    description:
      'Съотношението между пазарната цена и нетната печалба на акция (TTM).',
    formula: 'P/E Ratio = Share Price / EPS (TTM)  =  Market Cap / Net Income',
  },
  'Forward P/E': {
    title: 'Forward P/E (Прогнозно P/E)',
    description:
      'Текущата цена на акцията спрямо прогнозната печалба на акция за следващите 12 месеца.',
    formula: 'Forward P/E = Share Price / Forward EPS (NTM)',
  },
  'P/S Ratio': {
    title: 'P/S Ratio (Цена / Продажби)',
    description:
      'Пазарната капитализация, разделена на годишните приходи (TTM).',
    formula: 'P/S Ratio = Market Cap / Revenue (TTM)',
  },
  'P/B Ratio': {
    title: 'P/B Ratio (Цена / Балансова стойност)',
    description:
      'Пазарната капитализация спрямо счетоводния собствен капитал на акционерите.',
    formula: 'P/B Ratio = Market Cap / Stockholders Equity',
  },
  'EV/Sales Ratio': {
    title: 'EV / Sales Ratio',
    description:
      'Стойността на предприятието (Enterprise Value), разделена на приходите (TTM).',
    formula: 'EV / Sales = Enterprise Value / Revenue (TTM)',
  },
  'EV/EBITDA Ratio': {
    title: 'EV / EBITDA Ratio',
    description:
      'Институционален мултипликатор, сравняващ стойността на бизнеса с EBITDA (TTM).',
    formula: 'EV / EBITDA = Enterprise Value / EBITDA (TTM)',
  },
  'EV/EBIT Ratio': {
    title: 'EV / EBIT Ratio',
    description:
      'Стойността на предприятието спрямо оперативната печалба (EBIT).',
    formula: 'EV / EBIT = Enterprise Value / EBIT (TTM)',
  },
  'EV/FCF Ratio': {
    title: 'EV / FCF Ratio',
    description:
      'Стойността на предприятието спрямо свободния паричен поток (TTM).',
    formula: 'EV / FCF = Enterprise Value / Free Cash Flow (TTM)',
  },
  'Debt / Equity Ratio': {
    title: 'Debt / Equity Ratio',
    description:
      'Съотношението на общия дълг към собствения капитал.',
    formula: 'Debt / Equity = Total Debt / Stockholders Equity',
  },
  'Debt / EBITDA Ratio': {
    title: 'Debt / EBITDA Ratio',
    description:
      'Колко години EBITDA са нужни за пълно погасяване на общия дълг.',
    formula: 'Debt / EBITDA = Total Debt / EBITDA (TTM)',
  },
  'Debt / FCF Ratio': {
    title: 'Debt / FCF Ratio',
    description:
      'Колко години свободен паричен поток са нужни за погасяване на дълга.',
    formula: 'Debt / FCF = Total Debt / Free Cash Flow (TTM)',
  },
  'Revenue Per Share': {
    title: 'Revenue Per Share (Приходи на акция)',
    description:
      'Общите годишни приходи, разделени на разредения брой акции.',
    formula: 'Revenue Per Share = Revenue / Diluted Shares Outstanding',
  },
  'CapEx % of Revenue': {
    title: 'CapEx % of Revenue (Капиталова интензивност)',
    description:
      'Какъв процент от приходите компанията реинвестира в дълготрайни активи (CapEx).',
    formula: 'CapEx % of Revenue = |Capital Expenditures| / Revenue × 100%',
  },
  'R&D % of Revenue': {
    title: 'R&D % of Revenue (Интензивност на развойна дейност)',
    description:
      'Какъв процент от приходите се инвестира в научноизследователска и развойна дейност.',
    formula: 'R&D % of Revenue = R&D Expense / Revenue × 100%',
  },
  'SBC % of Revenue': {
    title: 'SBC % of Revenue',
    description:
      'Делът на възнагражденията в акции (Stock-Based Compensation) спрямо общите приходи.',
    formula: 'SBC % of Revenue = Stock-Based Compensation / Revenue × 100%',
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
