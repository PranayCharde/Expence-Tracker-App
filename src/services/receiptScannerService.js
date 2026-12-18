/**
 * SpendWise Smart Receipt & Invoice OCR Parser Service
 * Reads uploaded receipt/invoice images and extracts Amount, Merchant, Date, Category, and Payment Method.
 */

// Supported Expense Categories in SpendWise
const EXPENSE_CATEGORIES = [
  'Food',
  'Dining',
  'Shopping',
  'Groceries',
  'Transport',
  'Rent',
  'Utilities',
  'Entertainment',
  'Medical',
  'Personal',
  'Education',
  'Travel',
  'Tea & Snacks',
  'Other'
];

/**
 * Intelligent Text Parser for Invoices and Receipts
 * @param {string} rawText - Raw OCR text
 * @returns {Object} Extracted transaction fields
 */
export const parseReceiptText = (rawText) => {
  if (!rawText || typeof rawText !== 'string') {
    return {
      amount: null,
      merchant: '',
      date: null,
      category: 'Shopping',
      paymentMethod: 'Online / UPI',
      rawText: ''
    };
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. AMOUNT EXTRACTION
  let amount = null;
  const totalKeywords = /(?:grand\s*total|net\s*payable|amount\s*due|bill\s*amount|total\s*amount|final\s*amount|net\s*amount|balance\s*due|paid\s*amount|total\s*rs|amt\s*payable|sale\s*amt|total\b|amount\b|amt\b|payable\b)/i;
  const strongTotalKeywords = /(?:grand\s*total|net\s*payable|amount\s*due|bill\s*amount|total\s*amount|final\s*amount|net\s*amount|paid\s*amount)/i;
  const ignoreLineKeywords = /(?:subtotal|sub\s*total|tax\s*amount|cgst|sgst|igst|vat\b|qty|quantity|vol\b|volume|ltr|litre|liter|density|rate\s*\/|price\s*\/|unit\s*price|discount|round\s*off|points|reward)/i;

  const extractNumberFromLine = (line) => {
    const currencyMatch = line.match(/(?:₹|rs\.?|inr|\$)\s*([\d,]+(?:\.\d{1,2})?)/i);
    if (currencyMatch) {
      const val = parseFloat(currencyMatch[1].replace(/,/g, ''));
      if (!isNaN(val) && val >= 1 && val < 5000000) return val;
    }

    const afterKeywordMatch = line.match(
      /(?:total|grand\s*total|net\s*payable|amount\s*due|bill\s*amount|total\s*amount|final\s*amount|net\s*amount|balance\s*due|paid\s*amount|sale\s*amt|amount|amt|payable)\s*[:=\-]?\s*(?:₹|rs\.?|inr|\$)?\s*([\d,]+(?:\.\d{1,2})?)/i
    );
    if (afterKeywordMatch) {
      const val = parseFloat(afterKeywordMatch[1].replace(/,/g, ''));
      if (!isNaN(val) && val >= 1 && val < 5000000) return val;
    }

    const decimalMatch = line.match(/\b([\d,]+\.\d{1,2})\b/);
    if (decimalMatch) {
      const val = parseFloat(decimalMatch[1].replace(/,/g, ''));
      if (!isNaN(val) && val >= 1 && val < 5000000) return val;
    }

    return null;
  };

  // Search backwards from the end of the receipt (where totals are usually located)
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (totalKeywords.test(line) && (!ignoreLineKeywords.test(line) || strongTotalKeywords.test(line))) {
      const val = extractNumberFromLine(line);
      if (val !== null) {
        amount = val;
        break;
      }
    }
  }

  // Fallback 1: Search total phrase across raw text
  if (!amount) {
    const totalMatch = rawText.match(
      /(?:grand\s*total|net\s*payable|amount\s*due|bill\s*amount|total\s*amount|final\s*amount|amount|amt)[^\d\n]{0,15}([\d,]+(?:\.\d{1,2})?)/i
    );
    if (totalMatch) {
      const val = parseFloat(totalMatch[1].replace(/,/g, ''));
      if (!isNaN(val) && val >= 1 && val < 5000000) amount = val;
    }
  }

  // Fallback 2: Look for prominent currency figures
  if (!amount) {
    const allMatches = rawText.match(/(?:₹|rs\.?|inr|\$)\s*([\d,]+(?:\.\d{1,2})?)/gi) || [];
    let max = 0;
    for (const m of allMatches) {
      const num = parseFloat(m.replace(/[^\d.]/g, ''));
      if (num > max && num < 1000000) max = num;
    }
    if (max >= 1) amount = max;
  }

  // Fallback 3: Largest decimal figure >= 1
  if (!amount) {
    const decimalMatches = rawText.match(/\b[\d,]+\.\d{2}\b/g) || [];
    let max = 0;
    for (const m of decimalMatches) {
      const num = parseFloat(m.replace(/,/g, ''));
      if (num >= 1 && num > max && num < 1000000) max = num;
    }
    if (max >= 1) amount = max;
  }

  // 2. DATE EXTRACTION
  let date = null;
  // Match DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD
  const dateMatch =
    rawText.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/) ||
    rawText.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/);

  if (dateMatch) {
    if (dateMatch[1].length === 4) {
      // YYYY-MM-DD
      const y = dateMatch[1];
      const m = dateMatch[2].padStart(2, '0');
      const d = dateMatch[3].padStart(2, '0');
      date = `${y}-${m}-${d}`;
    } else {
      // DD/MM/YYYY or MM/DD/YYYY
      const yr = dateMatch[3].length === 2 ? '20' + dateMatch[3] : dateMatch[3];
      const part1 = parseInt(dateMatch[1], 10);
      const part2 = parseInt(dateMatch[2], 10);

      // Distinguish DD/MM vs MM/DD
      let d = part1;
      let m = part2;
      if (part1 > 12 && part2 <= 12) {
        d = part1;
        m = part2;
      } else if (part2 > 12 && part1 <= 12) {
        d = part2;
        m = part1;
      }

      date = `${yr}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // 3. MERCHANT / VENDOR NAME EXTRACTION
  let merchant = '';
  const noiseRegex = /(tax|invoice|gstin|cin|tel|phone|welcome|date|time|bill\s*no|order\s*#|receipt|cashier|pos|token|customer|table)/i;

  for (const line of lines.slice(0, 6)) {
    if (!noiseRegex.test(line) && line.length >= 3 && line.length <= 40) {
      const cleaned = line.replace(/[^a-zA-Z0-9\s&'-]/g, '').trim();
      // Avoid purely numerical lines
      if (cleaned && !/^\d+$/.test(cleaned)) {
        merchant = cleaned;
        break;
      }
    }
  }

  // 4. CATEGORY INFERENCE
  let category = 'Shopping';
  const lower = rawText.toLowerCase();

  if (/coffee|latte|cafe|restaurant|muffin|burger|pizza|dining|swiggy|zomato|bakery|food|bar|bistro|diner|kitchen|shawarma|ice\s*cream|tea|snack/i.test(lower)) {
    category = 'Dining';
  } else if (/retail|mart|reliance|supermarket|grocery|groceries|dmart|big\s*basket|milk|bread|butter|fruits|vegetables|provisions|dal|rice/i.test(lower)) {
    category = 'Groceries';
  } else if (/pharmacy|chemist|hospital|apollo|medplus|clinic|tablet|capsule|medical|healthcare|medicine|dr\.|diagnostics|lab/i.test(lower)) {
    category = 'Medical';
  } else if (/petrol|fuel|diesel|gas|shell|hp|bpcl|indianoil|uber|ola|taxi|auto|toll|parking|metro|rail|flight|irctc|airline/i.test(lower)) {
    category = 'Transport';
  } else if (/electric|electricity|power|water|utility|broadband|wifi|internet|airtel|jio|vi\b|recharge|dth/i.test(lower)) {
    category = 'Utilities';
  } else if (/cinema|movie|theatre|pvr|inox|netflix|game|bowling|concert|show/i.test(lower)) {
    category = 'Entertainment';
  } else if (/apparel|clothing|fashion|mall|zara|h&m|pantaloons|trends|westside|footwear|shoes|amazon|flipkart|myntra/i.test(lower)) {
    category = 'Shopping';
  }

  // 5. PAYMENT METHOD DETECTION
  let paymentMethod = 'Online / UPI';
  if (/cash\s*tendered|paid\s*by\s*cash|payment\s*:\s*cash/i.test(lower) || (/\bcash\b/i.test(lower) && !/cashback|cash\s*memo/i.test(lower))) {
    paymentMethod = 'Cash';
  } else if (/card|visa|mastercard|debit|credit|amex|rupay|pos\s*sale/i.test(lower)) {
    paymentMethod = 'Credit / Debit Card';
  } else if (/upi|gpay|google\s*pay|phonepe|paytm|bhim|qr\s*code|scan\s*&\s*pay/i.test(lower)) {
    paymentMethod = 'Online / UPI';
  }

  return {
    amount,
    merchant: merchant || (category === 'Dining' ? 'Restaurant / Cafe' : 'Store Purchase'),
    date,
    category,
    paymentMethod,
    rawText
  };
};

const OCR_KEYS = [
  'helloworld',
  'K88892188488957',
  'K85215886488957',
  'K84519965988957'
];

/**
 * Scan an image using OCR.space API with automatic key failover
 * @param {string} base64Data - Base64 encoded image string (with or without data:image prefix)
 * @returns {Promise<{ success: boolean, data?: Object, error?: string }>}
 */
export const scanReceiptImage = async (base64Data) => {
  if (!base64Data) {
    return { success: false, error: 'No image data provided for receipt scanning.' };
  }

  const formattedBase64 = base64Data.startsWith('data:')
    ? base64Data
    : `data:image/jpeg;base64,${base64Data}`;

  let lastError = null;

  for (const key of OCR_KEYS) {
    try {
      const formData = new URLSearchParams();
      formData.append('apikey', key);
      formData.append('isOverlayRequired', 'false');
      formData.append('base64Image', formattedBase64);
      formData.append('language', 'eng');
      formData.append('scale', 'true');
      formData.append('OCREngine', '2'); // Fast & accurate receipts engine

      const response = await fetch('https://api.ocr.space/parse/image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: formData.toString(),
      });

      if (!response.ok) {
        continue;
      }

      const result = await response.json();

      if (result.IsErroredOnProcessing) {
        lastError = result.ErrorMessage?.[0] || 'OCR engine could not read the image.';
        continue;
      }

      const parsedText = result.ParsedResults?.[0]?.ParsedText || '';
      if (parsedText.trim()) {
        const extracted = parseReceiptText(parsedText);
        if (extracted.amount) {
          return {
            success: true,
            data: extracted
          };
        }
      }
    } catch (err) {
      lastError = err.message;
      console.warn(`[ReceiptScannerService] OCR scan attempt with key failed:`, err);
    }
  }

  // Gemini Vision Fallback if OCR.space failed or missed amount
  try {
    const apiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY;
    if (apiKey) {
      const match = formattedBase64.match(/^data:([^;]+);base64,(.+)$/);
      const mimeType = match ? match[1] : 'image/jpeg';
      const rawBase64 = match ? match[2] : base64Data;
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: 'Extract receipt details as JSON only: {"amount": <number>, "merchant": "<string>", "date": "<YYYY-MM-DD or null>", "category": "<Dining|Groceries|Transport|Utilities|Medical|Entertainment|Shopping|Other>", "paymentMethod": "<Online / UPI|Cash|Credit / Debit Card>"}'
                  },
                  { inline_data: { mime_type: mimeType, data: rawBase64 } }
                ]
              }
            ],
            generationConfig: { temperature: 0.1, maxOutputTokens: 256 }
          })
        }
      );
      if (res.ok) {
        const json = await res.json();
        const txt = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const jsonMatch = txt.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (parsed?.amount && Number(parsed.amount) > 0) {
            return {
              success: true,
              data: {
                amount: Number(parsed.amount),
                merchant: parsed.merchant || 'Store Purchase',
                date: parsed.date || null,
                category: parsed.category || 'Shopping',
                paymentMethod: parsed.paymentMethod || 'Online / UPI',
                rawText: txt
              }
            };
          }
        }
      }
    }
  } catch (visErr) {
    console.warn('[ReceiptScannerService] Gemini Vision fallback notice:', visErr);
  }

  return {
    success: false,
    error: lastError || 'Receipt scan failed. You can still manually enter transaction details.'
  };
};

