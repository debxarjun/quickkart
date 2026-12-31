import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type ProductInput = { id?: unknown; name?: unknown; description?: unknown; category?: unknown; unit?: unknown; price?: unknown; mrp?: unknown; image_url?: unknown; variant_group?: unknown; brand?: unknown; emoji?: unknown; stock_quantity?: unknown; low_stock_threshold?: unknown; is_active?: unknown };

function normalize(body: ProductInput) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim() : "";
  const unit = typeof body.unit === "string" ? body.unit.trim() : "";
  const price = Number(body.price);
  const mrp = Number(body.mrp);
  const stock = Number(body.stock_quantity);
  const threshold = Number(body.low_stock_threshold);
  if (name.length < 2 || name.length > 120 || !category || category.length > 80 || !unit || unit.length > 80) throw new Error("Add a product name, category, and unit.");
  if (![price, mrp].every(Number.isFinite) || price < 0 || mrp < price) throw new Error("The MRP must be at least the selling price.");
  if (!Number.isInteger(stock) || stock < 0 || !Number.isInteger(threshold) || threshold < 0) throw new Error("Stock and low-stock threshold must be zero or greater.");
  const image = typeof body.image_url === "string" ? body.image_url.trim() : "";
  if (image) {
    let imageUrl: URL;
    try { imageUrl = new URL(image); } catch { throw new Error("Use a valid secure product image URL."); }
    const projectOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "";
    const ownStorageImage = Boolean(projectOrigin && imageUrl.origin === projectOrigin && imageUrl.pathname.startsWith("/storage/v1/object/public/product-images/"));
    if (imageUrl.protocol !== "https:" || (imageUrl.hostname !== "images.unsplash.com" && !ownStorageImage)) throw new Error("Choose a secure Unsplash image or upload an image to the QuickKart product library.");
  }
  const variant_group = typeof body.variant_group === "string" ? body.variant_group.trim().slice(0, 100) || null : null;
  const brand = typeof body.brand === "string" ? body.brand.trim().slice(0, 80) || null : null;
  return { name, description: typeof body.description === "string" ? body.description.trim().slice(0, 500) : "", category, unit, price, mrp, image_url: image || null, variant_group, brand, emoji: typeof body.emoji === "string" ? body.emoji.trim().slice(0, 12) || "🛒" : "🛒", stock_quantity: stock, low_stock_threshold: threshold };
}

async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase, response: NextResponse.json({ error: "Sign in to continue." }, { status: 401 }) };
  const { data: profile, error: profileError } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profileError) return { supabase, response: NextResponse.json({ error: "Could not verify administrator access." }, { status: 503 }) };
  if (profile?.role !== "admin") return { supabase, response: NextResponse.json({ error: "Administrator access required." }, { status: 403 }) };
  return { supabase, response: null };
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdmin();
    if (auth.response) return auth.response;
    const body = await request.json() as ProductInput;
    const { data, error } = await auth.supabase.from("products").insert({ ...normalize(body), is_active: body.is_active !== false }).select("*").single();
    if (error) throw error;
    return NextResponse.json({ product: { ...data, id: String(data.id) } }, { status: 201 });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Product couldn’t be saved." }, { status: 400 }); }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAdmin();
    if (auth.response) return auth.response;
    const body = await request.json() as ProductInput;
    if (typeof body.id !== "string") return NextResponse.json({ error: "Product ID is required." }, { status: 400 });
    const { data, error } = await auth.supabase.from("products").update({ ...normalize(body), is_active: body.is_active !== false }).eq("id", body.id).select("*").single();
    if (error) throw error;
    return NextResponse.json({ product: { ...data, id: String(data.id) } });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Product couldn’t be updated." }, { status: 400 }); }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAdmin();
    if (auth.response) return auth.response;
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return NextResponse.json({ error: "Product ID is required." }, { status: 400 });
    const { error } = await auth.supabase.from("products").update({ is_active: false }).eq("id", id).select("id").single();
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch { return NextResponse.json({ error: "Product couldn’t be deactivated." }, { status: 400 }); }
}
