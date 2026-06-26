import { DeliveryStatus, OrderStatus, OrderType, PaymentMethod, PaymentStatus, Prisma, Role } from "@prisma/client";
import { NextRequest } from "next/server";
import QRCode from "qrcode";
import { z } from "zod";
import { adminRoles, hashPassword, requireSession, signToken, tokenCookieName, verifyPassword } from "@/lib/auth";
import { badRequest, forbidden, json, notFound } from "@/lib/json";
import { getPrisma } from "@/lib/prisma";
import { listEvents, publish } from "@/lib/realtime";
import { uploadImage } from "@/lib/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ path?: string[] }> };
type Body = Record<string, unknown>;

const db = () => getPrisma();

const orderInclude = {
  items: true,
  table: true,
  waiter: { select: { id: true, name: true, email: true, role: true } },
  paidBy: { select: { id: true, name: true, email: true, role: true } },
  deliveryPerson: { select: { id: true, name: true, email: true, role: true, phone: true } },
} satisfies Prisma.OrderInclude;

async function body(request: NextRequest): Promise<Body> {
  try {
    return (await request.json()) as Body;
  } catch {
    return {};
  }
}

function int(value: unknown, fallback?: number) {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function str(value: unknown, fallback?: string) {
  return typeof value === "string" ? value : fallback;
}

function bool(value: unknown, fallback = true) {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return fallback;
}

function money(value: unknown, fallback = 0) {
  return new Prisma.Decimal(String(value ?? fallback));
}

function enumValue<T extends Record<string, string>>(enumObject: T, value: unknown, fallback?: T[keyof T]) {
  return typeof value === "string" && Object.values(enumObject).includes(value) ? (value as T[keyof T]) : fallback;
}

const defaultSettings = {
  name: "QuickOrder",
  currency: "MAD",
  taxRate: 0,
  serviceCharge: 0,
  primaryColor: "#059669",
  secondaryColor: "#047857",
  accentColor: "#10b981",
  backgroundColor: "#f9fafb",
  textColor: "#111827",
} satisfies Omit<Prisma.SettingUncheckedCreateInput, "id">;

async function ensureSettings() {
  return db().setting.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, ...defaultSettings },
  });
}

async function createQrUrl(tableNumber: number) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const menuUrl = `${appUrl.replace(/\/$/, "")}/menu?table=${tableNumber}`;
  return QRCode.toDataURL(menuUrl, { margin: 1, width: 512 });
}

function orderTimestamps(status: OrderStatus) {
  if (status === OrderStatus.PREPARING) return { preparingAt: new Date() };
  if (status === OrderStatus.READY) return { readyAt: new Date() };
  if (status === OrderStatus.COMPLETED) return { completedAt: new Date() };
  return {};
}

async function currentRoleGuard(request: NextRequest, roles: Role[]) {
  const auth = await requireSession(request, roles);
  if (auth.status === 401) return { response: json({ error: "Unauthorized" }, { status: 401 }) };
  if (auth.status === 403) return { response: forbidden() };
  return { session: auth.session };
}

async function handleAuth(request: NextRequest, parts: string[]) {
  if (request.method === "POST" && parts[1] === "login") {
    const payload = await body(request);
    const email = str(payload.email)?.toLowerCase();
    const password = str(payload.password);
    if (!email || !password) return badRequest("Email and password are required");

    const user = await db().user.findUnique({ where: { email } });
    if (!user || !user.isActive || !(await verifyPassword(password, user.passwordHash))) {
      return json({ error: "Invalid credentials" }, { status: 401 });
    }

    const publicUser = { id: user.id, name: user.name, email: user.email, role: user.role, isActive: user.isActive };
    const token = await signToken(publicUser);
    const response = json({ token, user: publicUser });
    response.cookies.set(tokenCookieName(), token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 8,
    });
    return response;
  }

  if (request.method === "POST" && parts[1] === "logout") {
    const response = json({ ok: true });
    response.cookies.set(tokenCookieName(), "", { path: "/", maxAge: 0 });
    return response;
  }

  if (request.method === "GET" && parts[1] === "me") {
    const auth = await requireSession(request);
    if (!auth.session) return json({ user: null }, { status: 401 });
    return json({ user: auth.session });
  }

  return notFound();
}

