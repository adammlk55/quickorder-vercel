import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const email = process.env.SEED_ADMIN_EMAIL || "admin@quickorder.local";
const password = process.env.SEED_ADMIN_PASSWORD || "ChangeMe123!";

async function main() {
  await prisma.setting.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      name: "QuickOrder",
      currency: "MAD",
    },
  });

  await prisma.user.upsert({
    where: { email },
    update: {
      role: Role.ADMIN,
      isActive: true,
    },
    create: {
      name: "Administrator",
      email,
      role: Role.ADMIN,
      passwordHash: await bcrypt.hash(password, 12),
    },
  });

  console.log(`Seeded admin ${email}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
