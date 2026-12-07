export const CATEGORIES = [
  'Groceries',
  'Dining',
  'Transport',
  'Entertainment',
  'Shopping',
  'Health',
  'Utilities',
  'Housing',
  'Other',
];

export const DEFAULT_AI_MODEL: string =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_DEFAULT_AI_MODEL) ||
  'gemini-2.5-flash-lite';

export const DEFAULT_KEYWORD_MAP: Record<string, string> = {
  // Groceries
  'denner': 'Groceries',
  'conad': 'Groceries',
  'esselunga': 'Groceries',
  'coop': 'Groceries',
  'migros': 'Groceries',
  'aldi': 'Groceries',
  'lidl': 'Groceries',
  'carrefour': 'Groceries',
  'eurospin': 'Groceries',
  'tesco': 'Groceries',
  'sainsbury': 'Groceries',
  'walmart': 'Groceries',
  'target': 'Groceries',
  'trader joe': 'Groceries',
  'whole foods': 'Groceries',
  'rewe': 'Groceries',
  'edeka': 'Groceries',
  'mercadona': 'Groceries',
  'auchan': 'Groceries',

  // Transport
  'sbb': 'Transport',
  'zvv': 'Transport',
  'uber': 'Transport',
  'lyft': 'Transport',
  'bolt': 'Transport',
  'flughafen': 'Transport',
  'trainline': 'Transport',
  'ryanair': 'Transport',
  'easyjet': 'Transport',

  // Entertainment
  'spotify': 'Entertainment',
  'netflix': 'Entertainment',
  'cinema': 'Entertainment',
  'youtube': 'Entertainment',
  'disney': 'Entertainment',

  // Health
  'pharmacy': 'Health',
  'med': 'Health',
  'apotheke': 'Health',

  // Housing & Shopping
  'ikea': 'Housing',
  'amazon': 'Shopping',
  'zalando': 'Shopping',
  'apple': 'Shopping',
  'booking': 'Transport',
  'airbnb': 'Housing',

  // Dining
  'restaurant': 'Dining',
  'mcdonald': 'Dining',
  'burger king': 'Dining',
  'starbucks': 'Dining',
  'deliveroo': 'Dining',
  'ubereats': 'Dining',
  'just eat': 'Dining',
};

const STORAGE_KEY = 'budgetTracker_keywordMap';

export function hasBuiltInAiToken(): boolean {
  // Never bundle shared API keys into public static builds; users supply their own free key in Settings.
  return false;
}

export function getEffectiveAiToken(explicitToken?: string): string {
  if (explicitToken && explicitToken.trim()) return explicitToken.trim();
  if (typeof localStorage !== 'undefined') {
    const stored = localStorage.getItem('budgetTracker_aiToken');
    if (stored && stored.trim()) return stored.trim();
  }
  return '';
}

export function getEffectiveAiModel(explicitModel?: string): string {
  const raw =
    (explicitModel && explicitModel.trim()) ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('budgetTracker_aiModel')?.trim() : '') ||
    '';

  if (!raw || raw === 'gemini-1.5-flash') {
    return DEFAULT_AI_MODEL;
  }
  return raw;
}

export function getKeywordMap(): Record<string, string> {
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error('Failed to parse saved keyword map', e);
      }
    }
  }
  return DEFAULT_KEYWORD_MAP;
}

export function setKeywordMap(map: Record<string, string>) {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  }
}

export interface CategorizationResult {
  category: string;
  source: 'keyword' | 'ai' | 'fallback';
  matchedKeyword?: string;
  modelUsed?: string;
  error?: string;
}

function resolveCategoryList(categoryNames?: string[]): string[] {
  const list = (categoryNames ?? [])
    .map(c => c.trim())
    .filter(Boolean);
  return list.length > 0 ? list : CATEGORIES;
}

function matchCategoryResponse(rawText: string, categoriesList: string[]): string | undefined {
  const cleaned = rawText.trim().toLowerCase();
  if (!cleaned) return undefined;
  const exact = categoriesList.find(c => c.toLowerCase() === cleaned);
  if (exact) return exact;
  // Sort longest-first so e.g. "Dining Out" matches before "Dining"
  const byLength = [...categoriesList].sort((a, b) => b.length - a.length);
  return byLength.find(c => cleaned.includes(c.toLowerCase()));
}

