/**
 * Helpers & templates for setting up Android (MacroDroid) and iOS (Apple Shortcuts)
 * notification-to-Todoist transaction forwarding.
 */

export const TODOIST_TASKS_ENDPOINT = 'https://api.todoist.com/api/v1/tasks';

export const EMAIL_RECEIPT_FILTER_REGEX =
  'receipt|invoice|order|payment|charged|fattura|ricevuta|quittung|rechnung|reçu|€|\\$|CHF|£';

export function buildAndroidMacroPayloadTemplate(projectId: string): string {
  const cleanId = projectId.trim() || 'YOUR_SYNC_INBOX_PROJECT_ID';
  return JSON.stringify(
    {
      project_id: cleanId,
      content: JSON.stringify({
        source_os: 'android',
        app: '[not_app_name]',
        title: '[not_title]',
        notification: '[notification]',
        big_text: '[not_text_big]',
      }),
    },
    null,
    2,
  );
}

export function buildIosShortcutPayloadTemplate(projectId: string): string {
  const cleanId = projectId.trim() || 'YOUR_SYNC_INBOX_PROJECT_ID';
  return JSON.stringify(
    {
      project_id: cleanId,
      content: '{"amount": "[Amount]", "merchant": "[Merchant]", "card": "[Card or Account]", "date": "[Current Date ISO]"}',
    },
    null,
    2,
  );
}

interface MacroDroidHttpMacroOptions {
  macroName: string;
  description: string;
  guid: number;
  triggerSiguid: number;
  actionSiguid: number;
  appNames: string[];
  packageNames: string[];
  textFilter?: string;
  enableRegex?: boolean;
  todoistToken: string;
  contentBodyText: string;
}

/**
 * Builds a genuine MacroDroid 5.x Gson-serialized `.macro` JSON payload
 * (`NotificationTrigger` -> `HttpRequestAction` POST to Todoist).
 */
function buildMacroDroid5xJson(opts: MacroDroidHttpMacroOptions): string {
  const macroExport = {
    macroExportVersion: 1,
    macro: {
      m_GUID: opts.guid,
      m_name: opts.macroName,
      m_description: opts.description,
      m_descriptionOpen: true,
      m_category: 'Budget Tracker',
      m_enabled: true,
      m_isOrCondition: false,
      localVariables: [],
      m_triggerList: [
        {
          m_classType: 'NotificationTrigger',
          m_SIGUID: opts.triggerSiguid,
          m_isDisabled: false,
          m_isOrCondition: false,
          m_option: 0, // 0 = Notification Received
          m_applicationNameList: opts.appNames,
          m_packageNameList: opts.packageNames,
          m_textContent: opts.textFilter ?? '',
          enableRegex: Boolean(opts.enableRegex),
          m_ignoreCase: true,
          m_exactMatch: false,
          m_excludes: false,
          m_excludeApps: false,
          m_ignoreOngoing: true,
          m_supressMultiples: true,
          m_constraintList: [],
        },
      ],
      m_actionList: [
        {
          m_classType: 'HttpRequestAction',
          m_SIGUID: opts.actionSiguid,
          m_isDisabled: false,
          m_isOrCondition: false,
          m_constraintList: [],
          requestConfig: {
            urlToOpen: TODOIST_TASKS_ENDPOINT,
            requestType: 1, // 1 = POST
            contentType: 'application/json',
            contentBodyText: opts.contentBodyText,
            contentBodySource: 0,
            headerParams: [
              {
                paramName: 'Authorization',
                paramValue: `Bearer ${opts.todoistToken}`,
              },
              {
                paramName: 'Content-Type',
                paramValue: 'application/json',
              },
            ],
            queryParams: [],
            requestTimeOutSeconds: 15,
            blockNextAction: false,
            allowAnyCertificate: false,
            basicAuthEnabled: false,
            basicAuthUsername: '',
            basicAuthPassword: '',
            followRedirects: true,
            localFileUri: '',
            prettifyJson: false,
            saveReturnCodeToVariable: false,
            saveResponseType: 0,
          },
        },
      ],
      m_constraintList: [],
    },
    globalVariables: [],
  };

  return JSON.stringify(macroExport, null, 2);
}

