import { Prisma } from "@prisma/client";
import { getPrisma } from "./prisma";

export async function publish(channel: string, type: string, payload: Prisma.InputJsonValue) {
  await getPrisma().realtimeEvent.create({
    data: { channel, type, payload },
  });
}

export async function listEvents(channels: string[], since = "0") {
  const id = BigInt(/^\d+$/.test(since) ? since : "0");
  return getPrisma().realtimeEvent.findMany({
    where: {
      id: { gt: id },
      channel: { in: channels.length ? channels : ["orders"] },
      createdAt: { gte: new Date(Date.now() - 1000 * 60 * 60 * 12) },
    },
    orderBy: { id: "asc" },
    take: 100,
  });
}
