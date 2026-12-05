import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifySessionToken,
} from "@/lib/session";
import type { SessionUser } from "@/types/portal";

export { SESSION_COOKIE_NAME, signSessionToken, verifySessionToken };

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(
  plain: string,
  hash: string
): Promise<boolean> {
  if (!plain || !hash) return false;
  return bcrypt.compare(plain, hash);
}

export function verifyPasscodeConstantTime(
  input: string,
  stored: string
): boolean {
  const a = Buffer.from(input.trim(), "utf8");
  const b = Buffer.from(stored.trim(), "utf8");
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function requireRole(
  role: "teacher" | "student"
): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user || user.role !== role) {
    throw new AuthError(`Unauthorized: ${role} session required.`);
  }
  return user;
}

export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthError";
  }
}
