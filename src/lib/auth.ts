import { Role, type User } from "@prisma/client";
import bcrypt from "bcryptjs";
import { jwtVerify, SignJWT } from "jose";
import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { getPrisma } from "./prisma";

export type SessionUser = Pick<User, "id" | "name" | "email" | "role" | "isActive">;

const COOKIE_NAME = "quickorder_token";
const TOKEN_TTL = "8h";

function secretKey() {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is required");
  return new TextEncoder().encode(secret);
}

export function tokenCookieName() {
  return COOKIE_NAME;
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export async function signToken(user: SessionUser) {
  return new SignJWT({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(TOKEN_TTL)
    .sign(secretKey());
}

export async function readSessionFromToken(token?: string | null): Promise<SessionUser | null> {
  if (!token) return null;

  try {
    const verified = await jwtVerify(token, secretKey());
    const payload = verified.payload as { id?: number; role?: Role };
    if (!payload.id) return null;

    const user = await getPrisma().user.findUnique({
      where: { id: Number(payload.id) },
      select: { id: true, name: true, email: true, role: true, isActive: true },
    });

    if (!user?.isActive) return null;
    return user;
  } catch {
    return null;
  }
}

export async function readSession(request?: NextRequest): Promise<SessionUser | null> {
  const bearer = request?.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const cookieToken = request?.cookies.get(COOKIE_NAME)?.value ?? (await cookies()).get(COOKIE_NAME)?.value;
  return readSessionFromToken(bearer || cookieToken);
}

export async function requireSession(request: NextRequest, roles?: Role[]) {
  const session = await readSession(request);
  if (!session) return { session: null, status: 401 as const };
  if (roles?.length && !roles.includes(session.role)) return { session, status: 403 as const };
  return { session, status: 200 as const };
}

export const adminRoles: Role[] = [Role.ADMIN, Role.MANAGER];
