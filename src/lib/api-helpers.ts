import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { SheetsConfigError } from "@/lib/sheets-client";

export function handleApiError(err: unknown) {
  if (err instanceof AuthError) {
    return NextResponse.json({ error: err.message }, { status: 401 });
  }
  if (err instanceof SheetsConfigError) {
    return NextResponse.json(
      { error: "Service temporarily unavailable. Please try again." },
      { status: 503 }
    );
  }
  const message =
    err instanceof Error ? err.message : "An unexpected server error occurred.";
  return NextResponse.json({ error: message }, { status: 500 });
}

export function getTodayIsoDate(clientDate?: string | null): string {
  if (clientDate && /^\d{4}-\d{2}-\d{2}$/.test(clientDate)) {
    return clientDate;
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
