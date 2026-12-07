import { DEFAULT_KEYWORD_MAP } from './categorizer';
import { convertCurrency } from './currency-service';
import type { Currency, Project, ProjectItem, Transaction, TransactionType } from './types';

export type EstimateMatchReason = 'name' | 'category' | 'keyword' | 'history' | 'emergency-fallback';
export type ProjectItemMatchReason = 'exact-price' | 'close-price' | 'name' | 'category';

export interface ProjectMatchOptions {
  /** When true (default), uses explicit `category` tags on estimates and project items for matching. */
  useProjectCategories?: boolean;
}

export interface ProjectSuggestion {
  project: Project;
  recommendedEstimate?: ProjectItem;
  estimateMatchReason?: EstimateMatchReason;
  /** Other eligible estimate budgets in this project (excluding recommendedEstimate) */
  otherEstimates: ProjectItem[];
  /** Number of days spanned by the project's date range, if both start and end are set */
  rangeDays?: number;
  score: number;
}

export interface ProjectItemMatch {
  project: Project;
  item: ProjectItem;
  parentEstimate?: ProjectItem;
  score: number;
  relAmountDiff: number;
  absAmountDiff: number;
  reasons: ProjectItemMatchReason[];
  withinProjectDates: boolean;
}

export interface ProjectMatchInput {
  id?: string;
  description: string;
  originalDescription?: string;
  amount?: number;
  currency?: Currency;
  type: TransactionType;
  date: string;
  category?: string;
  projectId?: string;
  ignored?: boolean;
}

const DAY_MS = 86_400_000;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'payment', 'purchase', 'card',
  'pos', 'pay', 'twint', 'visa', 'mastercard', 'debit', 'credit', 'budget',
  'estimate', 'estimated', 'misc', 'other', 'general', 'total', 'expense',
  'del', 'della', 'dello', 'degli', 'delle', 'con', 'per', 'nel', 'nella',
  'der', 'die', 'das', 'und', 'mit', 'von', 'fur', 'für',
  'les', 'des', 'une', 'pour', 'avec', 'chez',
]);

interface SemanticGroup {
  id: string;
  categories: string[];
  keywords: string[];
}

const SEMANTIC_GROUPS: SemanticGroup[] = [
  {
    id: 'meals',
    categories: ['dining', 'food', 'groceries', 'meals', 'restaurant', 'restaurants'],
    keywords: [
      'meal', 'meals', 'food', 'dining', 'lunch', 'dinner', 'breakfast', 'brunch',
      'eat', 'eating', 'restaurant', 'ristorante', 'trattoria', 'osteria', 'pizzeria',
      'pizza', 'cafe', 'café', 'coffee', 'caffè', 'espresso', 'bar', 'pub', 'bistro',
      'bakery', 'pasticceria', 'snack', 'snacks', 'drink', 'drinks', 'catering',
      'takeaway', 'deliveroo', 'ubereats', 'just eat', 'mcdonald', 'burger',
      'starbucks', 'sushi', 'gelato', 'kebab', 'sandwich', 'pasta', 'bäckerei',
      'cena', 'pranzo', 'colazione', 'essen', 'repas', 'per diem', 'subsistence',
      'grocery', 'groceries', 'supermarket', 'coop', 'migros', 'denner', 'aldi', 'lidl',
    ],
  },
  {
    id: 'flights',
    categories: ['flights', 'airfare'],
    keywords: [
      'flight', 'flights', 'airfare', 'airline', 'airport', 'flughafen',
      'swiss', 'lufthansa', 'easyjet', 'ryanair', 'delta', 'united', 'klm',
      'air france', 'ita airways', 'british airways', 'boarding', 'baggage',
      'volo', 'voli', 'flug', 'flüge', 'avion',
    ],
  },
  {
    id: 'transport',
    categories: ['transport', 'transportation', 'travel', 'commute'],
    keywords: [
      'transport', 'transportation', 'transit', 'train', 'sbb', 'zvv', 'metro',
      'subway', 'underground', 'bus', 'tram', 'taxi', 'uber', 'lyft', 'bolt',
      'cab', 'shuttle', 'parking', 'fuel', 'gas', 'petrol', 'toll', 'car rental',
      'rental', 'hertz', 'sixt', 'avis', 'europcar', 'trainline', 'bahn', 'db',
      'trenitalia', 'italo', 'sncf', 'commute', 'mobility', 'trasporti',
    ],
  },
  {
    id: 'accommodation',
    categories: ['housing', 'lodging', 'accommodation', 'hotel'],
    keywords: [
      'hotel', 'hostel', 'airbnb', 'booking', 'lodging', 'accommodation',
      'accommodations', 'stay', 'room', 'resort', 'motel', 'albergo',
      'unterkunft', 'hébergement', 'alloggio', 'marriott', 'hilton', 'ibis',
      'novotel', 'hyatt', 'sheraton',
    ],
  },
  {
    id: 'conference',
    categories: ['conference', 'education', 'work', 'business'],
    keywords: [
      'conference', 'registration', 'fee', 'fees', 'badge', 'pass', 'workshop',
      'seminar', 'summit', 'symposium', 'poster', 'printing', 'ticket', 'tickets',
      'membership', 'iscrizione',
    ],
  },
  {
    id: 'entertainment',
    categories: ['entertainment', 'activities', 'leisure'],
    keywords: [
      'entertainment', 'activity', 'activities', 'museum', 'tour', 'excursion',
      'concert', 'show', 'cinema', 'theater', 'theatre', 'park', 'spa', 'club',
      'event', 'attraction', 'sightseeing', 'leisure', 'fun', 'nightlife',
    ],
  },
  {
    id: 'shopping',
    categories: ['shopping', 'supplies', 'gear'],
    keywords: [
      'shopping', 'souvenir', 'souvenirs', 'gift', 'gifts', 'clothes', 'clothing',
      'gear', 'supplies', 'merch', 'store', 'shop', 'amazon', 'zalando', 'apple',
    ],
  },
  {
    id: 'health',
    categories: ['health', 'medical', 'pharmacy'],
    keywords: [
      'pharmacy', 'apotheke', 'farmacia', 'doctor', 'clinic', 'medical',
      'medicine', 'health', 'insurance', 'hospital',
    ],
  },
];