async function handleMenu() {
  const [settings, categories, tables] = await Promise.all([
    ensureSettings(),
    db().category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        sortOrder: true,
        isActive: true,
        imageUrl: true,
        products: {
          where: { isAvailable: true, stockStatus: true },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          select: {
            id: true,
            name: true,
            description: true,
            price: true,
            imageUrls: true,
            isAvailable: true,
            stockStatus: true,
            sortOrder: true,
            categoryId: true,
          },
        },
      },
    }),
    db().table.findMany({
      where: { isActive: true },
      orderBy: { number: "asc" },
      select: { id: true, number: true, label: true, qrCodeUrl: true, isActive: true },
    }),
  ]);

  return json({ settings, categories, tables });
}

async function handleOrders(request: NextRequest, parts: string[]) {
  if (request.method === "POST" && parts.length === 1) {
    const payload = await body(request);
    const items = z
      .array(z.object({ productId: z.number(), quantity: z.number().int().positive(), notes: z.string().optional() }))
      .min(1)
      .safeParse(payload.items);
    if (!items.success) return badRequest("At least one order item is required");

    const orderType = enumValue(OrderType, payload.orderType, OrderType.DINE_IN);
    const productIds = items.data.map((item) => item.productId);
    const products = await db().product.findMany({ where: { id: { in: productIds }, isAvailable: true } });
    if (products.length !== new Set(productIds).size) return badRequest("One or more products are unavailable");

    const productMap = new Map(products.map((product) => [product.id, product]));
    const deliveryFee = money(payload.deliveryFee);
    const subtotal = items.data.reduce((sum, item) => {
      const product = productMap.get(item.productId);
      return sum.plus(product?.price ?? 0).times(1).plus(product ? product.price.mul(item.quantity).minus(product.price) : 0);
    }, new Prisma.Decimal(0));
    const tableNumber = int(payload.tableNumber);
    const tableId = int(payload.tableId);
    const table =
      orderType === OrderType.DINE_IN
        ? await db().table.findFirst({ where: tableId ? { id: tableId } : { number: tableNumber ?? -1 } })
        : null;

    if (orderType === OrderType.DINE_IN && !table) return badRequest("Valid table is required for dine-in orders");

    const order = await db().order.create({
      data: {
        code: `QO-${Date.now().toString(36).toUpperCase()}`,
        orderType,
        notes: str(payload.notes),
        total: subtotal.plus(orderType === OrderType.DELIVERY ? deliveryFee : 0),
        tableId: table?.id,
        customerName: str(payload.customerName),
        customerPhone: str(payload.customerPhone),
        deliveryAddress: str(payload.deliveryAddress),
        deliveryNotes: str(payload.deliveryNotes),
        deliveryFee,
        deliveryStatus: orderType === OrderType.DELIVERY ? DeliveryStatus.PENDING_ASSIGNMENT : null,
        items: {
          create: items.data.map((item) => {
            const product = productMap.get(item.productId)!;
            return {
              productId: product.id,
              name: product.name,
              unitPrice: product.price,
              quantity: item.quantity,
              notes: item.notes,
            };
          }),
        },
      },
      include: orderInclude,
    });

    await publish("orders", "order.created", { id: order.id, code: order.code, status: order.status });
    await publish("kitchen", "order.created", { id: order.id, code: order.code });
    return json(order, { status: 201 });
  }

  if (request.method === "GET" && parts[1] === "track" && parts[2]) {
    const order = await db().order.findUnique({ where: { code: parts[2] }, include: orderInclude });
    return order ? json(order) : notFound("Order not found");
  }

  if (request.method === "GET" && parts[1] === "kitchen" && parts[2] === "stats") {
    const guard = await currentRoleGuard(request, [Role.ADMIN, Role.MANAGER, Role.KITCHEN]);
    if (guard.response) return guard.response;
    const [pending, preparing, ready] = await Promise.all([
      db().order.count({ where: { status: OrderStatus.PENDING } }),
      db().order.count({ where: { status: OrderStatus.PREPARING } }),
      db().order.count({ where: { status: OrderStatus.READY } }),
    ]);
    return json({ pending, preparing, ready });
  }

  if (request.method === "GET" && parts.length === 1) {
    const guard = await currentRoleGuard(request, [Role.ADMIN, Role.MANAGER, Role.KITCHEN, Role.WAITER, Role.DELIVERY]);
    if (guard.response) return guard.response;
    const status = enumValue(OrderStatus, request.nextUrl.searchParams.get("status"));
    const orderType = enumValue(OrderType, request.nextUrl.searchParams.get("orderType"));
    const orders = await db().order.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(orderType ? { orderType } : {}),
      },
      include: orderInclude,
      orderBy: { placedAt: "desc" },
      take: int(request.nextUrl.searchParams.get("take"), 100),
    });
    return json(orders);
  }

  const id = int(parts[1]);
  if (!id) return notFound();

  if (request.method === "GET") {
    const guard = await currentRoleGuard(request, [Role.ADMIN, Role.MANAGER, Role.KITCHEN, Role.WAITER, Role.DELIVERY]);
    if (guard.response) return guard.response;
    const order = await db().order.findUnique({ where: { id }, include: orderInclude });
    return order ? json(order) : notFound("Order not found");
  }

  if (request.method === "PATCH" && parts[2] === "status") {
    const guard = await currentRoleGuard(request, [Role.ADMIN, Role.MANAGER, Role.KITCHEN, Role.WAITER, Role.DELIVERY]);
    if (guard.response) return guard.response;
    const payload = await body(request);
    const status = enumValue(OrderStatus, payload.status);
    if (!status) return badRequest("Valid order status is required");
    const order = await db().order.update({
      where: { id },
      data: { status, ...orderTimestamps(status) },
      include: orderInclude,
    });
    await publish("orders", "order.updated", { id: order.id, code: order.code, status: order.status });
    await publish("kitchen", "order.updated", { id: order.id, code: order.code, status: order.status });
    return json(order);
  }

  if (request.method === "PATCH" && parts[2] === "payment") {
    const guard = await currentRoleGuard(request, adminRoles);
    if (guard.response) return guard.response;
    const payload = await body(request);
    const order = await db().order.update({
      where: { id },
      data: {
        paymentStatus: enumValue(PaymentStatus, payload.paymentStatus, PaymentStatus.PAID),
        paymentMethod: enumValue(PaymentMethod, payload.paymentMethod, PaymentMethod.CASH),
        cashPaidAmount: money(payload.cashPaidAmount),
        cardPaidAmount: money(payload.cardPaidAmount),
        otherPaidAmount: money(payload.otherPaidAmount),
        amountReceived: payload.amountReceived === undefined ? undefined : money(payload.amountReceived),
        changeDue: money(payload.changeDue),
        paidAt: new Date(),
        paidById: guard.session!.id,
      },
      include: orderInclude,
    });
    await publish("orders", "order.payment", { id: order.id, paymentStatus: order.paymentStatus });
    return json(order);
  }

  return notFound();
}

