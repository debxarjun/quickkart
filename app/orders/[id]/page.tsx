import { notFound } from "next/navigation";
import { OrderTracker } from "@/app/orders/order-tracker";
import { requireUser } from "@/lib/auth";
import type { Order, OrderEvent, OrderItem, Profile } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await requireUser();
  const { data } = await supabase.from("orders").select("*").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!data) notFound();
  const order = data as Order;
  const [{ data: items }, { data: events }, { data: assignment }] = await Promise.all([
    supabase.from("order_items").select("*").eq("order_id", id).order("created_at"),
    supabase.from("order_status_events").select("*").eq("order_id", id).order("created_at"),
    supabase.from("delivery_assignments").select("delivery_user_id").eq("order_id", id).maybeSingle(),
  ]);
  let deliveryPerson: Profile | null = null;
  if (assignment?.delivery_user_id) {
    const { data: profile } = await supabase.from("profiles").select("id,full_name,phone,role").eq("id", assignment.delivery_user_id).maybeSingle();
    deliveryPerson = profile as Profile | null;
  }
  return <OrderTracker initialOrder={order} initialItems={(items as OrderItem[] | null) ?? []} initialEvents={(events as OrderEvent[] | null) ?? []} initialDeliveryPerson={deliveryPerson} />;
}
