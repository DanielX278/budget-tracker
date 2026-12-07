import { toast } from 'sonner';
import type { Transaction, Currency, Account, RecurringTransaction, Project, ProjectItem } from './types';
import { getBaseCurrency } from './currency-service';
import { createInMemoryDedupeStore, getDefaultDedupeStore, ingestCapture } from './capturePipeline';

let isSyncing = false;

interface TodoistTask {
  id: string;
  content: string;
  added_at?: string;
  created_at?: string;
  created?: string;
  created_date?: string;
  due?: {
    date: string;
    datetime?: string;
    timezone?: string;
  } | null;
}

export interface TodoistSyncSummary {
  importedCount: number;
  duplicateCount: number;
  ignoredCount: number;
  skipped?: boolean;
  error?: string;
}

export async function fetchTodoistInbox(
  addTransaction: (tx: Omit<Transaction, 'id'>) => string | void,
  accounts: Account[],
  updateAccount: (account: Account) => void,
  manualMode: boolean = false,
  explicitToken?: string,
  explicitProjectId?: string,
  explicitAiToken?: string,
  explicitAiModel?: string,
  categoryNames?: string[],
  defaultCurrency?: Currency,
  recurringTransactions?: RecurringTransaction[],
  existingTransactions?: Transaction[],
  projects?: Project[],
  projectItems?: ProjectItem[],
  useProjectCategories: boolean = true,
): Promise<TodoistSyncSummary> {
  const hasLocalStorage = typeof localStorage !== 'undefined';
  const token = explicitToken !== undefined ? explicitToken : (hasLocalStorage ? localStorage.getItem('budgetTracker_todoistToken') : null);
  const projectId = explicitProjectId !== undefined ? explicitProjectId : (hasLocalStorage ? localStorage.getItem('budgetTracker_todoistInboxId') : null);
  const aiToken = explicitAiToken !== undefined ? explicitAiToken : (hasLocalStorage ? (localStorage.getItem('budgetTracker_aiToken') || undefined) : undefined);
  const aiModel = explicitAiModel !== undefined ? explicitAiModel : (hasLocalStorage ? (localStorage.getItem('budgetTracker_aiModel') || undefined) : undefined);
  const baseCurrency = defaultCurrency ?? getBaseCurrency();

  if (!token || !projectId) {
    if (manualMode) toast.error('Token or Inbox Project ID is missing in settings.');
    return { importedCount: 0, duplicateCount: 0, ignoredCount: 0, skipped: true };
  }

  if (isSyncing) {
    if (manualMode) toast.info('Sync is already in progress...');
    return { importedCount: 0, duplicateCount: 0, ignoredCount: 0, skipped: true };
  }

  isSyncing = true;

  try {
    const response = await fetch(`https://api.todoist.com/api/v1/tasks?project_id=${encodeURIComponent(projectId)}`, {
      headers: {
        'Authorization': `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      if (manualMode) {
        toast.error(`Todoist API Error: ${response.status} ${errorText}`);
      }
      return {
        importedCount: 0,
        duplicateCount: 0,
        ignoredCount: 0,
        error: `HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as unknown;
    const tasks = (Array.isArray(data) ? data : ((data as Record<string, unknown>)?.results || [])) as TodoistTask[];

    if (tasks.length === 0) {
      if (manualMode) toast.info('No new tasks found in Todoist Inbox.');
      return { importedCount: 0, duplicateCount: 0, ignoredCount: 0 };
    }

    let importedCount = 0;
    let duplicateCount = 0;
    const ignoredMessages: string[] = [];

    // When SQLite isn't initialized (e.g. standalone unit tests), keep a per-batch dedupe store
    const fallbackDedupeStore = getDefaultDedupeStore() ? undefined : createInMemoryDedupeStore();

    for (const task of tasks) {
      const text = task.content.trim();
      if (!text) continue;

      if (importedCount > 0 && aiToken) {
        // Gentle throttle only when AI key is configured to stay inside free-tier RPM limits
        await new Promise(res => setTimeout(res, 350));
      }

      const result = await ingestCapture(
        {
          id: `todoist:${task.id}`,
          channel: 'todoist',
          kind: 'text',
          rawText: text,
          dateCandidates: [
            task.added_at,
            task.created_at,
            task.created,
            task.created_date,
            task.due?.date,
          ],
          timestampCandidates: [
            task.added_at,
            task.created_at,
            task.created,
            task.created_date,
            task.due?.datetime,
          ],
          strictEmailFilter: true,
          aiToken,
          aiModel,
          silentToast: true,
        },
        {
          addTransaction,
          accounts,
          updateAccount,
          categoryNames,
          defaultCurrency: baseCurrency,
          recurringTransactions,
          transactions: existingTransactions,
          projects,
          projectItems,
          useProjectCategories,
          dedupeStore: fallbackDedupeStore,
        },
      );

      if (result.status === 'unparseable') {
        ignoredMessages.push(text);
        continue;
      }

      // Close imported or duplicate task in Todoist so it is never re-fetched
      await fetch(`https://api.todoist.com/api/v1/tasks/${encodeURIComponent(task.id)}/close`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
      });

      if (result.status === 'duplicate') {
        duplicateCount++;
      } else {
        importedCount++;
      }
    }

    if (importedCount > 0) {
      toast.success(
        `Imported ${importedCount} transaction${importedCount > 1 ? 's' : ''} from Todoist Inbox${
          duplicateCount > 0 ? ` (${duplicateCount} duplicate${duplicateCount > 1 ? 's' : ''} skipped)` : ''
        }`,
      );
    } else if (manualMode && duplicateCount > 0) {
      toast.info(`Skipped ${duplicateCount} duplicate task${duplicateCount > 1 ? 's' : ''} in Todoist Inbox.`);
    } else if (manualMode && ignoredMessages.length > 0) {
      toast.error(`Found ${ignoredMessages.length} task(s) but could not parse them. Use '<type> <amount> [description]' or JSON.`);
    }

    return {
      importedCount,
      duplicateCount,
      ignoredCount: ignoredMessages.length,
    };
  } catch (error) {
    console.error('Todoist Inbox sync error:', error);
    if (manualMode) toast.error('Network error during Todoist Inbox sync.');
    return {
      importedCount: 0,
      duplicateCount: 0,
      ignoredCount: 0,
      error: error instanceof Error ? error.message : 'Network error',
    };
  } finally {
    isSyncing = false;
  }
}
