# QuickOrder Vercel

QuickOrder migrated from a VPS split app to a single Vercel-deployable Next.js 15 App Router application.

## Stack

- Next.js 15 App Router
- API Route Handlers under `/api/*`
- Prisma ORM
- Neon PostgreSQL
- Vercel Blob image storage
- JWT authentication with HTTP-only cookies and bearer-token support
- Tailwind CSS
- Database-backed realtime events with client polling instead of Socket.io

## Features

- Public QR menu at `/menu?table=1`
- Table, takeaway, and delivery orders
- Order tracking at `/track/[code]`
- Kitchen screen at `/kitchen`
- Waiter panel at `/waiter`
- Delivery mode at `/delivery`
- Admin dashboard at `/admin`
- Products, categories, tables QR, users, settings, orders history
- Backup export and restore
- Vercel Blob uploads with WebP conversion, max 1024x1024 resize, quality 80
- Roles: `ADMIN`, `MANAGER`, `KITCHEN`, `WAITER`, `DELIVERY`

## Required Environment Variables

```bash
DATABASE_URL="postgresql://USER:PASSWORD@HOST.neon.tech/quickorder?sslmode=require"
JWT_SECRET="replace-with-a-long-random-secret"
BLOB_READ_WRITE_TOKEN="vercel_blob_rw_xxxxxxxxxxxxxxxxx"
NEXT_PUBLIC_APP_URL="https://your-domain.vercel.app"
```

Optional seed variables:

```bash
SEED_ADMIN_EMAIL="admin@quickorder.local"
SEED_ADMIN_PASSWORD="ChangeMe123!"
```

## Local Setup

```bash
npm install
cp .env.example .env.local
npx prisma migrate deploy
npm run db:seed
npm run dev
```

Open `http://localhost:3000`.

The required production verification commands are:

```bash
npm install
npx prisma migrate deploy
npm run build
```

## Neon Setup

1. Create a Neon project.
2. Create a database named `quickorder`.
3. Copy the pooled PostgreSQL connection string.
4. Set it as `DATABASE_URL` locally and in Vercel.
5. Run `npx prisma migrate deploy`.
6. Run `npm run db:seed` once to create the first admin account.

## Vercel Blob Setup

1. In Vercel, open the project Storage tab.
2. Create a Blob store.
3. Connect it to this project.
4. Ensure `BLOB_READ_WRITE_TOKEN` is available in Production, Preview, and Development environments.

Uploads are processed by `/api/uploads`: images are converted to WebP, resized to fit within 1024x1024, encoded at quality 80, uploaded to Vercel Blob, and returned as public URLs.

## Vercel Deployment

1. Push this repository to GitHub.
2. Import the repository in Vercel.
3. Select the Next.js framework preset.
4. Add the required environment variables.
5. Connect Neon and Vercel Blob.
6. Deploy.
7. Run the production migration command from Vercel or locally against the production `DATABASE_URL`:

```bash
npx prisma migrate deploy
```

## Architecture Notes

- The former NestJS controllers are represented by Next.js API Route Handlers in `src/app/api/[...path]/route.ts`.
- Prisma is initialized lazily through `src/lib/prisma.ts` for Vercel serverless compatibility.
- Middleware protects staff/admin pages and API routes, while every protected API handler re-checks JWT roles server-side.
- Socket.io was replaced with a Vercel-compatible `RealtimeEvent` table plus polling endpoints at `/api/realtime`.
- Local `/uploads` storage was replaced with Vercel Blob.
- Docker, Nginx, PM2, and local file storage are not used.

## Changed Or Not Possible

- Persistent Socket.io connections are not used on Vercel serverless. Realtime is implemented as database-backed events with polling refresh, which is deployable without a long-running VPS process.
- The old `CASHIER` role was not carried forward because the target role list excludes it. Payment/order-history operations are available to `ADMIN` and `MANAGER`.
- Owner-only hidden VPS maintenance routes were not recreated as a separate owner auth system. Backup/restore is available to `ADMIN`.

## Useful Paths

- Public menu: `/menu`
- Staff login: `/login`
- Admin: `/admin`
- Kitchen: `/kitchen`
- Waiter: `/waiter`
- Delivery: `/delivery`
- Health check: `/api/health`
