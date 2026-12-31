import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!/^\d{1,18}$/.test(id)) return NextResponse.json({ error: "That product could not be found." }, { status: 404 });
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in to review a product." }, { status: 401 });
    const body = await request.json() as { rating?: unknown; review?: unknown };
    const rating = Number(body.rating);
    const review = typeof body.review === "string" ? body.review.trim() : "";
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || review.length > 1000) return NextResponse.json({ error: "Choose a rating from 1 to 5 and keep your review under 1,000 characters." }, { status: 400 });
    const { data: deliveredOrders, error: ordersError } = await supabase.from("orders").select("id").eq("user_id", user.id).eq("order_status", "delivered");
    if (ordersError) throw ordersError;
    const orderIds = (deliveredOrders ?? []).map((order) => order.id as string);
    if (!orderIds.length) return NextResponse.json({ error: "You can review this item after it has been delivered." }, { status: 403 });
    const { data: purchased, error: itemError } = await supabase.from("order_items").select("id").eq("product_id", Number(id)).in("order_id", orderIds).limit(1);
    if (itemError) throw itemError;
    if (!purchased?.length) return NextResponse.json({ error: "Only delivered products can be reviewed." }, { status: 403 });
    const { data, error } = await supabase.from("product_reviews").upsert({ product_id: Number(id), user_id: user.id, rating, review, is_published: true }, { onConflict: "product_id,user_id" }).select("id,product_id,rating,review,created_at").single();
    if (error) throw error;
    return NextResponse.json({ review: data });
  } catch {
    return NextResponse.json({ error: "Your review could not be saved. Please try again." }, { status: 500 });
  }
}