async function handleCategories(request: NextRequest, parts: string[]) {
  if (request.method === "GET" && parts.length === 1) {
    return json(await db().category.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { products: true } }));
  }
  const guard = await currentRoleGuard(request, adminRoles);
  if (guard.response) return guard.response;

  if (request.method === "POST") {
    const payload = await body(request);
    return json(
      await db().category.create({
        data: {
          name: str(payload.name, "")!,
          sortOrder: int(payload.sortOrder, 0)!,
          isActive: bool(payload.isActive),
          imageUrl: str(payload.imageUrl),
        },
      }),
      { status: 201 },
    );
  }

  const id = int(parts[1]);
  if (!id) return notFound();
  if (request.method === "GET") return json(await db().category.findUnique({ where: { id }, include: { products: true } }));
  if (request.method === "PATCH") {
    const payload = await body(request);
    return json(
      await db().category.update({
        where: { id },
        data: {
          name: str(payload.name),
          sortOrder: int(payload.sortOrder),
          isActive: payload.isActive === undefined ? undefined : bool(payload.isActive),
          imageUrl: str(payload.imageUrl),
        },
      }),
    );
  }
  if (request.method === "DELETE") return json(await db().category.delete({ where: { id } }));
  return notFound();
}

async function handleProducts(request: NextRequest, parts: string[]) {
  if (request.method === "GET" && parts.length === 1) {
    return json(await db().product.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { category: true } }));
  }
  const guard = await currentRoleGuard(request, adminRoles);
  if (guard.response) return guard.response;

  if (request.method === "POST") {
    const payload = await body(request);
    return json(
      await db().product.create({
        data: {
          name: str(payload.name, "")!,
          description: str(payload.description),
          price: money(payload.price),
          imageUrls: Array.isArray(payload.imageUrls) ? (payload.imageUrls as string[]) : [],
          isAvailable: bool(payload.isAvailable),
          stockStatus: bool(payload.stockStatus),
          sortOrder: int(payload.sortOrder, 0)!,
          categoryId: int(payload.categoryId)!,
        },
      }),
      { status: 201 },
    );
  }

  const id = int(parts[1]);
  if (!id) return notFound();
  if (request.method === "GET") return json(await db().product.findUnique({ where: { id }, include: { category: true } }));
  if (request.method === "PATCH") {
    const payload = await body(request);
    return json(
      await db().product.update({
        where: { id },
        data: {
          name: str(payload.name),
          description: str(payload.description),
          price: payload.price === undefined ? undefined : money(payload.price),
          imageUrls: Array.isArray(payload.imageUrls) ? (payload.imageUrls as string[]) : undefined,
          isAvailable: payload.isAvailable === undefined ? undefined : bool(payload.isAvailable),
          stockStatus: payload.stockStatus === undefined ? undefined : bool(payload.stockStatus),
          sortOrder: int(payload.sortOrder),
          categoryId: int(payload.categoryId),
        },
      }),
    );
  }
  if (request.method === "DELETE") return json(await db().product.delete({ where: { id } }));
  return notFound();
}

