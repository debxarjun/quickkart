import "server-only";
import type { Product, ProductCategory, StoreBanner } from "@/lib/types";

export const categories = [
  { name: "Fruits & vegetables", emoji: "🥑", tint: "mint" },
  { name: "Dairy & breakfast", emoji: "🥛", tint: "cream" },
  { name: "Snacks & treats", emoji: "🍪", tint: "peach" },
  { name: "Drinks", emoji: "🥤", tint: "sky" },
  { name: "Pantry staples", emoji: "🫙", tint: "lavender" },
  { name: "Home care", emoji: "🧽", tint: "butter" },
];

export const demoProducts: Product[] = [
  { id: "apples", name: "Kashmiri apples", description: "Crisp, sweet and hand-picked", category: "Fruits & vegetables", unit: "4 pcs · 600 g", price: 149, mrp: 179, image_url: null, emoji: "🍎", stock_quantity: 38, low_stock_threshold: 5, is_active: true },
  { id: "bananas", name: "Robusta bananas", description: "Naturally ripened, locally sourced", category: "Fruits & vegetables", unit: "6 pcs", price: 49, mrp: 60, image_url: null, emoji: "🍌", stock_quantity: 64, low_stock_threshold: 8, is_active: true },
  { id: "avocado", name: "Hass avocado", description: "Creamy and ready to enjoy", category: "Fruits & vegetables", unit: "1 pc · 200 g", price: 89, mrp: 110, image_url: null, emoji: "🥑", stock_quantity: 19, low_stock_threshold: 5, is_active: true },
  { id: "tomatoes", name: "Farm-fresh tomatoes", description: "Juicy red salad tomatoes", category: "Fruits & vegetables", unit: "500 g", price: 34, mrp: 42, image_url: null, emoji: "🍅", stock_quantity: 52, low_stock_threshold: 10, is_active: true },
  { id: "milk", name: "Toned milk", description: "Pasteurised · keep refrigerated", category: "Dairy & breakfast", unit: "1 L pouch", price: 62, mrp: 65, image_url: null, emoji: "🥛", stock_quantity: 42, low_stock_threshold: 8, is_active: true },
  { id: "eggs", name: "Farm eggs", description: "Protein-rich brown eggs", category: "Dairy & breakfast", unit: "6 pcs", price: 72, mrp: 84, image_url: null, emoji: "🥚", stock_quantity: 23, low_stock_threshold: 6, is_active: true },
  { id: "curd", name: "Classic thick curd", description: "Set fresh every morning", category: "Dairy & breakfast", unit: "400 g tub", price: 48, mrp: 55, image_url: null, emoji: "🥣", stock_quantity: 25, low_stock_threshold: 6, is_active: true },
  { id: "bread", name: "Whole wheat bread", description: "Soft, wholesome everyday loaf", category: "Dairy & breakfast", unit: "400 g loaf", price: 45, mrp: 50, image_url: null, emoji: "🍞", stock_quantity: 30, low_stock_threshold: 6, is_active: true },
  { id: "chips", name: "Sea salt kettle chips", description: "Small-batch · extra crunchy", category: "Snacks & treats", unit: "150 g pack", price: 79, mrp: 99, image_url: null, emoji: "🥔", stock_quantity: 28, low_stock_threshold: 5, is_active: true },
  { id: "chocolate", name: "Dark chocolate bites", description: "Rich cocoa, little square joy", category: "Snacks & treats", unit: "100 g bar", price: 110, mrp: 130, image_url: null, emoji: "🍫", stock_quantity: 16, low_stock_threshold: 4, is_active: true },
  { id: "cookies", name: "Butter cookies", description: "A lovely little tea-time treat", category: "Snacks & treats", unit: "200 g pack", price: 65, mrp: 75, image_url: null, emoji: "🍪", stock_quantity: 24, low_stock_threshold: 5, is_active: true },
  { id: "juice", name: "Cold-pressed orange juice", description: "No added sugar · keep chilled", category: "Drinks", unit: "250 ml bottle", price: 85, mrp: 99, image_url: null, emoji: "🍊", stock_quantity: 18, low_stock_threshold: 4, is_active: true },
  { id: "coffee", name: "House blend coffee", description: "Smooth medium roast grounds", category: "Pantry staples", unit: "200 g pouch", price: 249, mrp: 299, image_url: null, emoji: "☕", stock_quantity: 15, low_stock_threshold: 3, is_active: true },
  { id: "rice", name: "Everyday basmati rice", description: "Aromatic long-grain rice", category: "Pantry staples", unit: "1 kg bag", price: 139, mrp: 159, image_url: null, emoji: "🍚", stock_quantity: 41, low_stock_threshold: 6, is_active: true },
  { id: "dishwash", name: "Lemon dish wash", description: "Tough on grease, easy rinse", category: "Home care", unit: "500 ml bottle", price: 99, mrp: 115, image_url: null, emoji: "🧼", stock_quantity: 12, low_stock_threshold: 4, is_active: true },
];

export async function getCatalogProducts(includeInactive = false): Promise<Product[]> {
  const { isSupabaseConfigured } = await import("@/lib/supabase/env");
  if (!isSupabaseConfigured()) return demoProducts;
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  let query = supabase.from("products").select("*").order("category").order("name");
  if (!includeInactive) query = query.eq("is_active", true);
  const { data, error } = await query;
  if (error) throw error;
  const rows = (data as (Omit<Product, "id"> & { id: string | number })[] | null) ?? [];
  return rows.map((product) => ({ ...product, id: String(product.id) }));
}

export async function getCatalogCategories(): Promise<ProductCategory[]> {
  const fallback = categories.map((category, index) => ({ ...category, sort_order: index * 10, is_active: true }));
  const { isSupabaseConfigured } = await import("@/lib/supabase/env");
  if (!isSupabaseConfigured()) return fallback;
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.from("product_categories").select("name,emoji,sort_order,is_active").eq("is_active", true).order("sort_order").order("name");
  if (error) {
    console.error("QuickKart categories are unavailable; using the built-in category list.", error.message);
    return fallback;
  }
  const result = (data as ProductCategory[] | null) ?? [];
  return result.length ? result : fallback;
}

export async function getStoreBanners(): Promise<StoreBanner[]> {
  const { isSupabaseConfigured } = await import("@/lib/supabase/env");
  if (!isSupabaseConfigured()) return [];
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.from("store_banners").select("*").eq("is_active", true).order("sort_order").limit(5);
  if (error) {
    console.error("QuickKart promotions are unavailable; using the built-in storefront banners.", error.message);
    return [];
  }
  return (data as StoreBanner[] | null) ?? [];
}
