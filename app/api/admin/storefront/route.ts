import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

async function authorize() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase, error: NextResponse.json({ error: "Sign in to manage the store." }, { status: 401 }) };
  const { data: profile, error } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (error) return { supabase, error: NextResponse.json({ error: "Could not verify store access." }, { status: 503 }) };
  if (profile?.role !== "admin") return { supabase, error: NextResponse.json({ error: "Administrator access required." }, { status: 403 }) };
  return { supabase, error: null };
}

function message(error: unknown) {
  const raw = error instanceof Error ? error.message : "The store update did not finish.";
  if (/duplicate key|already exists/i.test(raw)) return "That category already exists.";
  if (/check constraint|invalid input/i.test(raw)) return "Check the values and try again.";
  return raw.slice(0, 220);
}

export async function POST(request: Request) { return mutate(request, "create"); }
export async function PATCH(request: Request) { return mutate(request, "update"); }
export async function DELETE(request: Request) { return mutate(request, "deactivate"); }

async function mutate(request: Request, fallbackAction: "create" | "update" | "deactivate") {
  const auth = await authorize();
  if (auth.error) return auth.error;
  try {
    const body = await request.json() as Record<string, unknown>;
    const kind = body.kind;
    const action = typeof body.action === "string" ? body.action : fallbackAction;
    if (action !== "create" && action !== "update" && action !== "deactivate") return NextResponse.json({ error: "Unsupported store action." }, { status: 400 });
    if (kind === "category") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const emoji = typeof body.emoji === "string" ? body.emoji.trim().slice(0, 12) || "🛒" : "🛒";
      const sort_order = Number.isInteger(Number(body.sort_order)) ? Number(body.sort_order) : 100;
      if (action === "create") {
        if (name.length < 2 || name.length > 80) throw new Error("Category names need 2 to 80 characters.");
        const { data, error } = await auth.supabase.from("product_categories").insert({ name, emoji, sort_order, is_active: true }).select("*").single();
        if (error) throw error;
        return NextResponse.json({ category: data });
      }
      if (!name) return NextResponse.json({ error: "Category name is required." }, { status: 400 });
      const { data, error } = await auth.supabase.from("product_categories").update(action === "deactivate" ? { is_active: false } : { emoji, sort_order, is_active: body.is_active !== false }).eq("name", name).select("*").single();
      if (error) throw error;
      return NextResponse.json({ category: data });
    }
    if (kind === "banner") {
      const id = typeof body.id === "string" ? body.id : "";
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const subtitle = typeof body.subtitle === "string" ? body.subtitle.trim().slice(0, 180) : "";
      const cta_label = typeof body.cta_label === "string" ? body.cta_label.trim().slice(0, 40) || "Shop now" : "Shop now";
      const theme = body.theme === "peach" || body.theme === "sky" || body.theme === "cream" ? body.theme : "mint";
      const banner = { title, subtitle, cta_label, category: typeof body.category === "string" && body.category ? body.category : null, emoji: typeof body.emoji === "string" ? body.emoji.trim().slice(0, 12) || "🛍️" : "🛍️", theme, is_active: body.is_active !== false, sort_order: Number.isInteger(Number(body.sort_order)) ? Number(body.sort_order) : 100 };
      if (action !== "deactivate" && (title.length < 2 || title.length > 100)) throw new Error("Banner titles need 2 to 100 characters.");
      if (action === "create") {
        const { data, error } = await auth.supabase.from("store_banners").insert(banner).select("*").single();
        if (error) throw error;
        return NextResponse.json({ banner: data });
      }
      if (!id) return NextResponse.json({ error: "Banner ID is required." }, { status: 400 });
      const { data, error } = await auth.supabase.from("store_banners").update(action === "deactivate" ? { is_active: false } : banner).eq("id", id).select("*").single();
      if (error) throw error;
      return NextResponse.json({ banner: data });
    }
    if (kind === "window") {
      const id = typeof body.id === "string" ? body.id : "";
      const label = typeof body.label === "string" ? body.label.trim() : "";
      const starts_at = typeof body.starts_at === "string" ? new Date(body.starts_at) : null;
      const ends_at = typeof body.ends_at === "string" ? new Date(body.ends_at) : null;
      const capacity = Number(body.capacity);
      if (action !== "deactivate" && (label.length < 3 || !starts_at || !ends_at || !Number.isFinite(starts_at.getTime()) || !Number.isFinite(ends_at.getTime()) || starts_at <= new Date() || ends_at <= starts_at || !Number.isInteger(capacity) || capacity < 1 || capacity > 500)) throw new Error("Choose a future delivery slot, an end time after its start, and capacity from 1 to 500.");
      const window = { label, starts_at: starts_at?.toISOString(), ends_at: ends_at?.toISOString(), capacity, is_active: body.is_active !== false };
      if (action === "create") {
        const { data, error } = await auth.supabase.from("quickkart_delivery_windows").insert(window).select("*").single();
        if (error) throw error;
        return NextResponse.json({ window: data });
      }
      if (!id) return NextResponse.json({ error: "Delivery slot ID is required." }, { status: 400 });
      const { data, error } = await auth.supabase.from("quickkart_delivery_windows").update(action === "deactivate" ? { is_active: false } : window).eq("id", id).select("*").single();
      if (error) throw error;
      return NextResponse.json({ window: data });
    }
    return NextResponse.json({ error: "Choose a category, banner, or delivery slot." }, { status: 400 });
  } catch (error) { return NextResponse.json({ error: message(error) }, { status: 400 }); }
}
