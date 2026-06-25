"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Bike,
  CheckCircle2,
  ChefHat,
  ClipboardList,
  LogOut,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from "lucide-react";

type Row = Record<string, any>;
type Role = "ADMIN" | "MANAGER" | "KITCHEN" | "WAITER" | "DELIVERY";

const roleHome: Record<Role, string> = {
  ADMIN: "/admin",
  MANAGER: "/admin",
  KITCHEN: "/kitchen",
  WAITER: "/waiter",
  DELIVERY: "/delivery",
};

async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const isForm = options.body instanceof FormData;
  const response = await fetch(path, {
    ...options,
    credentials: "include",
    headers: isForm ? options.headers : { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

function money(value: unknown, currency = "MAD") {
  return `${Number(value || 0).toFixed(2)} ${currency}`;
}

function Button({
  children,
  tone = "primary",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "primary" | "muted" | "danger" }) {
  const colors = {
    primary: "bg-emerald-600 text-white hover:bg-emerald-700",
    muted: "bg-white text-gray-800 border border-gray-300 hover:bg-gray-50",
    danger: "bg-red-600 text-white hover:bg-red-700",
  };
  return (
    <button
      {...props}
      className={`focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${colors[tone]} ${props.className || ""}`}
    >
      {children}
    </button>
  );
}

function Field(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`min-h-10 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus-ring ${props.className || ""}`} />;
}

function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`min-h-10 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus-ring ${props.className || ""}`} />;
}