async function handleTables(request: NextRequest, parts: string[]) {
  const guard = await currentRoleGuard(request, adminRoles);
  if (guard.response) return guard.response;

  if (request.method === "GET" && parts.length === 1) {
    return json(await db().table.findMany({ orderBy: { number: "asc" }, include: { waiterAssignments: { include: { waiter: true } } } }));
  }

  if (request.method === "POST") {
    const payload = await body(request);
    const number = int(payload.number);
    if (!number) return badRequest("Table number is required");
    return json(
      await db().table.create({
        data: {
          number,
          label: str(payload.label),
          isActive: bool(payload.isActive),
          qrCodeUrl: await createQrUrl(number),
        },
      }),
      { status: 201 },
    );
  }

  const id = int(parts[1]);
  if (!id) return notFound();
  if (request.method === "GET") return json(await db().table.findUnique({ where: { id } }));
  if (request.method === "PATCH") {
    const payload = await body(request);
    const number = int(payload.number);
    return json(
      await db().table.update({
        where: { id },
        data: {
          number,
          label: str(payload.label),
          isActive: payload.isActive === undefined ? undefined : bool(payload.isActive),
          qrCodeUrl: number ? await createQrUrl(number) : undefined,
        },
      }),
    );
  }
  if (request.method === "DELETE") return json(await db().table.delete({ where: { id } }));
  return notFound();
}