function normalizeIsoDate(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  const match = dateStr.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(w => w.length >= 2 && !STOP_WORDS.has(w));
}

function parseDateMs(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * Returns true if `dateStr` (YYYY-MM-DD) falls within the project's configured start/end date range.
 * Projects without either startDate or endDate never match.
 */
export function isDateWithinProject(dateStr: string, project: Project): boolean {
  const date = normalizeIsoDate(dateStr);
  if (!date) return false;

  const start = normalizeIsoDate(project.startDate);
  const end = normalizeIsoDate(project.endDate);
  if (!start && !end) return false;

  if (start && end) {
    const low = start <= end ? start : end;
    const high = start <= end ? end : start;
    return date >= low && date <= high;
  }
  if (start) {
    return date >= start;
  }
  return date <= end!;
}

/**
 * Returns true if a non-archived project has dates configured and is active on `dateStr` (defaults to today).
 */
export function isProjectActiveOnDate(project: Project, dateStr?: string): boolean {
  if (project.archived) return false;
  const target = dateStr ?? new Date().toISOString().slice(0, 10);
  return isDateWithinProject(target, project);
}

function textMatchesKeyword(lowerText: string, tokens: Set<string>, keyword: string): boolean {
  const kw = keyword.toLowerCase();
  if (kw.includes(' ')) {
    return lowerText.includes(kw);
  }
  if (tokens.has(kw)) return true;
  // Allow prefix/substring match for longer keywords (e.g. "restaurants" <-> "restaurant")
  if (kw.length >= 4) {
    for (const token of tokens) {
      if (token.startsWith(kw) || (token.length >= 4 && kw.startsWith(token))) {
        return true;
      }
    }
  }
  return false;
}

function detectSemanticGroupsFromText(text: string): Set<string> {
  const matched = new Set<string>();
  const lower = text.toLowerCase().trim();
  if (!lower) return matched;
  const tokens = new Set(tokenize(lower));

  for (const group of SEMANTIC_GROUPS) {
    const hitCat = group.categories.some(c => textMatchesKeyword(lower, tokens, c));
    if (hitCat) {
      matched.add(group.id);
      continue;
    }
    const hitKw = group.keywords.some(kw => textMatchesKeyword(lower, tokens, kw));
    if (hitKw) {
      matched.add(group.id);
    }
  }
  return matched;
}

function inferCategoryFromDefaultKeywords(description: string): string | undefined {
  const lower = description.toLowerCase();
  for (const [kw, cat] of Object.entries(DEFAULT_KEYWORD_MAP)) {
    if (lower.includes(kw.toLowerCase())) {
      return cat;
    }
  }
  return undefined;
}

function scoreEstimateForTransaction(
  tx: ProjectMatchInput,
  estimate: ProjectItem,
  allTransactions: Transaction[],
  options?: ProjectMatchOptions,
): { score: number; reason?: EstimateMatchReason } {
  const estDesc = estimate.description.trim();
  const useProjectCategories = options?.useProjectCategories ?? true;
  const estCategory = useProjectCategories ? (estimate.category?.trim() || '') : '';
  const estCategoryLower = estCategory.toLowerCase();

  if (!estDesc && !estCategory) return { score: 0 };

  const estLower = estDesc.toLowerCase();
  const estTokens = new Set(tokenize(estDesc));

  const txTexts = [tx.description, tx.originalDescription].filter(
    (s): s is string => Boolean(s && s.trim()),
  );
  const txCombined = txTexts.join(' ');
  const txLower = txCombined.toLowerCase();
  const txTokens = new Set(tokenize(txCombined));

  const txCategory = (
    tx.category?.trim() ||
    inferCategoryFromDefaultKeywords(txCombined) ||
    ''
  ).trim();
  const txCategoryLower = txCategory.toLowerCase();

  let score = 0;
  let reason: EstimateMatchReason | undefined;

  // 0. Explicit category tag match on the estimate (strongest signal when enabled)
  if (estCategoryLower && txCategoryLower) {
    if (estCategoryLower === txCategoryLower) {
      score += 85;
      reason = 'category';
    } else if (
      estCategoryLower.length >= 3 &&
      txCategoryLower.length >= 3 &&
      (estCategoryLower.includes(txCategoryLower) || txCategoryLower.includes(estCategoryLower))
    ) {
      score += 65;
      reason = 'category';
    }
  }

  // 1. Direct name / token match between transaction text/category and estimate description
  const directTextHit =
    (estLower.length >= 3 && txLower.includes(estLower)) ||
    (txCategoryLower.length >= 3 && estLower.length >= 3 && (estLower.includes(txCategoryLower) || txCategoryLower.includes(estLower))) ||
    Array.from(estTokens).some(tok => tok.length >= 3 && txTokens.has(tok));

  if (directTextHit) {
    score += 55;
    if (!reason) reason = 'name';
  }

  // 2. Semantic group match (e.g. Dining / "Starbucks" / "Lunch" <-> "Meals" / "Food", or estimate's category tag)
  const estGroups = detectSemanticGroupsFromText(
    estCategory ? `${estDesc} ${estCategory}` : estDesc,
  );
  if (estGroups.size > 0) {
    const catGroups = txCategory ? detectSemanticGroupsFromText(txCategory) : new Set<string>();
    const descGroups = detectSemanticGroupsFromText(txCombined);

    let matchedByCat = false;
    let matchedByKw = false;
    for (const g of estGroups) {
      if (catGroups.has(g)) matchedByCat = true;
      if (descGroups.has(g)) matchedByKw = true;
    }

    if (matchedByCat) {
      score += 40;
      if (!reason) reason = 'category';
    }
    if (matchedByKw) {
      score += 35;
      if (!reason) reason = 'keyword';
    }
  }

  // 3. Historical pattern: other transactions already assigned to this exact estimate budget
  if (allTransactions.length > 0) {
    const linkedTxs = allTransactions.filter(
      other =>
        other.id !== tx.id &&
        other.estimateBudgetId === estimate.id &&
        !other.ignored,
    );
    if (linkedTxs.length > 0) {
      if (
        txCategoryLower &&
        linkedTxs.some(other => other.category?.trim().toLowerCase() === txCategoryLower)
      ) {
        score += 30;
        if (!reason) reason = 'history';
      }
      const hasWordOverlap = linkedTxs.some(other => {
        const otherTokens = tokenize(`${other.description} ${other.originalDescription ?? ''}`);
        return otherTokens.some(tok => tok.length >= 3 && txTokens.has(tok));
      });
      if (hasWordOverlap) {
        score += 25;
        if (!reason) reason = 'history';
      }
    }
  }

  return { score, reason };
}

/**
 * Finds matching active projects (and optional recommended sub-budget / estimate)
 * for a transaction whose date falls within the project's start/end dates.
 */
export function findProjectSuggestionsForTransaction(
  tx: ProjectMatchInput,
  projects: Project[],
  projectItems: ProjectItem[],
  allTransactions: Transaction[] = [],
  options?: ProjectMatchOptions,
): ProjectSuggestion[] {
  if (tx.ignored || tx.projectId) return [];

  const txNormDate = normalizeIsoDate(tx.date);
  if (!txNormDate) return [];

  const txTokens = new Set(tokenize(`${tx.description} ${tx.originalDescription ?? ''}`));
  const suggestions: ProjectSuggestion[] = [];

  for (const project of projects) {
    if (project.archived) continue;
    if (!isDateWithinProject(txNormDate, project)) continue;

    const start = normalizeIsoDate(project.startDate);
    const end = normalizeIsoDate(project.endDate);
    let rangeDays: number | undefined;
    let score = 50;

    if (start && end) {
      const low = start <= end ? start : end;
      const high = start <= end ? end : start;
      rangeDays = Math.round((parseDateMs(high) - parseDateMs(low)) / DAY_MS) + 1;
      // More specific (shorter) date ranges rank higher than long multi-month projects
      score += 30 + Math.max(0, 30 - Math.min(rangeDays, 30));
    } else {
      // Open-ended range still matches, but ranks below bounded event ranges
      score += 10;
    }

    // Slight boost if project name overlaps with transaction text
    const projTokens = tokenize(project.name);
    if (projTokens.some(tok => tok.length >= 3 && txTokens.has(tok))) {
      score += 20;
    }

    const eligibleEstimates = projectItems.filter(
      item =>
        item.projectId === project.id &&
        item.isEstimate &&
        !item.ignored &&
        !item.closed &&
        item.type === tx.type,
    );

    // Emergency estimates are excluded from normal scoring so they never steal matches
    // from category/name/keyword/history estimates; they act strictly as a fallback target.
    const normalEstimates = eligibleEstimates.filter(e => !e.isEmergency);
    const emergencyEstimate = eligibleEstimates.find(e => e.isEmergency);

    let bestEstimate: ProjectItem | undefined;
    let bestEstimateScore = 0;
    let bestEstimateReason: EstimateMatchReason | undefined;

    for (const est of normalEstimates) {
      const evaluated = scoreEstimateForTransaction(tx, est, allTransactions, options);
      if (evaluated.score > bestEstimateScore) {
        bestEstimateScore = evaluated.score;
        bestEstimate = est;
        bestEstimateReason = evaluated.reason;
      }
    }

    if (bestEstimate && bestEstimateScore > 0) {
      score += Math.min(bestEstimateScore, 40);
    }

    let recommendedEstimate: ProjectItem | undefined;
    let estimateMatchReason: EstimateMatchReason | undefined;
    let otherEstimates: ProjectItem[];

    if (bestEstimate && bestEstimateScore > 0) {
      recommendedEstimate = bestEstimate;
      estimateMatchReason = bestEstimateReason;
      otherEstimates = [
        ...normalEstimates.filter(e => e.id !== bestEstimate!.id),
        ...(emergencyEstimate ? [emergencyEstimate] : []),
      ];
    } else if (emergencyEstimate) {
      recommendedEstimate = emergencyEstimate;
      estimateMatchReason = 'emergency-fallback';
      otherEstimates = normalEstimates;
    } else {
      recommendedEstimate = undefined;
      estimateMatchReason = undefined;
      otherEstimates = normalEstimates;
    }

    suggestions.push({
      project,
      recommendedEstimate,
      estimateMatchReason,
      otherEstimates,
      rangeDays,
      score,
    });
  }

  suggestions.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const aRange = a.rangeDays ?? Infinity;
    const bRange = b.rangeDays ?? Infinity;
    if (aRange !== bRange) return aRange - bRange;
    return a.project.name.localeCompare(b.project.name);
  });

  return suggestions;
}