/**
 * Generates an importable MacroDroid 5.x `.macro` file (NotificationTrigger -> HttpRequestAction)
 * for forwarding Google Wallet and banking notifications to the user's Todoist Sync Inbox.
 */
export function buildMacroDroidTemplateJson(todoistToken: string, inboxProjectId: string): string {
  const token = todoistToken.trim() || 'YOUR_TODOIST_API_TOKEN';
  const projectId = inboxProjectId.trim() || 'YOUR_SYNC_INBOX_PROJECT_ID';

  const contentBodyText = JSON.stringify({
    project_id: projectId,
    content: JSON.stringify({
      source_os: 'android',
      app: '[not_app_name]',
      title: '[not_title]',
      notification: '[notification]',
      big_text: '[not_text_big]',
    }),
  });

  return buildMacroDroid5xJson({
    macroName: 'Budget Tracker - Sync Payment Notification',
    description:
      'Forwards Google Wallet and banking notifications to your Todoist Sync Inbox. After importing, open the Notification Received trigger to add your own banking apps.',
    guid: -614289103847291,
    triggerSiguid: -614289103847292,
    actionSiguid: -614289103847293,
    appNames: ['Google Wallet', 'Revolut'],
    packageNames: ['com.google.android.apps.walletnfcrel', 'com.revolut.revolut'],
    todoistToken: token,
    contentBodyText,
  });
}

/**
 * Standardized JSON payload for forwarding email notifications from Android MacroDroid
 * (Gmail / Outlook / Mail app notification trigger -> no IMAP App Password needed).
 */
export function buildAndroidEmailNotificationPayloadTemplate(projectId: string): string {
  const cleanId = projectId.trim() || 'YOUR_SYNC_INBOX_PROJECT_ID';
  return JSON.stringify(
    {
      project_id: cleanId,
      content: JSON.stringify({
        source: 'email',
        source_os: 'android',
        app: '[not_app_name]',
        subject: '[not_title]',
        body: '[notification]',
        big_text: '[not_text_big]',
      }),
    },
    null,
    2,
  );
}

/**
 * Standardized JSON payload for MacroDroid's built-in "Email Received (IMAP)" trigger
 * (reads full email sender, subject, and body directly in the background).
 */
export function buildAndroidEmailImapPayloadTemplate(projectId: string): string {
  const cleanId = projectId.trim() || 'YOUR_SYNC_INBOX_PROJECT_ID';
  return JSON.stringify(
    {
      project_id: cleanId,
      content: JSON.stringify({
        source: 'email',
        source_os: 'android',
        from: '[email_from]',
        subject: '[email_subject]',
        body: '[email_body]',
      }),
    },
    null,
    2,
  );
}

/**
 * Generates an importable MacroDroid 5.x `.macro` file for automatic email receipt syncing
 * using Gmail/Outlook notification triggers filtered by receipt keywords.
 */
export function buildAndroidEmailMacroDroidTemplateJson(todoistToken: string, inboxProjectId: string): string {
  const token = todoistToken.trim() || 'YOUR_TODOIST_API_TOKEN';
  const projectId = inboxProjectId.trim() || 'YOUR_SYNC_INBOX_PROJECT_ID';

  const contentBodyText = JSON.stringify({
    project_id: projectId,
    content: JSON.stringify({
      source: 'email',
      source_os: 'android',
      app: '[not_app_name]',
      subject: '[not_title]',
      body: '[notification]',
      big_text: '[not_text_big]',
    }),
  });

  return buildMacroDroid5xJson({
    macroName: 'Budget Tracker - Sync Email Receipts',
    description:
      'Forwards receipt/invoice email notifications from Gmail, Outlook, or Spark to your Todoist Sync Inbox.',
    guid: -614289103847301,
    triggerSiguid: -614289103847302,
    actionSiguid: -614289103847303,
    appNames: ['Gmail', 'Outlook', 'Spark'],
    packageNames: ['com.google.android.gm', 'com.microsoft.office.outlook', 'com.readdle.spark'],
    textFilter: EMAIL_RECEIPT_FILTER_REGEX,
    enableRegex: true,
    todoistToken: token,
    contentBodyText,
  });
}

