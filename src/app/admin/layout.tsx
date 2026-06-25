import Link from "next/link";

const links = [
  ["/admin", "Dashboard"],
  ["/admin/orders", "Orders"],
  ["/admin/products", "Products"],
  ["/admin/categories", "Categories"],
  ["/admin/tables", "Tables QR"],
  ["/admin/users", "Users"],
  ["/admin/settings", "Settings"],
  ["/admin/backup", "Backup"],
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[#f6f7f9]">
      <div className="border-b border-[var(--line)] bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-3">
          <Link href="/admin" className="mr-4 text-lg font-semibold">
            QuickOrder
          </Link>
          {links.map(([href, label]) => (
            <Link key={href} href={href} className="rounded-md px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 focus-ring">
              {label}
            </Link>
          ))}
        </div>
      </div>
      <div className="mx-auto max-w-7xl px-4 py-6">{children}</div>
    </main>
  );
}
