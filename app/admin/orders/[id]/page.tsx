import { notFound } from "next/navigation";
import { AdminOrderDetail } from "@/app/admin/orders/[id]/admin-order-detail";
import { requireRole } from "@/lib/auth";
import type { Order, OrderItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireRole("admin");
  const [{ data: order, error: orderError }, { data: items, error: itemsError }] = await Promise.all([
    supabase.from("orders").select("*").eq("id", id).maybeSingle(),
    supabase.from("order_items").select("*").eq("order_id", id).order("created_at"),
  ]);
  if (orderError) throw orderError;
  if (itemsError) throw itemsError;
  if (!order) notFound();
  return <AdminOrderDetail order={order as Order} items={(items as OrderItem[] | null) ?? []} />;
}
