import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getSpreadsheetHealth } from "@/lib/sheets-client";

export async function GET() {
  const health = await getSpreadsheetHealth();
  let appsScriptCode: string | null = null;

  if (!health.connected && health.connectionMode === "apps_script") {
    try {
      const codePath = path.join(
        process.cwd(),
        "google-apps-script",
        "Code.gs"
      );
      appsScriptCode = fs.readFileSync(codePath, "utf8");
    } catch {
      appsScriptCode = null;
    }
  }

  return NextResponse.json({
    ...health,
    sheetIdPreview: process.env.GOOGLE_SHEET_ID?.trim() || null,
    appsScriptUrlPreview: process.env.GOOGLE_APPS_SCRIPT_URL?.trim() || null,
    appsScriptCode,
    gradingMode: "Manual Correction Only",
  });
}