export async function categorizeTransactionDetailed(
  description: string,
  aiToken?: string,
  aiModel?: string,
  categoryNames?: string[],
): Promise<CategorizationResult> {
  const lowerDesc = description.toLowerCase();
  const keywordMap = getKeywordMap();
  const categoriesList = resolveCategoryList(categoryNames);

  // 1. Keyword mapping
  for (const [keyword, category] of Object.entries(keywordMap)) {
    if (lowerDesc.includes(keyword.toLowerCase())) {
      const canonical =
        categoriesList.find(c => c.toLowerCase() === category.toLowerCase()) ?? category;
      return {
        category: canonical,
        source: 'keyword',
        matchedKeyword: keyword,
      };
    }
  }

  // 2. AI Fallback
  const effectiveToken = getEffectiveAiToken(aiToken);
  const effectiveModel = getEffectiveAiModel(aiModel);

  if (!effectiveToken) {
    return { category: 'Other', source: 'fallback' };
  }

  try {
    const prompt = `Classify this merchant or transaction description: "${description}".
Available categories: ${categoriesList.join(', ')}.
Output ONLY the single best matching category name from the list above.
No punctuation, no explanations.`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(effectiveModel)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': effectiveToken,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 60,
          },
        }),
      },
    );

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      const msg = (errData as { error?: { message?: string } })?.error?.message || response.statusText;
      console.error('Categorization AI API error:', response.status, msg);
      return { category: 'Other', source: 'fallback', modelUsed: effectiveModel, error: `${response.status} ${msg}` };
    }

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
    const matchedCategory = matchCategoryResponse(text, categoriesList);

    if (matchedCategory) {
      return { category: matchedCategory, source: 'ai', modelUsed: effectiveModel };
    }
    return {
      category: 'Other',
      source: 'fallback',
      modelUsed: effectiveModel,
      error: text ? `Unrecognized model output: "${text}"` : 'Empty model response',
    };
  } catch (err) {
    console.error('Error calling AI to categorize:', err);
    return {
      category: 'Other',
      source: 'fallback',
      modelUsed: effectiveModel,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function categorizeTransaction(
  description: string,
  aiToken?: string,
  aiModel?: string,
  categoryNames?: string[],
): Promise<string> {
  const result = await categorizeTransactionDetailed(description, aiToken, aiModel, categoryNames);
  return result.category;
}

export async function testAICategorization(
  description: string,
  aiToken?: string,
  aiModel?: string,
  categoryNames?: string[],
): Promise<CategorizationResult> {
  const effectiveToken = getEffectiveAiToken(aiToken);
  if (!effectiveToken) {
    throw new Error('No Google AI Studio API Key configured. Add your free key in Settings → Sync & AI.');
  }
  const effectiveModel = getEffectiveAiModel(aiModel);
  const categoriesList = resolveCategoryList(categoryNames);

  const prompt = `Classify this merchant or transaction description: "${description}".
Available categories: ${categoriesList.join(', ')}.
Output ONLY the single best matching category name from the list above.
No punctuation, no explanations.`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(effectiveModel)}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': effectiveToken,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 60,
        },
      }),
    },
  );

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const message = (errorData as { error?: { message?: string } })?.error?.message || response.statusText;
    throw new Error(`AI API error: ${response.status} ${message}`);
  }

  const data = await response.json();
  if (!data.candidates || data.candidates.length === 0) {
    throw new Error('AI returned no candidates (possible safety/region block).');
  }

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
  const matchedCategory = matchCategoryResponse(text, categoriesList);
  if (!matchedCategory) {
    throw new Error(`AI responded with an unknown category: "${text}"`);
  }

  return {
    category: matchedCategory,
    source: 'ai',
    modelUsed: effectiveModel,
  };
}

export async function listAIStudioModels(aiToken?: string): Promise<string[]> {
  const effectiveToken = getEffectiveAiToken(aiToken);
  if (!effectiveToken) {
    throw new Error('Please enter a Google AI Studio API Key first.');
  }

  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
    headers: {
      'x-goog-api-key': effectiveToken,
    },
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const message = (errorData as { error?: { message?: string } })?.error?.message || response.statusText;
    throw new Error(`API error: ${response.status} ${message}`);
  }

  const data = await response.json();
  const models = (data.models || []) as Array<{ name: string; supportedGenerationMethods?: string[] }>;

  return models
    .filter(m => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
    .map(m => m.name.replace(/^models\//, ''))
    .filter(name => name.includes('gemini') || name.includes('gemma'));
}