async function handleUsers(request: NextRequest, parts: string[]) {
  const guard = await currentRoleGuard(request, [Role.ADMIN]);
  if (guard.response) return guard.response;

  const publicSelect = { id: true, name: true, email: true, phone: true, role: true, isActive: true, createdAt: true, updatedAt: true };

  if (request.method === "GET" && parts.length === 1) {
    return json(await db().user.findMany({ orderBy: { name: "asc" }, select: publicSelect }));
  }

  if (request.method === "POST") {
    const payload = await body(request);
    const password = str(payload.password);
    if (!password) return badRequest("Password is required");
    return json(
      await db().user.create({
        data: {
          name: str(payload.name, "")!,
          email: str(payload.email, "")!.toLowerCase(),
          phone: str(payload.phone),
          role: enumValue(Role, payload.role, Role.WAITER)!,
          isActive: bool(payload.isActive),
          passwordHash: await hashPassword(password),
        },
        select: publicSelect,
      }),
      { status: 201 },
    );
  }

  const id = int(parts[1]);
  if (!id) return notFound();

  if (request.method === "GET" && parts[2] === "tables") {
    return json(await db().waiterTableAssignment.findMany({ where: { waiterId: id }, include: { table: true } }));
  }

  if (request.method === "PUT" && parts[2] === "tables") {
    const payload = await body(request);
    const tableIds = Array.isArray(payload.tableIds) ? payload.tableIds.map((item) => int(item)).filter(Boolean) as number[] : [];
    await db().$transaction([
      db().waiterTableAssignment.deleteMany({ where: { waiterId: id } }),
      ...tableIds.map((tableId) => db().waiterTableAssignment.create({ data: { waiterId: id, tableId } })),
    ]);
    return json(await db().waiterTableAssignment.findMany({ where: { waiterId: id }, include: { table: true } }));
  }

  if (request.method === "PATCH") {
    const payload = await body(request);
    return json(
      await db().user.update({
        where: { id },
        data: {
          name: str(payload.name),
          email: str(payload.email)?.toLowerCase(),
          phone: str(payload.phone),
          role: enumValue(Role, payload.role),
          isActive: payload.isActive === undefined ? undefined : bool(payload.isActive),
          passwordHash: str(payload.password) ? await hashPassword(str(payload.password)!) : undefined,
        },
        select: publicSelect,
      }),
    );
  }
  if (request.method === "DELETE") return json(await db().user.delete({ where: { id }, select: publicSelect }));
  return notFound();
}

async function handleSettings(request: NextRequest) {
  if (request.method === "GET") return json(await ensureSettings());
  const guard = await currentRoleGuard(request, adminRoles);
  if (guard.response) return guard.response;
  const payload = await body(request);
  return json(
    await db().setting.upsert({
      where: { id: 1 },
      create: {
        id: 1,
        name: str(payload.name, "QuickOrder")!,
        currency: str(payload.currency, "MAD")!,
      },
      update: {
        name: str(payload.name),
        logoUrl: str(payload.logoUrl),
        bannerUrl: str(payload.bannerUrl),
        phone: str(payload.phone),
        whatsapp: str(payload.whatsapp),
        address: str(payload.address),
        currency: str(payload.currency),
        taxRate: payload.taxRate === undefined ? undefined : money(payload.taxRate),
        serviceCharge: payload.serviceCharge === undefined ? undefined : money(payload.serviceCharge),
        openingHours: payload.openingHours as Prisma.InputJsonValue,
        primaryColor: str(payload.primaryColor),
        secondaryColor: str(payload.secondaryColor),
        accentColor: str(payload.accentColor),
        backgroundColor: str(payload.backgroundColor),
        textColor: str(payload.textColor),
      },
    }),
  );
}

async function handleDashboard(request: NextRequest) {
  const guard = await currentRoleGuard(request, adminRoles);
  if (guard.response) return guard.response;
  const since = new Date();
  since.setHours(0, 0, 0, 0);
  const [ordersToday, openOrders, revenue, products, tables, users] = await Promise.all([
    db().order.count({ where: { placedAt: { gte: since } } }),
    db().order.count({ where: { status: { in: [OrderStatus.PENDING, OrderStatus.PREPARING, OrderStatus.READY] } } }),
    db().order.aggregate({ _sum: { total: true }, where: { paymentStatus: PaymentStatus.PAID } }),
    db().product.count(),
    db().table.count(),
    db().user.count(),
  ]);
  return json({ ordersToday, openOrders, revenue: revenue._sum.total ?? 0, products, tables, users });
}

async function handleWaiter(request: NextRequest, parts: string[]) {
  const guard = await currentRoleGuard(request, [Role.WAITER, Role.ADMIN, Role.MANAGER]);
  if (guard.response) return guard.response;
  const assigned = await db().waiterTableAssignment.findMany({ where: { waiterId: guard.session!.id }, select: { tableId: true } });
  const tableIds = assigned.map((item) => item.tableId);

  if (parts[1] === "me" && parts[2] === "stats") {
    return json({
      assignedTables: tableIds.length,
      readyOrders: await db().order.count({ where: { status: OrderStatus.READY, tableId: { in: tableIds } } }),
    });
  }

  return json(
    await db().order.findMany({
      where: { status: OrderStatus.READY, tableId: { in: tableIds } },
      include: orderInclude,
      orderBy: { readyAt: "desc" },
    }),
  );
}

