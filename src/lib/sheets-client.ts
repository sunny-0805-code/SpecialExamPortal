import { google, type sheets_v4 } from "googleapis";
import {
  ALL_TAB_NAMES,
  SHEET_HEADERS,
  type SheetTabName,
} from "@/lib/sheets-schema";

export class SheetsConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SheetsConfigError";
  }
}

export interface SheetsEnvConfig {
  mode: "apps_script" | "service_account";
  spreadsheetId: string;
  appsScriptUrl?: string;
  clientEmail?: string;
  privateKey?: string;
}

export function getSheetsConfig(): SheetsEnvConfig {
  const spreadsheetId = process.env.GOOGLE_SHEET_ID?.trim() || "";
  const appsScriptUrl = process.env.GOOGLE_APPS_SCRIPT_URL?.trim() || "";
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() || "";
  const rawPrivateKey = process.env.GOOGLE_PRIVATE_KEY?.trim() || "";

  if (appsScriptUrl) {
    return {
      mode: "apps_script",
      spreadsheetId,
      appsScriptUrl,
    };
  }

  const missing: string[] = [];
  if (!spreadsheetId) missing.push("GOOGLE_SHEET_ID");
  if (!clientEmail) missing.push("GOOGLE_SERVICE_ACCOUNT_EMAIL");
  if (!rawPrivateKey) missing.push("GOOGLE_PRIVATE_KEY");

  if (missing.length > 0) {
    throw new SheetsConfigError(
      `Configure GOOGLE_APPS_SCRIPT_URL or Google Service Account env vars (${missing.join(", ")}).`
    );
  }

  const privateKey = rawPrivateKey
    .replace(/^"|"$/g, "")
    .replace(/\\n/g, "\n");

  return {
    mode: "service_account",
    spreadsheetId,
    clientEmail,
    privateKey,
  };
}

export function isSheetsConfigured(): boolean {
  try {
    getSheetsConfig();
    return true;
  } catch {
    return false;
  }
}

interface CacheEntry {
  rows: string[][];
  fetchedAt: number;
}

interface GlobalSheetsState {
  sheetsApi?: sheets_v4.Sheets;
  cacheKey?: string;
  tabCache: Map<SheetTabName, CacheEntry>;
  writeQueue: Promise<unknown>;
}

const globalForSheets = globalThis as unknown as {
  __sepSheetsState?: GlobalSheetsState;
};

function getGlobalState(): GlobalSheetsState {
  if (!globalForSheets.__sepSheetsState) {
    globalForSheets.__sepSheetsState = {
      tabCache: new Map(),
      writeQueue: Promise.resolve(),
    };
  }
  return globalForSheets.__sepSheetsState;
}

const CACHE_TTL_MS = 12_000;

async function callAppsScript<T>(payload: Record<string, unknown>): Promise<T> {
  const cfg = getSheetsConfig();
  if (!cfg.appsScriptUrl) {
    throw new SheetsConfigError("GOOGLE_APPS_SCRIPT_URL is not configured.");
  }

  const res = await fetch(cfg.appsScriptUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...payload,
      sheetId: cfg.spreadsheetId || undefined,
    }),
    redirect: "follow",
    cache: "no-store",
  });

  const text = await res.text();
  if (text.includes("Script function not found: doPost") || text.includes("Script function not found: doGet")) {
    throw new Error(
      "Apps Script Web App is missing doGet/doPost handlers. Paste google-apps-script/Code.gs into your Apps Script project and deploy a new version."
    );
  }

  let parsed: { ok?: boolean; error?: string } & T;
  try {
    parsed = JSON.parse(text) as { ok?: boolean; error?: string } & T;
  } catch {
    throw new Error(
      `Apps Script returned non-JSON response (HTTP ${res.status}): ${text.slice(0, 220)}`
    );
  }

  if (!res.ok || parsed.ok === false) {
    throw new Error(parsed.error || `Apps Script error (HTTP ${res.status})`);
  }

  return parsed;
}

