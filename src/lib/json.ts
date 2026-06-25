import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";

export function serialize(value: unknown): unknown {
  if (value instanceof Prisma.Decimal) return Number(value.toString());
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return Number(value);
  if (Array.isArray(value)) return value.map(serialize);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, serialize(item)]),
    );
  }
  return value;
}

export function json(data: unknown, init?: ResponseInit) {
  return NextResponse.json(serialize(data), init);
}

export function badRequest(message: string) {
  return json({ error: message }, { status: 400 });
}

export function forbidden(message = "Forbidden") {
  return json({ error: message }, { status: 403 });
}

export function notFound(message = "Not found") {
  return json({ error: message }, { status: 404 });
}
