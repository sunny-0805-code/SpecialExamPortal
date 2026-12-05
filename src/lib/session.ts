import { SignJWT, jwtVerify } from "jose";
import type { SessionUser } from "@/types/portal";

export const SESSION_COOKIE_NAME = "sep_session";

function getJwtSecret(): Uint8Array {
  const secret =
    process.env.AUTH_SECRET?.trim() ||
    "dev-only-fallback-secret-change-in-env-local-special-exam-portal";
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({
    id: user.id,
    role: user.role,
    name: user.name,
    identifier: user.identifier,
    roll_number: user.roll_number || "",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(getJwtSecret());
}

export async function verifySessionToken(
  token: string
): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (
      typeof payload.id !== "string" ||
      (payload.role !== "teacher" && payload.role !== "student") ||
      typeof payload.name !== "string" ||
      typeof payload.identifier !== "string"
    ) {
      return null;
    }
    return {
      id: payload.id,
      role: payload.role,
      name: payload.name,
      identifier: payload.identifier,
      roll_number:
        typeof payload.roll_number === "string" && payload.roll_number
          ? payload.roll_number
          : undefined,
    };
  } catch {
    return null;
  }
}
