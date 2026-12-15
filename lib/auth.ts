import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { cookies, headers } from "next/headers";
import { jwtVerify, SignJWT } from "jose";

const COOKIE_NAME = "dmonitoring_session";
const secret = new TextEncoder().encode(
  process.env.AUTH_SECRET ?? "development-secret-change-me",
);

export type Session = {
  id: string;
  name: string;
  email: string;
  role: "USER" | "ADMIN";
  sessionId: string;
};

export async function createSession(session: Omit<Session, "sessionId"> & { sessionId?: string }) {
  const { sessionId, ...claims } = session;
  const token = await new SignJWT(claims)
    .setJti(sessionId ?? randomUUID())
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secret);

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

export async function getRequestIp() {
  const requestHeaders = await headers();
  const candidates = [
    ...(requestHeaders.get("x-forwarded-for") ?? "").split(","),
    requestHeaders.get("x-real-ip") ?? "",
  ];
  return candidates.map((candidate) => candidate.trim()).find((candidate) => isIP(candidate)) ?? null;
}

export async function getSession(): Promise<Session | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, secret);
    if (
      typeof payload.id !== "string" ||
      typeof payload.name !== "string" ||
      typeof payload.email !== "string" ||
      (payload.role !== "USER" && payload.role !== "ADMIN")
    ) {
      return null;
    }

    return {
      id: payload.id,
      name: payload.name,
      email: payload.email,
      role: payload.role,
      sessionId: typeof payload.jti === "string"
        ? payload.jti
        : createHash("sha256").update(token).digest("hex"),
    };
  } catch {
    return null;
  }
}

export async function getSessionFingerprint() {
  const session = await getSession();
  return session
    ? createHash("sha256").update(session.sessionId).digest("hex")
    : null;
}