async function handleDelivery(request: NextRequest, parts: string[]) {
  const roles = [Role.ADMIN, Role.MANAGER, Role.DELIVERY];
  const guard = await currentRoleGuard(request, roles);
  if (guard.response) return guard.response;

  if (parts[1] === "staff") {
    if (request.method === "GET") return json(await db().user.findMany({ where: { role: Role.DELIVERY }, orderBy: { name: "asc" } }));
    if (!adminRoles.includes(guard.session!.role)) return forbidden();
    if (request.method === "POST") {
      const payload = await body(request);
      const password = str(payload.password);
      if (!password) return badRequest("Password is required");
      return json(
        await db().user.create({
          data: {
            name: str(payload.name, "")!,
            email: str(payload.email, "")!.toLowerCase(),
            phone: str(payload.phone),
            role: Role.DELIVERY,
            passwordHash: await hashPassword(password),
          },
        }),
        { status: 201 },
      );
    }
  }

  if (parts[1] === "orders" && request.method === "GET") {
    return json(
      await db().order.findMany({
        where: { orderType: OrderType.DELIVERY },
        include: orderInclude,
        orderBy: { placedAt: "desc" },
      }),
    );
  }

  if (parts[1] === "me" && parts[2] === "orders") {
    return json(
      await db().order.findMany({
        where: { orderType: OrderType.DELIVERY, deliveryPersonId: guard.session!.id },
        include: orderInclude,
        orderBy: { placedAt: "desc" },
      }),
    );
  }

  if (parts[1] === "stats") {
    const [pending, assigned, delivered] = await Promise.all([
      db().order.count({ where: { orderType: OrderType.DELIVERY, deliveryStatus: DeliveryStatus.PENDING_ASSIGNMENT } }),
      db().order.count({ where: { orderType: OrderType.DELIVERY, deliveryStatus: DeliveryStatus.ASSIGNED } }),
      db().order.count({ where: { orderType: OrderType.DELIVERY, deliveryStatus: DeliveryStatus.DELIVERED } }),
    ]);
    return json({ pending, assigned, delivered });
  }

  const id = int(parts[2]);
  if (parts[1] === "orders" && id && request.method === "PATCH") {
    const payload = await body(request);
    const data: Prisma.OrderUpdateInput = {};
    if (parts[3] === "assign") {
      data.deliveryPerson = { connect: { id: int(payload.deliveryPersonId)! } };
      data.deliveryStatus = DeliveryStatus.ASSIGNED;
    }
    if (parts[3] === "status") {
      const deliveryStatus = enumValue(DeliveryStatus, payload.deliveryStatus);
      if (!deliveryStatus) return badRequest("Valid delivery status is required");
      data.deliveryStatus = deliveryStatus;
      if (deliveryStatus === DeliveryStatus.DELIVERED) {
        data.deliveredAt = new Date();
        data.status = OrderStatus.COMPLETED;
      }
    }
    const order = await db().order.update({ where: { id }, data, include: orderInclude });
    await publish("delivery", "delivery.updated", { id: order.id, deliveryStatus: order.deliveryStatus });
    return json(order);
  }

  return notFound();
}