export function getSheetsApiClient(): {
  sheets: sheets_v4.Sheets;
  spreadsheetId: string;
} {
  const config = getSheetsConfig();
  if (config.mode !== "service_account" || !config.clientEmail || !config.privateKey) {
    throw new SheetsConfigError("Service Account credentials are not configured.");
  }

  const state = getGlobalState();
  const key = `${config.spreadsheetId}:${config.clientEmail}`;

  if (!state.sheetsApi || state.cacheKey !== key) {
    const auth = new google.auth.JWT({
      email: config.clientEmail,
      key: config.privateKey,
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
    state.sheetsApi = google.sheets({ version: "v4", auth });
    state.cacheKey = key;
  }

  return { sheets: state.sheetsApi, spreadsheetId: config.spreadsheetId };
}

export function invalidateSheetCache(tabs?: SheetTabName[]): void {
  const state = getGlobalState();
  if (!tabs || tabs.length === 0) {
    state.tabCache.clear();
    return;
  }
  for (const tab of tabs) {
    state.tabCache.delete(tab);
  }
}

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const state = getGlobalState();
  const next = state.writeQueue.then(task, task);
  state.writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

/**
 * Batch-fetches multiple tabs in a single request,
 * serving fresh cached entries where available.
 */
export async function batchGetTabs(
  tabs: SheetTabName[],
  forceRefresh = false
): Promise<Record<SheetTabName, string[][]>> {
  const state = getGlobalState();
  const now = Date.now();
  const result = {} as Record<SheetTabName, string[][]>;
  const missingTabs: SheetTabName[] = [];

  for (const tab of tabs) {
    const cached = state.tabCache.get(tab);
    if (!forceRefresh && cached && now - cached.fetchedAt < CACHE_TTL_MS) {
      result[tab] = cached.rows;
    } else {
      missingTabs.push(tab);
    }
  }

  if (missingTabs.length === 0) {
    return result;
  }

  const cfg = getSheetsConfig();
  if (cfg.mode === "apps_script") {
    const res = await callAppsScript<{
      data: Record<string, string[][]>;
    }>({
      action: "batchGet",
      tabs: missingTabs,
    });
    const fetchedAt = Date.now();
    for (const tab of missingTabs) {
      const rows = res.data?.[tab] || [];
      state.tabCache.set(tab, { rows, fetchedAt });
      result[tab] = rows;
    }
    return result;
  }

  const { sheets, spreadsheetId } = getSheetsApiClient();
  const ranges = missingTabs.map((t) => `${t}!A1:Z`);
  const response = await sheets.spreadsheets.values.batchGet({
    spreadsheetId,
    ranges,
    majorDimension: "ROWS",
  });

  const valueRanges = response.data.valueRanges || [];
  const fetchedAt = Date.now();
  missingTabs.forEach((tab, idx) => {
    const rawValues = (valueRanges[idx]?.values as string[][] | undefined) || [];
    state.tabCache.set(tab, { rows: rawValues, fetchedAt });
    result[tab] = rawValues;
  });

  return result;
}

export async function getTabRows(
  tab: SheetTabName,
  forceRefresh = false
): Promise<string[][]> {
  const res = await batchGetTabs([tab], forceRefresh);
  return res[tab] || [];
}

/**
 * Appends rows to a tab and invalidates its cache inside the write queue.
 */
export async function appendTabRows(
  tab: SheetTabName,
  rows: (string | number | boolean)[][]
): Promise<void> {
  if (rows.length === 0) return;
  await enqueueWrite(async () => {
    const cfg = getSheetsConfig();
    if (cfg.mode === "apps_script") {
      await callAppsScript({
        action: "appendRows",
        tab,
        rows: rows.map((row) => row.map((cell) => String(cell ?? ""))),
      });
      invalidateSheetCache([tab]);
      return;
    }

    const { sheets, spreadsheetId } = getSheetsApiClient();
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: `${tab}!A1`,
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      requestBody: {
        values: rows.map((row) => row.map((cell) => String(cell ?? ""))),
      },
    });
    invalidateSheetCache([tab]);
  });
}

/**
 * Performs a batched update across arbitrary tab ranges in a single API call.
 */
