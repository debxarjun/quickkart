"use client";

import { useState } from "react";
import Link from "next/link";
import { errorMessage, inr, shortDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/browser";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { Order, Product, ProductCategory, Profile } from "@/lib/types";

type Summary = { total_orders: number; today_orders: number; today_sales: number; week_sales: number; month_sales: number; pending_orders: number; active_deliveries: number; delivered_orders: number; cancelled_orders: number; low_stock_products: number };
type Slot = { slot: number; user_id: string };
type TabName = "overview" | "orders" | "products" | "team" | "store";
const defaultProduct: Omit<Product, "id"> = { name: "", description: "", category: "Fruits & vegetables", unit: "1 pack", price: 0, mrp: 0, image_url: null, variant_group: null, brand: null, emoji: "🛒", stock_quantity: 0, low_stock_threshold: 5, is_active: true };

export function AdminDashboard({ summary, initialOrders, initialProducts, staff, slots, categories, storeOps }: { summary: Summary | null; initialOrders: Order[]; initialProducts: Product[]; staff: Profile[]; slots: Slot[]; categories: ProductCategory[]; storeOps: React.ReactNode }) {
  const [tab, setTab] = useState<TabName>("overview");
  const [orders, setOrders] = useState(initialOrders);
  const [products, setProducts] = useState(initialProducts);
  const [deliverySlots, setDeliverySlots] = useState(slots);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState<"info" | "success" | "error">("info");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [productForm, setProductForm] = useState({ ...defaultProduct });
  const [assignments, setAssignments] = useState<Record<string, string>>({});

  const updateOrder = async (order: Order, status: string) => {
    setBusy(true); setNotice("");
    try {
      const response = await fetch(`/api/admin/orders/${order.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status, deliveryUserId: assignments[order.id] || null }) });
      const data = await response.json() as { error?: string; order?: Order; refundStatus?: string };
      if (!response.ok && response.status !== 202) throw new Error(data.error ?? "Order update failed.");
      setOrders((current) => current.map((item) => item.id === order.id ? {
        ...item,
        ...(data.order ?? {}),
        order_status: status as Order["order_status"],
        payment_status: data.refundStatus === "processed" ? "refunded" : data.refundStatus ? "refund_pending" : data.order?.payment_status ?? item.payment_status,
      } : item));
      setNotice(status === "cancelled"
        ? data.refundStatus && data.refundStatus !== "processed" ? "Order cancelled. The customer’s refund is pending reconciliation." : "Order cancelled and reserved stock released."
        : "Order status updated.");
      setNoticeTone("success");
    } catch (error) { setNotice(errorMessage(error)); setNoticeTone("error"); }
    finally { setBusy(false); }
  };

  const saveProduct = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/admin/products", { method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...productForm, id: editing?.id }) });
      const data = await response.json() as { error?: string; product?: Product };
      if (!response.ok || !data.product) throw new Error(data.error ?? "Product couldn’t be saved.");
      setProducts((current) => editing ? current.map((item) => item.id === data.product!.id ? data.product! : item) : [data.product!, ...current]);
      setEditing(null); setProductForm({ ...defaultProduct }); setNotice("Product saved. Live stock and price are updated."); setNoticeTone("success");
    } catch (error) { setNotice(errorMessage(error)); setNoticeTone("error"); }
    finally { setBusy(false); }
  };

  const uploadImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (!isSupabaseConfigured()) { setNotice("Connect the QuickKart image library before uploading a product photo."); setNoticeTone("error"); return; }
    if (!(["image/jpeg", "image/png", "image/webp"].includes(file.type)) || file.size > 5 * 1024 * 1024) { setNotice("Choose a JPG, PNG, or WebP photo under 5 MB."); setNoticeTone("error"); return; }
    setBusy(true); setNotice("");
    try {
      const supabase = createClient();
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) throw new Error("Sign in again to upload this product photo.");
      const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
      const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
      const { error } = await supabase.storage.from("product-images").upload(path, file, { cacheControl: "31536000", contentType: file.type, upsert: false });
      if (error) throw error;
      const { data } = supabase.storage.from("product-images").getPublicUrl(path);
      setProductForm((current) => ({ ...current, image_url: data.publicUrl }));
      setNotice("Photo uploaded. Save the product to publish it to the catalogue."); setNoticeTone("success");
    } catch (error) { setNotice(errorMessage(error, "The photo could not be uploaded.")); setNoticeTone("error"); }
    finally { setBusy(false); }
  };

  const editProduct = (product: Product) => { setEditing(product); setProductForm({ ...product, image_url: product.image_url, stock_quantity: product.stock_quantity, low_stock_threshold: product.low_stock_threshold }); setTab("products"); };
  const assign = async (userId: string, slot: number | null) => {
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/admin/delivery", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId, slot }) });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Delivery assignment failed.");
      const next = deliverySlots.filter((item) => item.user_id !== userId && item.slot !== slot);
      if (slot !== null) next.push({ slot, user_id: userId });
      setDeliverySlots(next); setNotice("Delivery team updated."); setNoticeTone("success");
    } catch (error) { setNotice(errorMessage(error)); setNoticeTone("error"); }
    finally { setBusy(false); }
  };

  const lowStock = products.filter((item) => item.is_active && item.stock_quantity <= item.low_stock_threshold);
  const salesTrend = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - (6 - index));
    const dailyOrders = orders.filter((order) => new Date(order.created_at).toDateString() === date.toDateString() && order.order_status !== "cancelled");
    return { date, sales: dailyOrders.reduce((sum, order) => sum + Number(order.total_amount), 0), count: dailyOrders.length };
  });
  const trendMax = Math.max(1, ...salesTrend.map((day) => day.sales));
  return <div>
    <div className="admin-tabs" role="tablist" aria-label="Store management"><button className={tab === "overview" ? "admin-tab active" : "admin-tab"} onClick={() => setTab("overview")}>Overview</button><button className={tab === "orders" ? "admin-tab active" : "admin-tab"} onClick={() => setTab("orders")}>Orders</button><button className={tab === "products" ? "admin-tab active" : "admin-tab"} onClick={() => setTab("products")}>Products & stock</button><button className={tab === "team" ? "admin-tab active" : "admin-tab"} onClick={() => setTab("team")}>Delivery team</button><button className={tab === "store" ? "admin-tab active" : "admin-tab"} onClick={() => setTab("store")}>Storefront & logistics</button></div>
    {notice && <p className={`notice ${noticeTone}`} role={noticeTone === "error" ? "alert" : "status"}>{notice}</p>}
    {tab === "overview" && <><div className="metric-grid">{[["Orders", summary?.total_orders ?? orders.length, "All time"], ["Today", summary?.today_orders ?? 0, `${inr(summary?.today_sales ?? 0)} sales`], ["This week", inr(summary?.week_sales ?? 0), "Gross sales"], ["This month", inr(summary?.month_sales ?? 0), "Gross sales"], ["Needs attention", summary?.pending_orders ?? 0, "Pending orders"]].map(([label, value, hint]) => <div className="metric-card" key={String(label)}><small>{label}</small><strong>{value}</strong><span>{hint}</span></div>)}</div><section className="surface-card sales-trend"><div className="sales-trend-heading"><div><h2>Sales overview</h2><p>Recent order value · last seven days</p></div><strong>{inr(salesTrend.reduce((sum, day) => sum + day.sales, 0))}</strong></div><div className="sales-bars">{salesTrend.map((day) => <div className="sales-bar-column" key={day.date.toISOString()}><strong>{day.sales ? inr(day.sales) : "—"}</strong><div className="sales-bar-track"><span style={{ height: `${Math.max(3, day.sales / trendMax * 100)}%` }} /></div><small>{day.date.toLocaleDateString([], { weekday: "short" })}</small></div>)}</div></section><div className="metric-grid">{[["Active deliveries", summary?.active_deliveries ?? 0], ["Delivered", summary?.delivered_orders ?? 0], ["Cancelled", summary?.cancelled_orders ?? 0], ["Low stock", summary?.low_stock_products ?? lowStock.length]].map(([label, value]) => <div className="metric-card" key={String(label)}><small>{label}</small><strong>{value}</strong><span>{label === "Low stock" ? "Review inventory" : "Order count"}</span></div>)}</div><section className="surface-card"><div className="page-title-row" style={{ marginBottom: 13, alignItems: "center" }}><div><h2 style={{ fontSize: 15, margin: 0 }}>Latest orders</h2><p>Recent activity from your store</p></div><button className="text-button" onClick={() => setTab("orders")}>Manage all →</button></div><OrderTable orders={orders.slice(0, 8)} staff={staff} assignments={assignments} setAssignments={setAssignments} onUpdate={updateOrder} busy={busy} /></section>{lowStock.length > 0 && <section className="surface-card" style={{ marginTop: 14 }}><h2 style={{ fontSize: 14, margin: "0 0 10px" }}>Needs a restock</h2>{lowStock.slice(0, 6).map((product) => <div className="admin-product-row" key={product.id}><strong>{product.emoji} {product.name}</strong><span>{product.category}</span><span className="stock-low">{product.stock_quantity} left</span><span>Alert at {product.low_stock_threshold}</span><button className="text-button" onClick={() => editProduct(product)}>Edit</button></div>)}</section>}</>}
    {tab === "orders" && <section className="surface-card"><div className="page-title-row" style={{ marginBottom: 13 }}><div><h2 style={{ fontSize: 16, margin: 0 }}>Order management</h2><p>Confirm, pack, dispatch and complete store orders.</p></div></div><OrderTable orders={orders} staff={staff} assignments={assignments} setAssignments={setAssignments} onUpdate={updateOrder} busy={busy} /></section>}
    {tab === "products" && <div className="profile-grid" style={{ alignItems: "start" }}><section className="form-card"><h2 style={{ fontSize: 16, margin: "0 0 15px" }}>{editing ? "Edit product" : "Add a product"}</h2><form onSubmit={(event) => void saveProduct(event)}><div className="form-grid"><div className="field full"><label>Product name</label><input required value={productForm.name} onChange={(event) => setProductForm({ ...productForm, name: event.target.value })} /></div><div className="field"><label>Category</label><select value={productForm.category} onChange={(event) => setProductForm({ ...productForm, category: event.target.value })}>{categories.filter((item) => item.is_active || item.name === productForm.category).map((item) => <option key={item.name} value={item.name}>{item.emoji} {item.name}{item.is_active ? "" : " · hidden"}</option>)}</select></div><div className="field"><label>Brand (optional)</label><input value={productForm.brand ?? ""} onChange={(event) => setProductForm({ ...productForm, brand: event.target.value || null })} maxLength={80} placeholder="Brand or local maker" /></div><div className="field"><label>Unit / size</label><input required value={productForm.unit} onChange={(event) => setProductForm({ ...productForm, unit: event.target.value })} placeholder="1 kg bag" /></div><div className="field"><label>Variant group (optional)</label><input value={productForm.variant_group ?? ""} onChange={(event) => setProductForm({ ...productForm, variant_group: event.target.value || null })} placeholder="e.g. Everyday basmati" /><small className="field-help">Use the same group on each size to show a size picker.</small></div><div className="field"><label>Selling price (₹)</label><input type="number" min="0" step="0.01" required value={productForm.price} onChange={(event) => setProductForm({ ...productForm, price: Number(event.target.value) })} /></div><div className="field"><label>MRP (₹)</label><input type="number" min={productForm.price} step="0.01" required value={productForm.mrp} onChange={(event) => setProductForm({ ...productForm, mrp: Number(event.target.value) })} /></div><div className="field"><label>Stock on hand</label><input type="number" min="0" step="1" required value={productForm.stock_quantity} onChange={(event) => setProductForm({ ...productForm, stock_quantity: Number(event.target.value) })} /></div><div className="field"><label>Low-stock threshold</label><input type="number" min="0" step="1" required value={productForm.low_stock_threshold} onChange={(event) => setProductForm({ ...productForm, low_stock_threshold: Number(event.target.value) })} /></div><div className="field"><label>Emoji image</label><input value={productForm.emoji} onChange={(event) => setProductForm({ ...productForm, emoji: event.target.value })} maxLength={8} /></div><div className="field"><label>Image URL (optional)</label><input type="url" value={productForm.image_url ?? ""} onChange={(event) => setProductForm({ ...productForm, image_url: event.target.value || null })} placeholder="https://…" /></div><div className="field"><label>Upload image</label><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void uploadImage(event)} /><small className="field-help">JPG, PNG or WebP · max 5 MB</small></div><div className="field full"><label>Description</label><textarea value={productForm.description} onChange={(event) => setProductForm({ ...productForm, description: event.target.value })} /></div><label className="field full" style={{ display: "flex", flexDirection: "row", gap: 8, fontSize: 11 }}><input type="checkbox" checked={productForm.is_active} onChange={(event) => setProductForm({ ...productForm, is_active: event.target.checked })} /> Show on storefront</label></div><div className="form-actions">{editing && <button type="button" className="button button-outline" onClick={() => { setEditing(null); setProductForm({ ...defaultProduct }); }}>Stop editing</button>}<button className="button button-primary" disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Add product"}</button></div></form></section><section className="surface-card"><h2 style={{ fontSize: 15, margin: "0 0 13px" }}>Products & stock · {products.length}</h2>{products.map((product) => <div className="admin-product-row" style={{ gridTemplateColumns: "1.5fr .7fr .8fr auto" }} key={product.id}><strong>{product.emoji} {product.name}<small style={{ display: "block", color: "var(--muted)", fontWeight: 400 }}>{product.unit}{!product.is_active ? " · hidden" : ""}</small></strong><span>{inr(product.price)}</span><span className={product.stock_quantity <= product.low_stock_threshold ? "stock-low" : ""}>{product.stock_quantity} in stock</span><button className="text-button" onClick={() => editProduct(product)}>Edit</button></div>)}</section></div>}
    {tab === "team" && <section className="surface-card"><h2 style={{ fontSize: 16, margin: "0 0 5px" }}>Delivery team</h2><p className="legal-note">QuickKart supports up to two delivery accounts. Assign only trusted, verified staff.</p>{[1,2].map((slot) => { const assigned = deliverySlots.find((item) => item.slot === slot); return <div className="staff-row" key={slot}><div><strong>Delivery slot {slot}</strong><small>{staff.find((person) => person.id === assigned?.user_id)?.full_name ?? "No one assigned"}</small></div><select aria-label={`Assign delivery slot ${slot}`} value={assigned?.user_id ?? ""} disabled={busy} onChange={(event) => { const userId = event.target.value; if (userId) void assign(userId, slot); else if (assigned) void assign(assigned.user_id, null); }}><option value="">Unassigned</option>{staff.map((person) => <option key={person.id} value={person.id}>{person.full_name || person.id.slice(0,8)}{person.id === assigned?.user_id ? " · current" : ""}</option>)}</select></div>; })}<div className="notice info" style={{ marginTop: 15 }}>Delivery staff sign in with their normal account. Role and order access are enforced in the database and API.</div></section>}
    {tab === "store" && storeOps}
  </div>;
}

function OrderTable({ orders, staff, assignments, setAssignments, onUpdate, busy }: { orders: Order[]; staff: Profile[]; assignments: Record<string, string>; setAssignments: React.Dispatch<React.SetStateAction<Record<string, string>>>; onUpdate: (order: Order, status: string) => Promise<void>; busy: boolean }) {
  return <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Order</th><th>Placed</th><th>Total</th><th>Payment</th><th>Status</th><th>Dispatch</th></tr></thead><tbody>{orders.map((order) => <tr key={order.id}><td><Link href={`/admin/orders/${order.id}`} className="inline-link"><strong>{order.order_number}</strong></Link><br /><span>{order.delivery_name}</span><br /><span>{order.city} · {order.delivery_phone ?? "No phone"}</span></td><td>{shortDate(order.created_at)}</td><td>{inr(order.total_amount)}</td><td>{order.payment_method}<br />{order.payment_status}</td><td><select aria-label={`Update ${order.order_number} status`} disabled={busy || order.order_status === "delivered" || order.order_status === "cancelled"} value={order.order_status} onChange={(event) => { const status = event.target.value; void onUpdate(order, status); }}><option value="pending">Pending</option><option value="confirmed">Confirmed</option><option value="processing">Processing</option><option value="out_for_delivery">Out for delivery</option><option value="delivered">Delivered</option><option value="cancelled">Cancel order</option></select></td><td><div className="table-actions">{order.order_status === "processing" || order.order_status === "confirmed" ? <select aria-label={`Choose delivery staff for ${order.order_number}`} value={assignments[order.id] ?? ""} onChange={(event) => setAssignments((current) => ({ ...current, [order.id]: event.target.value }))}><option value="">Assign staff</option>{staff.map((person) => <option key={person.id} value={person.id}>{person.full_name}</option>)}</select> : order.order_status === "out_for_delivery" ? <span>En route</span> : <span>—</span>}</div></td></tr>)}{!orders.length && <tr><td colSpan={6}>No orders yet.</td></tr>}</tbody></table></div>;
}