async function handleBackup(request: NextRequest, parts: string[]) {
  const guard = await currentRoleGuard(request, [Role.ADMIN]);
  if (guard.response) return guard.response;

  if (request.method === "GET") {
    const [settings, users, categories, products, tables, assignments, orders, orderItems] = await Promise.all([
      db().setting.findMany(),
      db().user.findMany(),
      db().category.findMany(),
      db().product.findMany(),
      db().table.findMany(),
      db().waiterTableAssignment.findMany(),
      db().order.findMany(),
      db().orderItem.findMany(),
    ]);
    return json({ exportedAt: new Date(), settings, users, categories, products, tables, assignments, orders, orderItems });
  }

  if (request.method === "POST" && parts[1] === "restore") {
    const payload = await body(request);
    await db().$transaction(async (tx) => {
      await tx.orderItem.deleteMany();
      await tx.order.deleteMany();
      await tx.waiterTableAssignment.deleteMany();
      await tx.product.deleteMany();
      await tx.category.deleteMany();
      await tx.table.deleteMany();
      await tx.user.deleteMany();
      await tx.setting.deleteMany();
      if (Array.isArray(payload.settings)) await tx.setting.createMany({ data: payload.settings as Prisma.SettingCreateManyInput[] });
      if (Array.isArray(payload.users)) await tx.user.createMany({ data: payload.users as Prisma.UserCreateManyInput[] });
      if (Array.isArray(payload.categories)) await tx.category.createMany({ data: payload.categories as Prisma.CategoryCreateManyInput[] });
      if (Array.isArray(payload.products)) await tx.product.createMany({ data: payload.products as Prisma.ProductCreateManyInput[] });
      if (Array.isArray(payload.tables)) await tx.table.createMany({ data: payload.tables as Prisma.TableCreateManyInput[] });
      if (Array.isArray(payload.assignments)) await tx.waiterTableAssignment.createMany({ data: payload.assignments as Prisma.WaiterTableAssignmentCreateManyInput[] });
      if (Array.isArray(payload.orders)) await tx.order.createMany({ data: payload.orders as Prisma.OrderCreateManyInput[] });
      if (Array.isArray(payload.orderItems)) await tx.orderItem.createMany({ data: payload.orderItems as Prisma.OrderItemCreateManyInput[] });
    });
    await publish("admin", "backup.restored", { restoredAt: new Date().toISOString() });
    return json({ ok: true });
  }

  return notFound();
}

async function handleUploads(request: NextRequest, parts: string[]) {
  const guard = await currentRoleGuard(request, adminRoles);
  if (guard.response) return guard.response;
  if (request.method !== "POST") return notFound();

  const formData = await request.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) return badRequest("File field is required");
  const result = await uploadImage(file, str(formData.get("folder"), "uploads"));

  if (parts[1] === "logo") {
    await db().setting.update({ where: { id: 1 }, data: { logoUrl: result.url } });
  }
  if (parts[1] === "banner") {
    await db().setting.update({ where: { id: 1 }, data: { bannerUrl: result.url } });
  }

  return json(result, { status: 201 });
}

async function handleRealtime(request: NextRequest) {
  const guard = await currentRoleGuard(request, [Role.ADMIN, Role.MANAGER, Role.KITCHEN, Role.WAITER, Role.DELIVERY]);
  if (guard.response) return guard.response;
  const channels = (request.nextUrl.searchParams.get("channels") || "orders")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const since = request.nextUrl.searchParams.get("since") || "0";
  const events = await listEvents(channels, since);
  return json({ events, cursor: events.at(-1)?.id ?? since });
}

export async function GET(request: NextRequest, context: Context) {
  return route(request, context);
}

export async function POST(request: NextRequest, context: Context) {
  return route(request, context);
}

export async function PATCH(request: NextRequest, context: Context) {
  return route(request, context);
}

export async function PUT(request: NextRequest, context: Context) {
  return route(request, context);
}

export async function DELETE(request: NextRequest, context: Context) {
  return route(request, context);
}

async function route(request: NextRequest, context: Context) {
  const { path = [] } = await context.params;
  const resource = path[0];

  try {
    if (resource === "health") return json({ ok: true, service: "quickorder-vercel", timestamp: new Date() });
    if (resource === "auth") return handleAuth(request, path);
    if (resource === "menu") return handleMenu();
    if (resource === "orders") return handleOrders(request, path);
    if (resource === "categories") return handleCategories(request, path);
    if (resource === "products") return handleProducts(request, path);
    if (resource === "tables") return handleTables(request, path);
    if (resource === "users" || resource === "waiters") return handleUsers(request, path);
    if (resource === "settings") return handleSettings(request);
    if (resource === "dashboard" || resource === "analytics") return handleDashboard(request);
    if (resource === "waiter") return handleWaiter(request, path);
    if (resource === "delivery") return handleDelivery(request, path);
    if (resource === "backup") return handleBackup(request, path);
    if (resource === "uploads") return handleUploads(request, path);
    if (resource === "realtime") return handleRealtime(request);
    return notFound();
  } catch (error) {
    console.error(error);
    const message = error instanceof Error ? error.message : "Unexpected server error";
    return json({ error: message }, { status: 500 });
  }
}