export async function batchUpdateRanges(
  updates: Array<{ range: string; values: (string | number | boolean)[][] }>,
  tabsToInvalidate: SheetTabName[]
): Promise<void> {
  if (updates.length === 0) return;
  await enqueueWrite(async () => {
    const cfg = getSheetsConfig();
    if (cfg.mode === "apps_script") {
      await callAppsScript({
        action: "batchUpdate",
        updates: updates.map((u) => ({
          range: u.range,
          values: u.values.map((row) => row.map((cell) => String(cell ?? ""))),
        })),
      });
      invalidateSheetCache(tabsToInvalidate);
      return;
    }

    const { sheets, spreadsheetId } = getSheetsApiClient();
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: "RAW",
        data: updates.map((u) => ({
          range: u.range,
          majorDimension: "ROWS",
          values: u.values.map((row) => row.map((cell) => String(cell ?? ""))),
        })),
      },
    });
    invalidateSheetCache(tabsToInvalidate);
  });
}

/**
 * Replaces all rows of a tab (header + data) cleanly when rewriting/deleting rows.
 */
export async function replaceTabRows(
  tab: SheetTabName,
  dataRows: (string | number | boolean)[][]
): Promise<void> {
  await enqueueWrite(async () => {
    const header = [...SHEET_HEADERS[tab]];
    const normalized = dataRows.map((row) =>
      row.map((cell) => String(cell ?? ""))
    );
    const cfg = getSheetsConfig();
    if (cfg.mode === "apps_script") {
      await callAppsScript({
        action: "replaceTabRows",
        tab,
        header,
        dataRows: normalized,
      });
      invalidateSheetCache([tab]);
      return;
    }

    const { sheets, spreadsheetId } = getSheetsApiClient();
    await sheets.spreadsheets.values.clear({
      spreadsheetId,
      range: `${tab}!A1:Z`,
    });
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `${tab}!A1`,
      valueInputOption: "RAW",
      requestBody: {
        values: [header, ...normalized],
      },
    });
    invalidateSheetCache([tab]);
  });
}

export interface InitializeTabsReport {
  spreadsheetTitle: string;
  createdTabs: SheetTabName[];
  existingTabs: SheetTabName[];
  headersUpdated: SheetTabName[];
}

/**
 * Inspects the connected Google Spreadsheet and creates any missing tabs
 * plus writes/verifies the exact header rows and basic header formatting.
 */