function Panel({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-[var(--line)] bg-white">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {action}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

function useData<T>(path: string, refreshMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const load = async () => {
    try {
      setData(await api<T>(path));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load");
    }
  };
  useEffect(() => {
    load();
    if (!refreshMs) return;
    const timer = window.setInterval(load, refreshMs);
    return () => window.clearInterval(timer);
  }, [path, refreshMs]);
  return { data, error, reload: load };
}

function LogoutButton() {
  return (
    <Button
      tone="muted"
      onClick={async () => {
        await api("/api/auth/logout", { method: "POST" });
        window.location.href = "/login";
      }}
    >
      <LogOut size={16} /> Logout
    </Button>
  );
}

export function LoginExperience({
  allowed,
  redirectTo,
  title = "QuickOrder login",
}: {
  allowed?: Role[];
  redirectTo?: string;
  title?: string;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const result = await api<{ user: { role: Role } }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      if (allowed?.length && !allowed.includes(result.user.role)) {
        setError("This account does not have access to this area.");
        return;
      }
      const next = new URLSearchParams(window.location.search).get("next");
      window.location.href = redirectTo || next || roleHome[result.user.role];
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#eef2f6] px-4 py-8">
      <div className="w-full max-w-md rounded-lg border border-[var(--line)] bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-gray-600">Use your staff credentials to continue.</p>
        {!allowed && (
          <div className="mt-5 grid grid-cols-2 gap-2 text-sm">
            <a className="rounded-md border p-3 hover:bg-gray-50" href="/admin-login">Admin</a>
            <a className="rounded-md border p-3 hover:bg-gray-50" href="/kitchen-login">Kitchen</a>
            <a className="rounded-md border p-3 hover:bg-gray-50" href="/waiter-login">Waiter</a>
            <a className="rounded-md border p-3 hover:bg-gray-50" href="/delivery-login">Delivery</a>
          </div>
        )}
        <form className="mt-5 space-y-3" onSubmit={submit}>
          <Field type="email" placeholder="Email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          <Field type="password" placeholder="Password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <Button className="w-full">Sign in</Button>
        </form>
      </div>
    </main>
  );
}

export function MenuExperience() {
  const { data, error } = useData<Row>("/api/menu");
  const [cart, setCart] = useState<Record<number, { product: Row; quantity: number }>>({});
  const [mode, setMode] = useState<"DINE_IN" | "DELIVERY" | "TAKEAWAY">("DINE_IN");
  const [customer, setCustomer] = useState({ customerName: "", customerPhone: "", deliveryAddress: "", notes: "" });
  const [tableInput, setTableInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const total = useMemo(
    () => Object.values(cart).reduce((sum, item) => sum + Number(item.product.price) * item.quantity, 0),
    [cart],
  );

  useEffect(() => {
    setTableInput(new URLSearchParams(window.location.search).get("table") || "");
  }, []);

  function add(product: Row) {
    setCart((current) => ({
      ...current,
      [product.id]: { product, quantity: (current[product.id]?.quantity || 0) + 1 },
    }));
  }

  async function submit() {
    setSubmitting(true);
    try {
      const order = await api<Row>("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          orderType: mode,
          tableNumber: Number(tableInput),
          notes: customer.notes,
          customerName: customer.customerName,
          customerPhone: customer.customerPhone,
          deliveryAddress: customer.deliveryAddress,
          items: Object.values(cart).map((item) => ({ productId: item.product.id, quantity: item.quantity })),
        }),
      });
      window.location.href = `/track/${order.code}`;
    } catch (err) {
      alert(err instanceof Error ? err.message : "Order failed");
    } finally {
      setSubmitting(false);
    }
  }

  if (error) return <main className="p-6 text-red-700">{error}</main>;
  if (!data) return <main className="p-6">Loading menu...</main>;

  return (
    <main className="min-h-screen bg-[#f6f7f9]">
      <section className="bg-white">
        {data.settings?.bannerUrl && <img src={data.settings.bannerUrl} alt="" className="h-44 w-full object-cover" />}
        <div className="mx-auto max-w-6xl px-4 py-5">
          <div className="flex items-center gap-3">
            {data.settings?.logoUrl && <img src={data.settings.logoUrl} alt="" className="h-14 w-14 rounded-md object-cover" />}
            <div>
              <h1 className="text-3xl font-semibold">{data.settings?.name || "QuickOrder"}</h1>
              <p className="text-sm text-gray-600">{data.settings?.address || "Scan, order, and track from your table."}</p>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          {data.categories?.map((category: Row) => (
            <section key={category.id}>
              <h2 className="mb-3 text-xl font-semibold">{category.name}</h2>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {category.products.map((product: Row) => (
                  <article key={product.id} className="rounded-lg border border-[var(--line)] bg-white p-3">
                    {product.imageUrls?.[0] && <img src={product.imageUrls[0]} alt="" className="mb-3 h-36 w-full rounded-md object-cover" />}
                    <h3 className="font-semibold">{product.name}</h3>
                    <p className="min-h-10 text-sm text-gray-600">{product.description}</p>
                    <div className="mt-3 flex items-center justify-between">
                      <span className="font-mono font-semibold">{money(product.price, data.settings?.currency)}</span>
                      <Button onClick={() => add(product)}><Plus size={16} /> Add</Button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>

        <aside className="h-fit rounded-lg border border-[var(--line)] bg-white p-4 lg:sticky lg:top-4">
          <h2 className="text-lg font-semibold">Order</h2>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {(["DINE_IN", "TAKEAWAY", "DELIVERY"] as const).map((item) => (
              <button key={item} onClick={() => setMode(item)} className={`rounded-md border px-2 py-2 text-xs ${mode === item ? "border-emerald-600 bg-emerald-50" : ""}`}>
                {item.replace("_", " ")}
              </button>
            ))}
          </div>
          {mode === "DINE_IN" && <Field className="mt-3" placeholder="Table number" value={tableInput} onChange={(event) => setTableInput(event.target.value)} />}
          {mode === "DELIVERY" && (
            <div className="mt-3 space-y-2">
              <Field placeholder="Name" value={customer.customerName} onChange={(event) => setCustomer({ ...customer, customerName: event.target.value })} />
              <Field placeholder="Phone" value={customer.customerPhone} onChange={(event) => setCustomer({ ...customer, customerPhone: event.target.value })} />
              <Field placeholder="Address" value={customer.deliveryAddress} onChange={(event) => setCustomer({ ...customer, deliveryAddress: event.target.value })} />
            </div>
          )}
          <div className="mt-4 space-y-2">
            {Object.values(cart).map((item) => (
              <div key={item.product.id} className="flex items-center justify-between rounded-md bg-gray-50 px-3 py-2 text-sm">
                <span>{item.quantity} x {item.product.name}</span>
                <button onClick={() => setCart(({ [item.product.id]: _drop, ...rest }) => rest)} title="Remove"><Trash2 size={16} /></button>
              </div>
            ))}
          </div>
          <textarea className="mt-3 min-h-20 w-full rounded-md border border-gray-300 p-3 text-sm" placeholder="Notes" value={customer.notes} onChange={(event) => setCustomer({ ...customer, notes: event.target.value })} />
          <div className="mt-3 flex items-center justify-between font-semibold">
            <span>Total</span>
            <span>{money(total, data.settings?.currency)}</span>
          </div>
          <Button className="mt-4 w-full" disabled={!Object.keys(cart).length || submitting} onClick={submit}>
            <CheckCircle2 size={16} /> Place order
          </Button>
        </aside>
      </div>
    </main>
  );
}

export function TrackingExperience({ code }: { code: string }) {
  const { data, error, reload } = useData<Row>(`/api/orders/track/${code}`, 8000);
  const steps = ["PENDING", "PREPARING", "READY", "COMPLETED"];
  if (error) return <main className="p-6 text-red-700">{error}</main>;
  if (!data) return <main className="p-6">Loading order...</main>;
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-8">
      <Panel title={`Order ${data.code}`} action={<Button tone="muted" onClick={reload}><RefreshCw size={16} /> Refresh</Button>}>
        <div className="grid gap-3 sm:grid-cols-4">
          {steps.map((step) => (
            <div key={step} className={`rounded-md border p-3 text-sm ${steps.indexOf(step) <= steps.indexOf(data.status) ? "border-emerald-500 bg-emerald-50" : "border-gray-200"}`}>
              {step}
            </div>
          ))}
        </div>
        <div className="mt-5 space-y-2">
          {data.items?.map((item: Row) => <div key={item.id} className="flex justify-between text-sm"><span>{item.quantity} x {item.name}</span><span>{money(Number(item.unitPrice) * item.quantity)}</span></div>)}
        </div>
        <p className="mt-4 text-lg font-semibold">Total: {money(data.total)}</p>
      </Panel>
    </main>
  );
}

export function AdminDashboard() {
  const { data, reload } = useData<Row>("/api/dashboard/stats", 10000);
  const cards = [
    ["Orders today", data?.ordersToday],
    ["Open orders", data?.openOrders],
    ["Revenue", money(data?.revenue)],
    ["Products", data?.products],
    ["Tables", data?.tables],
    ["Users", data?.users],
  ];
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <div className="flex gap-2"><Button tone="muted" onClick={reload}><RefreshCw size={16} /> Refresh</Button><LogoutButton /></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-lg border border-[var(--line)] bg-white p-4">
            <p className="text-sm text-gray-600">{label}</p>
            <p className="mt-2 text-2xl font-semibold">{value ?? "..."}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function UploadControl({ onUploaded }: { onUploaded: (url: string) => void }) {
  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    const result = await api<Row>("/api/uploads", { method: "POST", body: form });
    onUploaded(result.url);
  }
  return (
    <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm hover:bg-gray-50">
      <Upload size={16} /> Upload image
      <input type="file" accept="image/*" className="hidden" onChange={upload} />
    </label>
  );
}

export function ProductsAdmin() {
  const { data: products, reload } = useData<Row[]>("/api/products");
  const { data: categories } = useData<Row[]>("/api/categories");
  const [form, setForm] = useState<Row>({ name: "", price: "", categoryId: "", imageUrls: [] });
  async function save(event: React.FormEvent) {
    event.preventDefault();
    await api("/api/products", { method: "POST", body: JSON.stringify(form) });
    setForm({ name: "", price: "", categoryId: "", imageUrls: [] });
    reload();
  }
  return (
    <Panel title="Products CRUD" action={<Button tone="muted" onClick={reload}><RefreshCw size={16} /> Refresh</Button>}>
      <form onSubmit={save} className="mb-5 grid gap-3 md:grid-cols-5">
        <Field placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        <Field placeholder="Price" type="number" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required />
        <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: Number(e.target.value) })} required>
          <option value="">Category</option>
          {categories?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select>
        <UploadControl onUploaded={(url) => setForm({ ...form, imageUrls: [url] })} />
        <Button><Save size={16} /> Create</Button>
        <input className="md:col-span-5 min-h-10 rounded-md border border-gray-300 px-3 text-sm" placeholder="Description" value={form.description || ""} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </form>
      <DataTable rows={products || []} columns={["id", "name", "price", "isAvailable", "stockStatus"]} onDelete={async (id) => { await api(`/api/products/${id}`, { method: "DELETE" }); reload(); }} />
    </Panel>
  );
}

export function CategoriesAdmin() {
  const { data, reload } = useData<Row[]>("/api/categories");
  const [form, setForm] = useState<Row>({ name: "", sortOrder: 0, imageUrl: "" });
  async function save(event: React.FormEvent) {
    event.preventDefault();
    await api("/api/categories", { method: "POST", body: JSON.stringify(form) });
    setForm({ name: "", sortOrder: 0, imageUrl: "" });
    reload();
  }
  return (
    <Panel title="Categories CRUD" action={<Button tone="muted" onClick={reload}><RefreshCw size={16} /> Refresh</Button>}>
      <form onSubmit={save} className="mb-5 grid gap-3 md:grid-cols-4">
        <Field placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        <Field placeholder="Sort" type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} />
        <UploadControl onUploaded={(url) => setForm({ ...form, imageUrl: url })} />
        <Button><Save size={16} /> Create</Button>
      </form>
      <DataTable rows={data || []} columns={["id", "name", "sortOrder", "isActive"]} onDelete={async (id) => { await api(`/api/categories/${id}`, { method: "DELETE" }); reload(); }} />
    </Panel>
  );
}

export function TablesAdmin() {
  const { data, reload } = useData<Row[]>("/api/tables");
  const [form, setForm] = useState<Row>({ number: "", label: "" });
  async function save(event: React.FormEvent) {
    event.preventDefault();
    await api("/api/tables", { method: "POST", body: JSON.stringify(form) });
    setForm({ number: "", label: "" });
    reload();
  }
  return (
    <Panel title="Tables QR management" action={<Button tone="muted" onClick={reload}><QrCode size={16} /> Refresh QR</Button>}>
      <form onSubmit={save} className="mb-5 grid gap-3 md:grid-cols-3">
        <Field placeholder="Number" type="number" value={form.number} onChange={(e) => setForm({ ...form, number: Number(e.target.value) })} required />
        <Field placeholder="Label" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
        <Button><Save size={16} /> Create</Button>
      </form>
      <div className="grid gap-3 md:grid-cols-3">
        {(data || []).map((table) => (
          <article key={table.id} className="rounded-lg border p-4">
            <div className="flex justify-between"><strong>Table {table.number}</strong><button onClick={async () => { await api(`/api/tables/${table.id}`, { method: "DELETE" }); reload(); }}><Trash2 size={16} /></button></div>
            {table.qrCodeUrl && <img src={table.qrCodeUrl} alt="" className="mt-3 h-44 w-44" />}
            <p className="text-sm text-gray-600">{table.label}</p>
          </article>
        ))}
      </div>
    </Panel>
  );
}

export function UsersAdmin() {
  const { data, reload } = useData<Row[]>("/api/users");
  const [form, setForm] = useState<Row>({ name: "", email: "", password: "", role: "WAITER" });
  async function save(event: React.FormEvent) {
    event.preventDefault();
    await api("/api/users", { method: "POST", body: JSON.stringify(form) });
    setForm({ name: "", email: "", password: "", role: "WAITER" });
    reload();
  }
  return (
    <Panel title="Users management" action={<Button tone="muted" onClick={reload}><RefreshCw size={16} /> Refresh</Button>}>
      <form onSubmit={save} className="mb-5 grid gap-3 md:grid-cols-5">
        <Field placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        <Field placeholder="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        <Field placeholder="Password" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
        <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>{["ADMIN", "MANAGER", "KITCHEN", "WAITER", "DELIVERY"].map((role) => <option key={role}>{role}</option>)}</Select>
        <Button><Save size={16} /> Create</Button>
      </form>
      <DataTable rows={data || []} columns={["id", "name", "email", "role", "isActive"]} onDelete={async (id) => { await api(`/api/users/${id}`, { method: "DELETE" }); reload(); }} />
    </Panel>
  );
}

export function SettingsAdmin() {
  const { data, reload } = useData<Row>("/api/settings");
  const [form, setForm] = useState<Row>({});
  useEffect(() => { if (data) setForm(data); }, [data]);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    await api("/api/settings", { method: "PATCH", body: JSON.stringify(form) });
    reload();
  }
  return (
    <Panel title="Settings" action={<Button tone="muted" onClick={reload}><RefreshCw size={16} /> Reload</Button>}>
      <form onSubmit={save} className="grid gap-3 md:grid-cols-2">
        {["name", "phone", "whatsapp", "address", "currency", "primaryColor", "secondaryColor", "accentColor"].map((field) => (
          <Field key={field} placeholder={field} value={form[field] || ""} onChange={(e) => setForm({ ...form, [field]: e.target.value })} />
        ))}
        <div className="flex gap-2"><UploadControl onUploaded={(url) => setForm({ ...form, logoUrl: url })} /><span className="py-2 text-sm">Logo</span></div>
        <div className="flex gap-2"><UploadControl onUploaded={(url) => setForm({ ...form, bannerUrl: url })} /><span className="py-2 text-sm">Banner</span></div>
        <Button className="md:col-span-2"><Save size={16} /> Save settings</Button>
      </form>
    </Panel>
  );
}

export function OrdersAdmin() {
  const { data, reload } = useData<Row[]>("/api/orders", 10000);
  async function status(id: number, next: string) {
    await api(`/api/orders/${id}/status`, { method: "PATCH", body: JSON.stringify({ status: next }) });
    reload();
  }
  return (
    <Panel title="Orders history" action={<Button tone="muted" onClick={reload}><RefreshCw size={16} /> Refresh</Button>}>
      <OrderList orders={data || []} onStatus={status} showPayment />
    </Panel>
  );
}

export function BackupAdmin() {
  const [dump, setDump] = useState("");
  async function exportData() {
    const data = await api<Row>("/api/backup");
    setDump(JSON.stringify(data, null, 2));
  }
  async function restore() {
    if (!confirm("Restore this backup and replace current data?")) return;
    await api("/api/backup/restore", { method: "POST", body: dump });
    alert("Backup restored");
  }
  return (
    <Panel title="Backup and restore">
      <div className="mb-3 flex gap-2">
        <Button onClick={exportData}><ClipboardList size={16} /> Export</Button>
        <Button tone="danger" onClick={restore} disabled={!dump}><Upload size={16} /> Restore</Button>
      </div>
      <textarea className="min-h-[480px] w-full rounded-md border border-gray-300 p-3 font-mono text-xs" value={dump} onChange={(e) => setDump(e.target.value)} />
    </Panel>
  );
}

function DataTable({ rows, columns, onDelete }: { rows: Row[]; columns: string[]; onDelete?: (id: number) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        <thead><tr>{columns.map((column) => <th key={column} className="border-b px-3 py-2">{column}</th>)}{onDelete && <th className="border-b px-3 py-2" />}</tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b last:border-0">
              {columns.map((column) => <td key={column} className="px-3 py-2">{String(row[column] ?? "")}</td>)}
              {onDelete && <td className="px-3 py-2 text-right"><button onClick={() => onDelete(row.id)} title="Delete"><Trash2 size={16} /></button></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OrderList({ orders, onStatus, showPayment = false }: { orders: Row[]; onStatus: (id: number, next: string) => void; showPayment?: boolean }) {
  return (
    <div className="grid gap-3">
      {orders.map((order) => (
        <article key={order.id} className="rounded-lg border border-gray-200 bg-white p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold">{order.code} <span className="text-sm text-gray-500">{order.orderType}</span></h3>
              <p className="text-sm text-gray-600">Status: {order.status} {order.table ? `- Table ${order.table.number}` : ""}</p>
            </div>
            <strong>{money(order.total)}</strong>
          </div>
          <div className="mt-3 grid gap-1 text-sm">
            {order.items?.map((item: Row) => <span key={item.id}>{item.quantity} x {item.name}</span>)}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {["PREPARING", "READY", "COMPLETED", "CANCELLED"].map((next) => <Button key={next} tone="muted" onClick={() => onStatus(order.id, next)}>{next}</Button>)}
            {showPayment && order.paymentStatus !== "PAID" && <Button onClick={() => api(`/api/orders/${order.id}/payment`, { method: "PATCH", body: JSON.stringify({ paymentStatus: "PAID", paymentMethod: "CASH", cashPaidAmount: order.total }) }).then(() => location.reload())}>Mark paid</Button>}
          </div>
        </article>
      ))}
    </div>
  );
}

export function KitchenBoard() {
  const { data, reload } = useData<Row[]>("/api/orders", 5000);
  return <StaffShell title="Kitchen screen" icon={<ChefHat />}><OrderList orders={(data || []).filter((order) => order.status !== "COMPLETED")} onStatus={async (id, next) => { await api(`/api/orders/${id}/status`, { method: "PATCH", body: JSON.stringify({ status: next }) }); reload(); }} /></StaffShell>;
}

export function WaiterBoard() {
  const { data, reload } = useData<Row[]>("/api/waiter/orders", 5000);
  return <StaffShell title="Waiter panel" icon={<ClipboardList />}><OrderList orders={data || []} onStatus={async (id) => { await api(`/api/orders/${id}/status`, { method: "PATCH", body: JSON.stringify({ status: "COMPLETED" }) }); reload(); }} /></StaffShell>;
}

export function DeliveryBoard() {
  const { data, reload } = useData<Row[]>("/api/delivery/me/orders", 5000);
  return (
    <StaffShell title="Delivery mode" icon={<Bike />}>
      <div className="grid gap-3">
        {(data || []).map((order) => (
          <article key={order.id} className="rounded-lg border bg-white p-4">
            <div className="flex justify-between gap-3"><strong>{order.code}</strong><span>{order.deliveryStatus}</span></div>
            <p className="text-sm text-gray-600">{order.customerName} - {order.customerPhone}</p>
            <p className="text-sm">{order.deliveryAddress}</p>
            <div className="mt-3 flex gap-2">
              {["OUT_FOR_DELIVERY", "DELIVERED", "FAILED"].map((deliveryStatus) => (
                <Button key={deliveryStatus} tone="muted" onClick={async () => { await api(`/api/delivery/orders/${order.id}/status`, { method: "PATCH", body: JSON.stringify({ deliveryStatus }) }); reload(); }}>{deliveryStatus}</Button>
              ))}
            </div>
          </article>
        ))}
      </div>
    </StaffShell>
  );
}

function StaffShell({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[#f6f7f9] px-4 py-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 text-2xl font-semibold">{icon}{title}</h1>
          <LogoutButton />
        </div>
        {children}
      </div>
    </main>
  );
}
