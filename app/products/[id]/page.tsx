import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCatalogProducts } from "@/lib/catalog";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { Product, ProductReview } from "@/lib/types";
import { ProductDetail } from "./product-detail";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const products = await getCatalogProducts();
  const product = products.find((item) => item.id === id);
  return { title: product?.name ?? "Product details" };
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const products = await getCatalogProducts();
  const product = products.find((item) => item.id === id);
  if (!product) notFound();

  let reviews: ProductReview[] = [];
  let variants: Product[] = [product];
  let canReview = false;
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const [reviewResult, userResult] = await Promise.all([
      supabase.from("product_reviews").select("id,product_id,rating,review,created_at").eq("product_id", Number(id)).eq("is_published", true).order("created_at", { ascending: false }).limit(40),
      supabase.auth.getUser(),
    ]);
    if (reviewResult.error) throw reviewResult.error;
    reviews = (reviewResult.data as ProductReview[] | null) ?? [];
    if (product.variant_group) variants = products.filter((item) => item.variant_group === product.variant_group);
    const user = userResult.data.user;
    if (user) {
      const { data: deliveredOrders, error: ordersError } = await supabase.from("orders").select("id").eq("user_id", user.id).eq("order_status", "delivered");
      if (ordersError) throw ordersError;
      const orderIds = (deliveredOrders ?? []).map((order) => order.id as string);
      if (orderIds.length) {
        const { data: purchased, error: itemsError } = await supabase.from("order_items").select("id").eq("product_id", Number(id)).in("order_id", orderIds).limit(1);
        if (itemsError) throw itemsError;
        canReview = Boolean(purchased?.length);
      }
    }
  }
  return <div className="page-shell product-page"><ProductDetail product={product} variants={variants} reviews={reviews} canReview={canReview} /><section className="surface-card product-about"><h2>Good to know</h2><p>{product.description || "Picked with care from your neighbourhood store."}</p><p>Every product is checked against live store stock before checkout. Your order is packed fresh and delivered to your saved address.</p></section></div>;
}