export async function initializeSpreadsheetTabs(): Promise<InitializeTabsReport> {
  return enqueueWrite(async () => {
    const cfg = getSheetsConfig();
    if (cfg.mode === "apps_script") {
      const res = await callAppsScript<{ report: InitializeTabsReport }>({
        action: "initialize",
      });
      invalidateSheetCache();
      return res.report;
    }

    const { sheets, spreadsheetId } = getSheetsApiClient();
    const meta = await sheets.spreadsheets.get({
      spreadsheetId,
      fields: "properties.title,sheets(properties(sheetId,title))",
    });

    const spreadsheetTitle =
      meta.data.properties?.title || "SPECIAL EXAMINATION PORTAL";
    const existingMap = new Map<string, number>();
    for (const sheet of meta.data.sheets || []) {
      if (
        sheet.properties?.title &&
        sheet.properties.sheetId !== undefined &&
        sheet.properties.sheetId !== null
      ) {
        existingMap.set(sheet.properties.title, sheet.properties.sheetId);
      }
    }

    const createdTabs: SheetTabName[] = [];
    const existingTabs: SheetTabName[] = [];
    const requests: sheets_v4.Schema$Request[] = [];

    for (const tab of ALL_TAB_NAMES) {
      if (existingMap.has(tab)) {
        existingTabs.push(tab);
      } else {
        createdTabs.push(tab);
        requests.push({
          addSheet: {
            properties: {
              title: tab,
              gridProperties: {
                frozenRowCount: 1,
              },
            },
          },
        });
      }
    }

    if (requests.length > 0) {
      const batchRes = await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: { requests },
      });
      for (const reply of batchRes.data.replies || []) {
        const added = reply.addSheet?.properties;
        if (
          added?.title &&
          added.sheetId !== undefined &&
          added.sheetId !== null
        ) {
          existingMap.set(added.title, added.sheetId);
        }
      }
    }

    const existingData = await sheets.spreadsheets.values.batchGet({
      spreadsheetId,
      ranges: ALL_TAB_NAMES.map((t) => `${t}!A1:Z1`),
      majorDimension: "ROWS",
    });

    const headerUpdates: Array<{ range: string; values: string[][] }> = [];
    const headersUpdated: SheetTabName[] = [];

    ALL_TAB_NAMES.forEach((tab, idx) => {
      const currentRow =
        existingData.data.valueRanges?.[idx]?.values?.[0] || [];
      const expected = [...SHEET_HEADERS[tab]];
      const matches =
        currentRow.length >= expected.length &&
        expected.every((h, colIdx) => currentRow[colIdx] === h);

      if (!matches && currentRow.length === 0) {
        headersUpdated.push(tab);
        headerUpdates.push({
          range: `${tab}!A1`,
          values: [expected],
        });
      }
    });

    if (headerUpdates.length > 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: {
          valueInputOption: "RAW",
          data: headerUpdates,
        },
      });
    }

    const formatRequests: sheets_v4.Schema$Request[] = [];
    for (const tab of new Set([...createdTabs, ...headersUpdated])) {
      const sheetId = existingMap.get(tab);
      if (sheetId === undefined) continue;
      formatRequests.push(
        {
          updateSheetProperties: {
            properties: {
              sheetId,
              gridProperties: { frozenRowCount: 1 },
            },
            fields: "gridProperties.frozenRowCount",
          },
        },
        {
          repeatCell: {
            range: {
              sheetId,
              startRowIndex: 0,
              endRowIndex: 1,
              startColumnIndex: 0,
              endColumnIndex: SHEET_HEADERS[tab].length,
            },
            cell: {
              userEnteredFormat: {
                textFormat: { bold: true },
                backgroundColor: { red: 0.94, green: 0.95, blue: 0.98 },
              },
            },
            fields: "userEnteredFormat(textFormat.bold,backgroundColor)",
          },
        }
      );
    }

    if (formatRequests.length > 0) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: { requests: formatRequests },
      });
    }

    invalidateSheetCache();

    return {
      spreadsheetTitle,
      createdTabs,
      existingTabs,
      headersUpdated,
    };
  });
}

export async function getSpreadsheetHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  connectionMode?: "apps_script" | "service_account";
  spreadsheetTitle?: string;
  missingTabs: SheetTabName[];
  teacherCount: number;
  error?: string;
}> {
  if (!isSheetsConfigured()) {
    return {
      configured: false,
      connected: false,
      missingTabs: [...ALL_TAB_NAMES],
      teacherCount: 0,
      error: "Google Sheets environment variables are not configured.",
    };
  }

  const cfg = getSheetsConfig();

  try {
    if (cfg.mode === "apps_script") {
      const res = await callAppsScript<{
        spreadsheetTitle: string;
        missingTabs: SheetTabName[];
        teacherCount: number;
      }>({ action: "health" });
      return {
        configured: true,
        connected: true,
        connectionMode: "apps_script",
        spreadsheetTitle: res.spreadsheetTitle || "Connected Spreadsheet",
        missingTabs: res.missingTabs || [],
        teacherCount: res.teacherCount || 0,
      };
    }

    const { sheets, spreadsheetId } = getSheetsApiClient();
    const meta = await sheets.spreadsheets.get({
      spreadsheetId,
      fields: "properties.title,sheets(properties.title)",
    });

    const present = new Set(
      (meta.data.sheets || [])
        .map((s) => s.properties?.title)
        .filter((t): t is string => Boolean(t))
    );
    const missingTabs = ALL_TAB_NAMES.filter((t) => !present.has(t));

    let teacherCount = 0;
    if (!missingTabs.includes("Teachers")) {
      const rows = await getTabRows("Teachers");
      teacherCount = Math.max(0, rows.length - 1);
    }

    return {
      configured: true,
      connected: true,
      connectionMode: "service_account",
      spreadsheetTitle: meta.data.properties?.title || "Connected Spreadsheet",
      missingTabs,
      teacherCount,
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      connectionMode: cfg.mode,
      missingTabs: [...ALL_TAB_NAMES],
      teacherCount: 0,
      error:
        err instanceof Error
          ? err.message
          : "Failed to connect to Google Sheets",
    };
  }
}
