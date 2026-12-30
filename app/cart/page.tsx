import type { Metadata } from "next";
import { CartView } from "@/components/cart-view";
import { getCatalogProducts } from "@/lib/catalog";

export const metadata: Metadata = { title: "Your basket" };

export default async function CartPage() {
  const products = await getCatalogProducts();
  const onlinePaymentsEnabled = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
  return <CartView products={products} onlinePaymentsEnabled={onlinePaymentsEnabled} />;
}