/**
 * Standardized JSON payload for Apple Shortcuts "Email" Personal Automation (iOS 17+ Run Immediately).
 */
export function buildIosEmailShortcutPayloadTemplate(projectId: string): string {
  const cleanId = projectId.trim() || 'YOUR_SYNC_INBOX_PROJECT_ID';
  return JSON.stringify(
    {
      project_id: cleanId,
      content: '{"source": "email", "from": "[Sender]", "subject": "[Subject]", "body": "[Email Content]", "date": "[Current Date ISO]"}',
    },
    null,
    2,
  );
}

/**
 * Zero-Todoist iOS Share Sheet Shortcut URL template that opens Budget Tracker locally via `#import=`.
 */
export function buildIosShareSheetUrlTemplate(appUrl: string): string {
  const cleanUrl = appUrl.replace(/#.*$/, '').replace(/\?.*$/, '');
  return `${cleanUrl}#import=[URL Encoded Shortcut Input]`;
}

// ─── Unified Vault Folder Inbox Templates (Zero Accounts, $0) ────────

export type OsPairId = 'mac-ios' | 'win-ios' | 'win-android' | 'mac-android';

/**
 * Single-line JSONL payload for Apple Shortcuts "Transaction" (Apple Pay) automation
 * using the built-in "Append to Text File" action pointing at `BudgetTracker/inbox/apple-pay.jsonl`.
 */
export function buildIosFolderApplePayTemplate(): string {
  return '{"source_os":"ios","amount":"[Amount]","merchant":"[Merchant]","card":"[Card or Pass]","date":"[Current Date ISO]"}';
}

/**
 * Single-line JSONL payload for a Capture-Only Siri Shortcut ("Hey Siri, log expense")
 * using "Ask for Input" -> "Append to Text File" at `BudgetTracker/inbox/siri.jsonl`.
 */
export function buildIosFolderSiriTemplate(): string {
  return '{"source_os":"ios","source":"siri","text":"[Provided Input]","date":"[Current Date ISO]"}';
}

/**
 * JSON payload for a Siri Shortcut ("Hey Siri, log expense") posting to Todoist.
 */
export function buildIosTodoistSiriPayloadTemplate(projectId: string): string {
  const cleanId = projectId.trim() || 'YOUR_SYNC_INBOX_PROJECT_ID';
  return JSON.stringify(
    {
      project_id: cleanId,
      content: '{"source_os": "ios", "source": "siri", "text": "[Provided Input]", "date": "[Current Date ISO]"}',
    },
    null,
    2,
  );
}

/**
 * JSON payload for Apple Shortcuts iOS 17+ Email automation -> "Save File"
 * into `BudgetTracker/inbox/email-[Current Date].json`.
 */
export function buildIosFolderEmailTemplate(): string {
  return JSON.stringify(
    {
      source: 'email',
      source_os: 'ios',
      from: '[Sender]',
      subject: '[Subject]',
      body: '[Email Content]',
      date: '[Current Date ISO]',
    },
    null,
    2,
  );
}

/**
 * JSON payload for the iPhone "Log Screen" Shortcut (Take Screenshot -> Extract Text from Image)
 * when saving a structured Dictionary/JSON into `BudgetTracker/inbox/`.
 */
export function buildIosFolderScreenTemplate(): string {
  return JSON.stringify(
    {
      source: 'screen',
      source_os: 'ios',
      body: '[Text from Image]',
      date: '[Current Date ISO]',
    },
    null,
    2,
  );
}

/**
 * JSON payload reference for the iPhone "Log Screen" Shortcut posting OCR text to Todoist.
 */
export function buildIosScreenTodoistPayloadTemplate(projectId: string): string {
  const cleanId = projectId.trim() || 'YOUR_SYNC_INBOX_PROJECT_ID';
  return JSON.stringify(
    {
      project_id: cleanId,
      content: '[Text from Image]',
    },
    null,
    2,
  );
}

interface MacroDroidFileMacroOptions {
  macroName: string;
  description: string;
  guid: number;
  triggerSiguid: number;
  actionSiguid: number;
  appNames: string[];
  packageNames: string[];
  textFilter?: string;
  enableRegex?: boolean;
  filePath: string;
  filename: string;
  logLineText: string;
}

/**
 * Builds a MacroDroid 5.x `.macro` file (`NotificationTrigger` -> `WriteToFileAction`)
 * that appends a JSONL capture directly to a local synced folder (Syncthing / DriveSync / OneSync)
 * with zero Todoist account required.
 */
function buildMacroDroid5xFileJson(opts: MacroDroidFileMacroOptions): string {
  const macroExport = {
    macroExportVersion: 1,
    macro: {
      m_GUID: opts.guid,
      m_name: opts.macroName,
      m_description: opts.description,
      m_descriptionOpen: true,
      m_category: 'Budget Tracker',
      m_enabled: true,
      m_isOrCondition: false,
      localVariables: [],
      m_triggerList: [
        {
          m_classType: 'NotificationTrigger',
          m_SIGUID: opts.triggerSiguid,
          m_isDisabled: false,
          m_isOrCondition: false,
          m_option: 0,
          m_applicationNameList: opts.appNames,
          m_packageNameList: opts.packageNames,
          m_textContent: opts.textFilter ?? '',
          enableRegex: Boolean(opts.enableRegex),
          m_ignoreCase: true,
          m_exactMatch: false,
          m_excludes: false,
          m_excludeApps: false,
          m_ignoreOngoing: true,
          m_supressMultiples: true,
          m_constraintList: [],
        },
      ],
      m_actionList: [
        {
          m_classType: 'WriteToFileAction',
          m_SIGUID: opts.actionSiguid,
          m_isDisabled: false,
          m_isOrCondition: false,
          m_constraintList: [],
          m_path: opts.filePath,
          m_filename: opts.filename,
          m_logText: opts.logLineText,
          m_append: true,
          m_prepend: false,
        },
      ],
      m_constraintList: [],
    },
    globalVariables: [],
  };
  return JSON.stringify(macroExport, null, 2);
}

/**
 * Generates a MacroDroid 5.x `.macro` file that appends Google Wallet & banking
 * notifications to a local synced `BudgetTracker/inbox/android-payments.jsonl` file.
 */
export function buildAndroidFolderMacroDroidTemplateJson(folderPath = '/BudgetTracker/inbox'): string {
  const logLineText = JSON.stringify({
    source_os: 'android',
    app: '[not_app_name]',
    title: '[not_title]',
    notification: '[notification]',
    big_text: '[not_text_big]',
    date: '[year]-[month_digit]-[dayofmonth]T[hour]:[minute]:[second]',
  });

  return buildMacroDroid5xFileJson({
    macroName: 'Budget Tracker - Folder Sync Payment Notification',
    description:
      'Appends Google Wallet & banking notifications (including expanded text) as JSONL into your synced BudgetTracker/inbox folder (works with Syncthing, DriveSync, OneSync, or FolderSync — zero Todoist account needed). After importing, pick your synced inbox folder inside the Write to File action.',
    guid: -614289103847401,
    triggerSiguid: -614289103847402,
    actionSiguid: -614289103847403,
    appNames: ['Google Wallet', 'Revolut'],
    packageNames: ['com.google.android.apps.walletnfcrel', 'com.revolut.revolut'],
    filePath: folderPath,
    filename: 'android-payments.jsonl',
    logLineText: `${logLineText}\n`,
  });
}

/**
 * Generates a MacroDroid 5.x `.macro` file that appends receipt email notifications
 * to a local synced `BudgetTracker/inbox/android-emails.jsonl` file.
 */
export function buildAndroidFolderEmailMacroDroidTemplateJson(folderPath = '/BudgetTracker/inbox'): string {
  const logLineText = JSON.stringify({
    source: 'email',
    source_os: 'android',
    app: '[not_app_name]',
    subject: '[not_title]',
    body: '[notification]',
    big_text: '[not_text_big]',
    date: '[year]-[month_digit]-[dayofmonth]T[hour]:[minute]:[second]',
  });

  return buildMacroDroid5xFileJson({
    macroName: 'Budget Tracker - Folder Sync Email Receipts',
    description:
      'Appends receipt/invoice email notifications (including expanded text) from Gmail, Outlook, or Spark into your synced BudgetTracker/inbox folder.',
    guid: -614289103847411,
    triggerSiguid: -614289103847412,
    actionSiguid: -614289103847413,
    appNames: ['Gmail', 'Outlook', 'Spark'],
    packageNames: ['com.google.android.gm', 'com.microsoft.office.outlook', 'com.readdle.spark'],
    textFilter: EMAIL_RECEIPT_FILTER_REGEX,
    enableRegex: true,
    filePath: folderPath,
    filename: 'android-emails.jsonl',
    logLineText: `${logLineText}\n`,
  });
}

/**
 * Generates a MacroDroid 5.x `.macro` file that reads the current screen via Android
 * Accessibility (Quick Settings tile -> 1s pause -> Read Screen Contents) and saves a
 * per-capture `.txt` file into `BudgetTracker/inbox/`.
 */
export function buildAndroidFolderScreenMacroDroidTemplateJson(folderPath = '/BudgetTracker/inbox'): string {
  const macroExport = {
    macroExportVersion: 1,
    macro: {
      m_GUID: -614289103847421,
      m_name: 'Budget Tracker - Read Screen (OCR)',
      m_description:
        'Reads visible text from any checkout, banking, or receipt screen when you tap its Quick Settings tile, then saves it to your synced BudgetTracker/inbox folder. After importing: enable MacroDroid Accessibility permission, add the tile to Android Quick Settings, and confirm the target folder in Write to File.',
      m_descriptionOpen: true,
      m_category: 'Budget Tracker',
      m_enabled: true,
      m_isOrCondition: false,
      localVariables: [
        {
          isActionBlockWorkingVar: false,
          isLocalVar: true,
          isSecure: false,
          m_booleanValue: false,
          m_decimalValue: 0.0,
          m_intValue: 0,
          m_name: 'bt_screen',
          m_stringValue: '',
          m_type: 4, // 4 = Dictionary (used by ReadScreenContentsAction)
          excludeFromLog: false,
        },
      ],
      m_triggerList: [
        {
          m_classType: 'QuickSettingsTileTrigger',
          m_SIGUID: -614289103847422,
          m_isDisabled: false,
          m_isOrCondition: false,
          disableLogging: false,
          m_constraintList: [],
        },
      ],
      m_actionList: [
        {
          m_classType: 'PauseAction',
          m_SIGUID: -614289103847423,
          m_isDisabled: false,
          m_isOrCondition: false,
          m_delayInSeconds: 1,
          m_delayInMilliSeconds: 0,
          m_useAlarm: false,
          unitForVariables: 0,
          m_constraintList: [],
        },
        {
          m_classType: 'ReadScreenContentsAction',
          m_SIGUID: -614289103847424,
          m_isDisabled: false,
          m_isOrCondition: false,
          variableName: 'bt_screen',
          m_constraintList: [],
        },
        {
          m_classType: 'WriteToFileAction',
          m_SIGUID: -614289103847425,
          m_isDisabled: false,
          m_isOrCondition: false,
          m_constraintList: [],
          m_path: folderPath,
          m_filename: 'android-screen-[year]-[month_digit]-[dayofmonth]_[hour]-[minute]-[second].txt',
          m_logText:
            'source: screen\nsource_os: android\ndate: [year]-[month_digit]-[dayofmonth]T[hour]:[minute]:[second]\nbody: [lv=bt_screen]\n',
          m_append: false,
          m_prepend: false,
        },
      ],
      m_constraintList: [],
    },
    globalVariables: [],
  };
  return JSON.stringify(macroExport, null, 2);
}

/**
 * Generates a MacroDroid 5.x `.macro` file that reads the current screen via Android
 * Accessibility (Quick Settings tile -> 1s pause -> Read Screen Contents) and forwards
 * the captured text to your Todoist Sync Inbox.
 */
export function buildAndroidTodoistScreenMacroDroidTemplateJson(
  todoistToken: string,
  inboxProjectId: string,
): string {
  const token = todoistToken.trim() || 'YOUR_TODOIST_API_TOKEN';
  const projectId = inboxProjectId.trim() || 'YOUR_SYNC_INBOX_PROJECT_ID';

  const contentBodyText = JSON.stringify({
    project_id: projectId,
    content: '[lv=bt_screen]',
  });

  const macroExport = {
    macroExportVersion: 1,
    macro: {
      m_GUID: -614289103847431,
      m_name: 'Budget Tracker - Read Screen to Todoist (OCR)',
      m_description:
        'Reads visible text from any checkout, banking, or receipt screen when you tap its Quick Settings tile, then sends it to your Todoist Sync Inbox. After importing: enable MacroDroid Accessibility permission and add the tile to Android Quick Settings.',
      m_descriptionOpen: true,
      m_category: 'Budget Tracker',
      m_enabled: true,
      m_isOrCondition: false,
      localVariables: [
        {
          isActionBlockWorkingVar: false,
          isLocalVar: true,
          isSecure: false,
          m_booleanValue: false,
          m_decimalValue: 0.0,
          m_intValue: 0,
          m_name: 'bt_screen',
          m_stringValue: '',
          m_type: 4, // 4 = Dictionary (used by ReadScreenContentsAction)
          excludeFromLog: false,
        },
      ],
      m_triggerList: [
        {
          m_classType: 'QuickSettingsTileTrigger',
          m_SIGUID: -614289103847432,
          m_isDisabled: false,
          m_isOrCondition: false,
          disableLogging: false,
          m_constraintList: [],
        },
      ],
      m_actionList: [
        {
          m_classType: 'PauseAction',
          m_SIGUID: -614289103847433,
          m_isDisabled: false,
          m_isOrCondition: false,
          m_delayInSeconds: 1,
          m_delayInMilliSeconds: 0,
          m_useAlarm: false,
          unitForVariables: 0,
          m_constraintList: [],
        },
        {
          m_classType: 'ReadScreenContentsAction',
          m_SIGUID: -614289103847434,
          m_isDisabled: false,
          m_isOrCondition: false,
          variableName: 'bt_screen',
          m_constraintList: [],
        },
        {
          m_classType: 'HttpRequestAction',
          m_SIGUID: -614289103847435,
          m_isDisabled: false,
          m_isOrCondition: false,
          m_constraintList: [],
          requestConfig: {
            urlToOpen: TODOIST_TASKS_ENDPOINT,
            requestType: 1,
            contentType: 'application/json',
            contentBodyText,
            contentBodySource: 0,
            headerParams: [
              {
                paramName: 'Authorization',
                paramValue: `Bearer ${token}`,
              },
              {
                paramName: 'Content-Type',
                paramValue: 'application/json',
              },
            ],
            queryParams: [],
            requestTimeOutSeconds: 15,
            blockNextAction: false,
            allowAnyCertificate: false,
            basicAuthEnabled: false,
            basicAuthUsername: '',
            basicAuthPassword: '',
            followRedirects: true,
            localFileUri: '',
            prettifyJson: false,
            saveReturnCodeToVariable: false,
            saveResponseType: 0,
          },
        },
      ],
      m_constraintList: [],
    },
    globalVariables: [],
  };
  return JSON.stringify(macroExport, null, 2);
}
