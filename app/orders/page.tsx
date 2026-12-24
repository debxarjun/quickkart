import type { Metadata } from "next";
import { OrderList } from "@/app/orders/order-list";
import { getCatalogProducts } from "@/lib/catalog";
import { requireUser } from "@/lib/auth";
import type { Order, OrderItem } from "@/lib/types";

export const metadata: Metadata = { title: "My orders" };
export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const { supabase, user } = await requireUser();
  const [{ data: rows }, products] = await Promise.all([
    supabase.from("orders").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
    getCatalogProducts(),
  ]);
  const orders = (rows as Order[] | null) ?? [];
  const { data: items } = orders.length ? await supabase.from("order_items").select("*").in("order_id", orders.map((order) => order.id)) : { data: [] };
  const byOrder = new Map<string, OrderItem[]>();
  for (const item of (items as OrderItem[] | null) ?? []) byOrder.set(item.order_id, [...(byOrder.get(item.order_id) ?? []), item]);
  return <div className="page-shell"><div className="page-title-row"><div><span className="eyebrow">FROM OUR STORE TO YOUR DOOR</span><h1>My orders.</h1><p>Everything you’ve ordered, all in one place.</p></div></div><OrderList orders={orders.map((order) => ({ order, items: byOrder.get(order.id) ?? [] }))} products={products} /></div>;
}