/**
 * Returns the single best matching project suggestion for a transaction, or null if none match.
 */
export function findBestProjectSuggestion(
  tx: ProjectMatchInput,
  projects: Project[],
  projectItems: ProjectItem[],
  allTransactions: Transaction[] = [],
  options?: ProjectMatchOptions,
): ProjectSuggestion | null {
  const matches = findProjectSuggestionsForTransaction(tx, projects, projectItems, allTransactions, options);
  return matches.length > 0 ? matches[0] : null;
}

const ITEM_EXACT_PRICE_REL_TOLERANCE = 0.01; // 1%
const ITEM_EXACT_PRICE_ABS_TOLERANCE = 0.05; // 0.05 units
const ITEM_CLOSE_PRICE_CATEGORY_TOLERANCE = 0.15; // ±15%
const ITEM_CLOSE_PRICE_NAME_TOLERANCE = 0.20; // ±20%
const PRE_PROJECT_EXACT_PRICE_WINDOW_DAYS = 90;

function evaluateItemNameSimilarity(
  txTexts: string[],
  itemDesc: string,
): 'exact' | 'substring' | 'word' | 'none' {
  const itemNorm = itemDesc.toLowerCase().trim();
  if (!itemNorm) return 'none';

  for (const raw of txTexts) {
    const t = raw.toLowerCase().trim();
    if (t === itemNorm) return 'exact';
  }
  for (const raw of txTexts) {
    const t = raw.toLowerCase().trim();
    if ((itemNorm.length >= 3 && t.includes(itemNorm)) || (t.length >= 3 && itemNorm.includes(t))) {
      return 'substring';
    }
  }
  const itemTokens = new Set(tokenize(itemDesc).filter(w => w.length >= 3));
  if (itemTokens.size > 0) {
    for (const raw of txTexts) {
      for (const tok of tokenize(raw)) {
        if (tok.length >= 3 && itemTokens.has(tok)) return 'word';
      }
    }
  }
  return 'none';
}

