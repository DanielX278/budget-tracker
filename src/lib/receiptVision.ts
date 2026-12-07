import { identifyAccountForTransaction } from './account-matcher';
import { getEffectiveAiModel, getEffectiveAiToken } from './categorizer';
import type { ParsedNotificationResult } from './notificationParser';
import type { Account, Currency, TransactionType } from './types';
import { SUPPORTED_CURRENCIES } from './types';

/**
 * Parses the strict JSON output returned by Gemini Vision for a receipt photo or screenshot.
 * Exported as a pure function for unit testing.
 */
export function parseVisionJsonResponse(
  rawText: string,
  options: { defaultCurrency: Currency; accounts: Account[]; accountHint?: string },
): ParsedNotificationResult | null {
  if (!rawText || !rawText.trim()) return null;

  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;

  try {
    const parsed = JSON.parse(jsonMatch[0]) as {
      amount?: number | string;
      currency?: string;
      description?: string;
      merchant?: string;
      type?: string;
      date?: string;
      accountName?: string;
      accountHint?: string;
    };

    const rawAmount = typeof parsed.amount === 'string'
      ? Number(parsed.amount.replace(/[^\d.-]/g, ''))
      : Number(parsed.amount);

    if (!Number.isFinite(rawAmount) || rawAmount <= 0) return null;

    const rawCurrency = (parsed.currency ?? '').trim().toUpperCase();
    const currency: Currency = (SUPPORTED_CURRENCIES as string[]).includes(rawCurrency)
      ? (rawCurrency as Currency)
      : options.defaultCurrency;

    const rawType = (parsed.type ?? 'expense').toLowerCase().trim();
    const type: TransactionType =
      rawType === 'revenue' || rawType === 'income'
        ? 'revenue'
        : rawType === 'investment'
          ? 'investment'
          : 'expense';

    const description = (parsed.description || parsed.merchant || 'Receipt').trim().slice(0, 80);

    const rawDate = typeof parsed.date === 'string' ? parsed.date.trim() : '';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : undefined;

    const combinedHint = (options.accountHint || parsed.accountName || parsed.accountHint || '').trim();
    const matchedAccount = combinedHint
      ? identifyAccountForTransaction({ description: combinedHint }, options.accounts)
      : undefined;

    return {
      amount: Math.round(rawAmount * 100) / 100,
      currency,
      description: description || 'Receipt',
      type,
      date,
      matchedAccount,
      accountHint: combinedHint || undefined,
      format: 'ai_extracted',
    };
  } catch {
    return null;
  }
}

/**
 * Extracts transaction details from a receipt image, PDF document, or voice memo
 * using the app's configured Google AI Studio (Gemini) API key and model.
 */
export async function parseReceiptMediaWithAI(
  base64Data: string,
  mimeType: string,
  options: {
    defaultCurrency: Currency;
    accounts: Account[];
    accountHint?: string;
    noteText?: string;
    aiToken?: string;
    aiModel?: string;
  },
): Promise<ParsedNotificationResult | null> {
  const token = getEffectiveAiToken(options.aiToken);
  if (!token) return null;

  const model = getEffectiveAiModel(options.aiModel);
  const accountNames = options.accounts.map(a => `${a.name} (${a.currency})`).join(', ') || 'None';
  const noteContext = options.noteText?.trim()
    ? `\nOptional user note: "${options.noteText.trim()}"`
    : '';

  const normalizedMime = (mimeType || 'image/jpeg').toLowerCase();
  const intro = normalizedMime.startsWith('audio/')
    ? 'Transcribe this spoken expense or income note and extract the transaction details.'
    : normalizedMime === 'application/pdf'
      ? 'Extract the transaction details from this PDF receipt, bill, or invoice.'
      : 'Extract the transaction details from this receipt photo or payment screenshot.';

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const prompt = `${intro}${noteContext}
Today's date is ${todayStr}.
Available user accounts: ${accountNames}.
Default currency if none is visible or mentioned: ${options.defaultCurrency}.

Return ONLY valid JSON (no markdown, no explanation):
{
  "amount": 12.50,
  "currency": "CHF",
  "description": "Short merchant or store name",
  "type": "expense",
  "date": "YYYY-MM-DD or empty string if not visible",
  "accountName": "matching account name from list or empty string"
}
Rules:
- Use the FINAL grand total paid (not subtotal, tax, or change).
- For European receipt dates like DD/MM/YY or DD.MM.YYYY, interpret day first (DD/MM/YYYY). Never return a date after ${todayStr}.
- If this is a refund or incoming payment, set "type" to "revenue".
- If no clear amount is present, return {"amount": 0}.`;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': token,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: mimeType || 'image/jpeg',
                    data: base64Data,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 200,
          },
        }),
      },
    );

    if (!response.ok) return null;
    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    return parseVisionJsonResponse(raw, {
      defaultCurrency: options.defaultCurrency,
      accounts: options.accounts,
      accountHint: options.accountHint,
    });
  } catch {
    return null;
  }
}

/**
 * Extracts transaction details from a receipt photo or bank/email screenshot
 * using the app's configured Google AI Studio (Gemini) API key and model.
 */
export async function parseReceiptImageWithAI(
  imageBase64: string,
  mimeType: string,
  options: {
    defaultCurrency: Currency;
    accounts: Account[];
    accountHint?: string;
    noteText?: string;
    aiToken?: string;
    aiModel?: string;
  },
): Promise<ParsedNotificationResult | null> {
  return parseReceiptMediaWithAI(imageBase64, mimeType || 'image/jpeg', options);
}
