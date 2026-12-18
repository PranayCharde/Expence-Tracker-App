/**
 * SpendWise Mobile AI Financial Advisor Service
 * Dual engine: Built-in Financial Intelligence + Google Gemini (gemini-3.5-flash)
 */

export const buildFinancialContext = (transactions = [], budgets = [], physicalWallet = null, currencySymbol = '₹') => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

  const monthTransactions = transactions.filter((tx) => {
    const d = tx.parsedDate || (tx.date?.toDate ? tx.date.toDate() : new Date(tx.date || tx.createdAt));
    return d && !isNaN(d.getTime()) && d.getFullYear() === currentYear && d.getMonth() === currentMonth;
  });

  const totalIncome = monthTransactions
    .filter((t) => t.amount > 0 && t.category !== 'ATM Withdrawal')
    .reduce((acc, t) => acc + t.amount, 0);

  const totalExpense = monthTransactions
    .filter((t) => t.amount < 0 && t.category !== 'ATM Withdrawal')
    .reduce((acc, t) => acc + Math.abs(t.amount), 0);

  const netSavings = totalIncome - totalExpense;
  const savingsRate = totalIncome > 0 ? Math.round((netSavings / totalIncome) * 100) : 0;

  const categoryMap = {};
  monthTransactions
    .filter((t) => t.amount < 0 && t.category !== 'ATM Withdrawal')
    .forEach((t) => {
      const cat = t.category || 'Other';
      categoryMap[cat] = (categoryMap[cat] || 0) + Math.abs(t.amount);
    });

  const topCategories = Object.entries(categoryMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([category, amount]) => ({
      category,
      amount,
      percentage: totalExpense > 0 ? Math.round((amount / totalExpense) * 100) : 0,
    }));

  const budgetStatuses = budgets.map((b) => {
    const spent = categoryMap[b.category] || 0;
    const limit = parseFloat(b.limit || b.goal || b.amount) || 1;
    const usagePercent = Math.round((spent / limit) * 100);
    return {
      category: b.category,
      spent,
      limit,
      remaining: Math.max(0, limit - spent),
      usagePercent,
      isExceeded: spent > limit,
      isWarning: usagePercent >= 80 && spent <= limit,
    };
  });

  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const daysRemaining = Math.max(1, daysInMonth - now.getDate());
  const safeDailySpend = netSavings > 0 ? Math.round(netSavings / daysRemaining) : 0;

  return {
    monthName: now.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
    totalIncome,
    totalExpense,
    netSavings,
    savingsRate,
    topCategories,
    budgetStatuses,
    safeDailySpend,
    daysRemaining,
    currencySymbol,
    transactionCount: monthTransactions.length,
    physicalWalletBalance: physicalWallet?.amount || 0,
  };
};

const generateLocalAdvice = (query, ctx) => {
  const q = query.toLowerCase();
  const { totalIncome, totalExpense, netSavings, savingsRate, topCategories, budgetStatuses, safeDailySpend, daysRemaining, currencySymbol, monthName } = ctx;
  const topCat = topCategories[0];

  if (q.includes('save') || q.includes('cut') || q.includes('tip')) {
    let msg = `Smart Savings Strategy (${monthName})\n\n`;
    if (savingsRate >= 20) {
      msg += `Great job! You're saving ${savingsRate}% (${currencySymbol}${netSavings.toLocaleString('en-IN')}).\n`;
    } else if (netSavings < 0) {
      msg += `High Burn Alert: Expenses exceed income by ${currencySymbol}${Math.abs(netSavings).toLocaleString('en-IN')}.\n`;
    } else {
      msg += `You're saving ${savingsRate}% so far. Aim for 20-30%.\n`;
    }
    if (topCat) {
      const cut20 = Math.round(topCat.amount * 0.2);
      msg += `\nTop Category: ${topCat.category} (${topCat.percentage}% = ${currencySymbol}${topCat.amount.toLocaleString('en-IN')}). Cutting 20% saves ${currencySymbol}${cut20.toLocaleString('en-IN')}.\n`;
    }
    msg += `\nSafe daily spend limit: ${currencySymbol}${safeDailySpend}/day for the next ${daysRemaining} days.`;
    return msg;
  }

  if (q.includes('budget') || q.includes('alert') || q.includes('limit')) {
    if (budgetStatuses.length === 0) return 'No budgets configured yet. Add monthly limits in Budgets to get live alerts!';
    const exceeded = budgetStatuses.filter((b) => b.isExceeded);
    const warnings = budgetStatuses.filter((b) => b.isWarning);
    if (exceeded.length === 0 && warnings.length === 0) {
      return 'All your active monthly budgets are currently on track!';
    }
    let out = 'Budget Health Check:\n';
    exceeded.forEach((b) => {
      out += `\n• EXCEEDED ${b.category}: ${currencySymbol}${b.spent} / ${currencySymbol}${b.limit} (${b.usagePercent}%)`;
    });
    warnings.forEach((b) => {
      out += `\n• WARNING ${b.category}: ${currencySymbol}${b.spent} / ${currencySymbol}${b.limit} (${b.usagePercent}%)`;
    });
    return out;
  }

  if (q.includes('daily') || q.includes('today')) {
    return `With ${daysRemaining} days left in ${monthName}, your safe daily spend limit is ${currencySymbol}${safeDailySpend}/day.`;
  }

  let overview = `${monthName} Snapshot:\n• Income: ${currencySymbol}${totalIncome.toLocaleString('en-IN')}\n• Spending: ${currencySymbol}${totalExpense.toLocaleString('en-IN')}\n• Savings Rate: ${savingsRate}%`;
  if (topCategories.length > 0) {
    overview += `\n\nTop Categories:\n` + topCategories.map((c, i) => `${i + 1}. ${c.category}: ${currencySymbol}${c.amount.toLocaleString('en-IN')} (${c.percentage}%)`).join('\n');
  }
  return overview;
};

export const queryMobileAiAdvisor = async (userQuery, context) => {
  const apiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY;
  if (apiKey) {
    try {
      const prompt = `You are SpendWise AI Financial Advisor. Be concise, practical, and friendly (under 140 words, plain text with bullet points).
Live data for ${context.monthName}:
- Income: ${context.currencySymbol}${context.totalIncome}
- Expenses: ${context.currencySymbol}${context.totalExpense}
- Net Savings: ${context.currencySymbol}${context.netSavings} (${context.savingsRate}%)
- Safe Daily Spend: ${context.currencySymbol}${context.safeDailySpend}/day (${context.daysRemaining} days left)
- Top Categories: ${JSON.stringify(context.topCategories)}
- Budgets: ${JSON.stringify(context.budgetStatuses)}
User question: "${userQuery}"`;

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.4, maxOutputTokens: 350 },
          }),
        }
      );

      if (res.ok) {
        const data = await res.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return text.replace(/\*\*/g, '');
      }
    } catch (e) {
      console.warn('[MobileAiAdvisor] Gemini notice, using local engine:', e);
    }
  }

  return generateLocalAdvice(userQuery, context);
};