/**
 * Finds unpaid, unlinked planned ProjectItems (both sub-items under an estimate and standalone
 * project items) that match an incoming transaction by price, name, and/or category.
 * Works both within a project's date range and outside it (e.g., tickets booked ahead of a trip)
 * when there is strong price + name/category/proximity evidence.
 */
export function findMatchingProjectItems(
  tx: ProjectMatchInput,
  projects: Project[],
  projectItems: ProjectItem[],
  options?: ProjectMatchOptions,
): ProjectItemMatch[] {
  if (tx.ignored) return [];
  if (tx.amount === undefined || tx.amount <= 0 || !tx.currency) return [];

  const txNormDate = normalizeIsoDate(tx.date);
  const txDateMs = txNormDate ? parseDateMs(txNormDate) : null;
  const useProjectCategories = options?.useProjectCategories ?? true;

  const projectById = new Map<string, Project>();
  for (const p of projects) {
    if (!p.archived && !p.ignored) {
      projectById.set(p.id, p);
    }
  }

  const estimateById = new Map<string, ProjectItem>();
  for (const pi of projectItems) {
    if (pi.isEstimate && !pi.ignored) {
      estimateById.set(pi.id, pi);
    }
  }

  const txTexts = [tx.description, tx.originalDescription].filter(
    (s): s is string => Boolean(s && s.trim()),
  );
  const txCombined = txTexts.join(' ');
  const txTokens = new Set(tokenize(txCombined));
  const txCategory = (
    tx.category?.trim() ||
    inferCategoryFromDefaultKeywords(txCombined) ||
    ''
  ).trim();
  const txCategoryLower = txCategory.toLowerCase();

  const matches: ProjectItemMatch[] = [];

  for (const item of projectItems) {
    if (item.isEstimate || item.paid || item.ignored || item.linkedTransactionId) continue;
    if (item.type !== tx.type) continue;
    if (item.amount <= 0) continue;

    // If the transaction is already linked to a specific project, only suggest items in that same project
    if (tx.projectId && item.projectId !== tx.projectId) continue;

    const project = projectById.get(item.projectId);
    if (!project) continue;

    const parentEstimate = item.parentEstimateId ? estimateById.get(item.parentEstimateId) : undefined;
    if (item.parentEstimateId && !parentEstimate) {
      // Parent estimate was ignored or deleted
      const rawParent = projectItems.find(pi => pi.id === item.parentEstimateId);
      if (rawParent?.ignored) continue;
    }

    const convertedTxAmount = tx.currency === item.currency
      ? tx.amount
      : convertCurrency(tx.amount, tx.currency, item.currency);

    const absAmountDiff = Math.abs(convertedTxAmount - item.amount);
    const relAmountDiff = item.amount > 0 ? absAmountDiff / item.amount : Infinity;

    const isExactPrice =
      absAmountDiff <= ITEM_EXACT_PRICE_ABS_TOLERANCE ||
      relAmountDiff <= ITEM_EXACT_PRICE_REL_TOLERANCE;
    const isClosePrice15 = relAmountDiff <= ITEM_CLOSE_PRICE_CATEGORY_TOLERANCE;
    const isClosePrice20 = relAmountDiff <= ITEM_CLOSE_PRICE_NAME_TOLERANCE;

    const nameMatch = evaluateItemNameSimilarity(txTexts, item.description);

    const effectiveItemCategory = useProjectCategories
      ? (item.category?.trim() || parentEstimate?.category?.trim() || '')
      : '';
    const sameCategory = Boolean(
      txCategoryLower &&
      effectiveItemCategory &&
      effectiveItemCategory.toLowerCase() === txCategoryLower,
    );

    const withinProjectDates = txNormDate ? isDateWithinProject(txNormDate, project) : false;

    // Check if transaction is within 90 days before project start (e.g. booking tickets ahead of a trip)
    // or within ±14 days of the item's own expected date
    let isPreProjectWindow = false;
    let isNearItemDate = false;
    if (!withinProjectDates && txDateMs !== null) {
      const projStart = normalizeIsoDate(project.startDate);
      if (projStart) {
        const daysBeforeStart = (parseDateMs(projStart) - txDateMs) / DAY_MS;
        if (daysBeforeStart >= 0 && daysBeforeStart <= PRE_PROJECT_EXACT_PRICE_WINDOW_DAYS) {
          isPreProjectWindow = true;
        }
      }
      // Also check item's own expected date if present (±14 days)
      const itemNormDate = normalizeIsoDate(item.date);
      if (itemNormDate) {
        const itemDayDiff = Math.abs(txDateMs - parseDateMs(itemNormDate)) / DAY_MS;
        if (itemDayDiff <= 14) {
          isPreProjectWindow = true;
          isNearItemDate = true;
        }
      }
    }

    const projTokens = tokenize(project.name);
    const projectNameInTx = projTokens.some(tok => tok.length >= 3 && txTokens.has(tok));

    let matched = false;
    if (withinProjectDates) {
      matched =
        isExactPrice ||
        (nameMatch !== 'none' && isClosePrice20) ||
        (sameCategory && isClosePrice15);
    } else {
      // Outside project dates: require stronger evidence to avoid false positives
      matched =
        (isExactPrice && (nameMatch !== 'none' || sameCategory || projectNameInTx || isPreProjectWindow)) ||
        (nameMatch !== 'none' && isClosePrice20) ||
        (sameCategory && isClosePrice15 && isNearItemDate);
    }

    if (!matched) continue;

    const reasons: ProjectItemMatchReason[] = [];
    let score = 0;

    if (isExactPrice) {
      reasons.push('exact-price');
      score += 55;
    } else if (isClosePrice20) {
      reasons.push('close-price');
      score += Math.round(25 * Math.max(0, 1 - relAmountDiff / ITEM_CLOSE_PRICE_NAME_TOLERANCE));
    }

    if (nameMatch === 'exact') {
      reasons.push('name');
      score += 40;
    } else if (nameMatch === 'substring') {
      reasons.push('name');
      score += 28;
    } else if (nameMatch === 'word') {
      reasons.push('name');
      score += 18;
    }

    if (sameCategory) {
      reasons.push('category');
      score += 25;
    }

    if (withinProjectDates) {
      score += 20;
    } else if (isPreProjectWindow) {
      score += 10;
    }

    if (projectNameInTx) {
      score += 12;
    }

    if (parentEstimate) {
      score += 5;
    }

    matches.push({
      project,
      item,
      parentEstimate,
      score,
      relAmountDiff,
      absAmountDiff,
      reasons,
      withinProjectDates,
    });
  }

  matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.relAmountDiff - b.relAmountDiff;
  });

  return matches;
}

/**
 * Returns the single best matching unpaid ProjectItem for an incoming transaction, or null if none match.
 */
export function findBestProjectItemMatch(
  tx: ProjectMatchInput,
  projects: Project[],
  projectItems: ProjectItem[],
  options?: ProjectMatchOptions,
): ProjectItemMatch | null {
  const matches = findMatchingProjectItems(tx, projects, projectItems, options);
  return matches.length > 0 ? matches[0] : null;
}

export function formatProjectItemMatchReason(reason: ProjectItemMatchReason): string {
  switch (reason) {
    case 'exact-price':
      return 'Exact price';
    case 'close-price':
      return 'Similar price';
    case 'name':
      return 'Name';
    case 'category':
      return 'Category';
  }
}
