import { requireRole } from "@/lib/auth";
import { DeliveryQueue } from "@/app/delivery/delivery-queue";
import type { Order } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function DeliveryPage() {
  const { supabase, user } = await requireRole("delivery");
  const { data: assignments, error: assignmentsError } = await supabase.from("delivery_assignments").select("order_id").eq("delivery_user_id", user.id);
  if (assignmentsError) throw assignmentsError;
  const ids = (assignments ?? []).map((item) => item.order_id as string);
  const { data, error: ordersError } = ids.length ? await supabase.from("orders").select("*").in("id", ids).order("created_at", { ascending: false }).limit(50) : { data: [], error: null };
  if (ordersError) throw ordersError;
  return <div className="page-shell"><div className="page-title-row"><div><span className="eyebrow">DELIVERY CREW</span><h1>On the way.</h1><p>Your current stops and recent deliveries.</p></div></div><DeliveryQueue initialOrders={(data as Order[] | null) ?? []} /></div>;
}
