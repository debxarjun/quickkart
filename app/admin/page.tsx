import { requireRole } from "@/lib/auth";
import { AdminDashboard } from "@/app/admin/admin-dashboard";
import { getCatalogProducts } from "@/lib/catalog";
import type { Order, Profile, Product } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const { supabase } = await requireRole("admin");
  const [{ data: stats, error: statsError }, { data: orderData, error: ordersError }, products, { data: staffData, error: staffError }, { data: slotData, error: slotsError }] = await Promise.all([
    supabase.rpc("quickkart_admin_summary").single(),
    supabase.from("orders").select("*").order("created_at", { ascending: false }).limit(100),
    getCatalogProducts(true),
    supabase.from("profiles").select("id,full_name,phone,role").eq("role", "delivery").order("full_name"),
    supabase.from("delivery_slots").select("slot,user_id").order("slot"),
  ]);
  if (statsError) throw statsError;
  if (ordersError) throw ordersError;
  if (staffError) throw staffError;
  if (slotsError) throw slotsError;
  if (!stats) throw new Error("Store summary is not available yet.");
  return <div className="page-shell"><div className="page-title-row"><div><span className="eyebrow">THE STORE AT A GLANCE</span><h1>Store dashboard.</h1><p>Orders, stock and the people bringing it all together.</p></div><div className="status-badge">{(staffData?.length ?? 0)} / 2 delivery staff</div></div><AdminDashboard summary={stats as AdminPageSummary | null} initialOrders={(orderData as Order[] | null) ?? []} initialProducts={products as Product[]} staff={(staffData as Profile[] | null) ?? []} slots={(slotData as { slot: number; user_id: string }[] | null) ?? []} /></div>;
}

type AdminPageSummary = { total_orders: number; today_orders: number; today_sales: number; week_sales: number; month_sales: number; pending_orders: number; active_deliveries: number; delivered_orders: number; cancelled_orders: number; low_stock_products: number };
