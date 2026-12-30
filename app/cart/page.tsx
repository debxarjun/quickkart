import type { Metadata } from "next";
import { CartView } from "@/components/cart-view";
import { getCatalogProducts } from "@/lib/catalog";

export const metadata: Metadata = { title: "Your basket" };

export default async function CartPage({ searchParams }: { searchParams: Promise<{ "stock-adjusted"?: string }> }) {
  const params = await searchParams;
  const products = await getCatalogProducts();
  const onlinePaymentsEnabled = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
  const initialNotice = params["stock-adjusted"] === "1" ? "We added the available quantities to your basket; a few were adjusted to live stock." : "";
  return <CartView products={products} onlinePaymentsEnabled={onlinePaymentsEnabled} initialNotice={initialNotice} />;
}
