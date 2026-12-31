import { requireRole } from "@/lib/auth";
import { AdminDashboard } from "@/app/admin/admin-dashboard";
import { StoreOpsPanel, type InventoryEvent } from "@/app/admin/store-ops-panel";
import { getCatalogProducts } from "@/lib/catalog";
import type { DeliveryWindow, Order, Product, ProductCategory, Profile, StoreBanner } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const { supabase } = await requireRole("admin");
  const [{ data: stats, error: statsError }, { data: orderData, error: ordersError }, products, { data: staffData, error: staffError }, { data: slotData, error: slotsError }, { data: categoryData, error: categoriesError }, { data: bannerData, error: bannersError }, { data: windowData, error: windowsError }, { data: inventoryData, error: inventoryError }] = await Promise.all([
    supabase.rpc("quickkart_admin_summary").single(),
    supabase.from("orders").select("*").order("created_at", { ascending: false }).limit(100),
    getCatalogProducts(true),
    supabase.from("profiles").select("id,full_name,phone,role").eq("role", "delivery").order("full_name"),
    supabase.from("delivery_slots").select("slot,user_id").order("slot"),
    supabase.from("product_categories").select("name,emoji,sort_order,is_active").order("sort_order").order("name"),
    supabase.from("store_banners").select("*").order("sort_order"),
    supabase.from("quickkart_delivery_windows").select("*").order("starts_at").limit(50),
    supabase.from("inventory_events").select("id,product_id,previous_quantity,new_quantity,adjustment,reason,created_at,products(name)").order("created_at", { ascending: false }).limit(30),
  ]);
  if (statsError) throw statsError;
  if (ordersError) throw ordersError;
  if (staffError) throw staffError;
  if (slotsError) throw slotsError;
  if (categoriesError) throw categoriesError;
  if (bannersError) throw bannersError;
  if (windowsError) throw windowsError;
  if (inventoryError) throw inventoryError;
  if (!stats) throw new Error("Store summary is not available yet.");
  const events: InventoryEvent[] = ((inventoryData ?? []) as unknown as { id: number; product_id: number; previous_quantity: number; new_quantity: number; adjustment: number; reason: string; created_at: string; products: { name: string } | { name: string }[] | null }[]).map((event) => ({ ...event, product_name: Array.isArray(event.products) ? event.products[0]?.name ?? "Removed product" : event.products?.name ?? "Removed product" }));
  return <div className="page-shell"><div className="page-title-row"><div><span className="eyebrow">THE STORE AT A GLANCE</span><h1>Store dashboard.</h1><p>Orders, stock and the people bringing it all together.</p></div><div className="status-badge">{(staffData?.length ?? 0)} / 2 delivery staff</div></div><AdminDashboard summary={stats as AdminPageSummary | null} initialOrders={(orderData as Order[] | null) ?? []} initialProducts={products as Product[]} staff={(staffData as Profile[] | null) ?? []} slots={(slotData as { slot: number; user_id: string }[] | null) ?? []} categories={(categoryData as ProductCategory[] | null) ?? []} storeOps={<StoreOpsPanel initialCategories={(categoryData as ProductCategory[] | null) ?? []} initialBanners={(bannerData as StoreBanner[] | null) ?? []} initialWindows={(windowData as DeliveryWindow[] | null) ?? []} inventoryEvents={events} />} /></div>;
}

type AdminPageSummary = { total_orders: number; today_orders: number; today_sales: number; week_sales: number; month_sales: number; pending_orders: number; active_deliveries: number; delivered_orders: number; cancelled_orders: number; low_stock_products: number };
