import { notFound } from "next/navigation";
import { OrderTracker } from "@/app/orders/order-tracker";
import { requireUser } from "@/lib/auth";
import type { Order, OrderEvent, OrderItem, Profile } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await requireUser();
  const { data, error: orderError } = await supabase.from("orders").select("*").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (orderError) throw orderError;
  if (!data) notFound();
  const order = data as Order;
  const [{ data: items, error: itemsError }, { data: events, error: eventsError }, { data: assignment, error: assignmentError }] = await Promise.all([
    supabase.from("order_items").select("*").eq("order_id", id).order("created_at"),
    supabase.from("order_status_events").select("*").eq("order_id", id).order("created_at"),
    supabase.from("delivery_assignments").select("delivery_user_id").eq("order_id", id).maybeSingle(),
  ]);
  if (itemsError) throw itemsError;
  if (eventsError) throw eventsError;
  if (assignmentError) throw assignmentError;
  let deliveryPerson: Profile | null = null;
  if (assignment?.delivery_user_id) {
    const { data: profile, error: profileError } = await supabase.from("profiles").select("id,full_name,phone,role").eq("id", assignment.delivery_user_id).maybeSingle();
    if (profileError) throw profileError;
    deliveryPerson = profile as Profile | null;
  }
  return <OrderTracker initialOrder={order} initialItems={(items as OrderItem[] | null) ?? []} initialEvents={(events as OrderEvent[] | null) ?? []} initialDeliveryPerson={deliveryPerson} />;
}
