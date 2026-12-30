"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useCart } from "@/components/cart-provider";
import { inr, shortDate } from "@/lib/format";
import type { Order, OrderItem, Product } from "@/lib/types";

export function OrderList({ orders, products }: { orders: { order: Order; items: OrderItem[] }[]; products: Product[] }) {
  const router = useRouter();
  const { cart, setQuantity } = useCart();
  const [notice, setNotice] = useState("");
  const reorder = (items: OrderItem[]) => {
    let added = 0;
    let adjusted = false;
    for (const item of items) {
      const productId = item.product_id == null ? "" : String(item.product_id);
      const product = products.find((candidate) => candidate.id === productId);
      if (!product || product.stock_quantity < 1) continue;
      const existingQuantity = cart[productId] ?? 0;
      const quantityToAdd = Math.min(item.quantity, Math.max(0, product.stock_quantity - existingQuantity), 50 - existingQuantity);
      if (quantityToAdd < item.quantity) adjusted = true;
      if (quantityToAdd < 1) continue;
      setQuantity(productId, existingQuantity + quantityToAdd);
      added += 1;
    }
    if (added) {
      router.push(adjusted ? "/cart?stock-adjusted=1" : "/cart");
    }
    else setNotice("Those products aren’t available right now.");
  };
  if (!orders.length) return <div className="cart-empty"><span aria-hidden="true">🧺</span><h2>Your order story starts here</h2><p>Your future favourites will show up on this page.</p><Link className="button button-primary" href="/">Shop groceries</Link></div>;
  return <div>{notice && <p className="notice info">{notice}</p>}<div className="orders-list">{orders.map(({ order, items }) => <article className="order-row" key={order.id}><div><h3>{order.order_number}</h3><p>{shortDate(order.created_at)} · {items.length} {items.length === 1 ? "product" : "products"} · {order.payment_method}</p><span className={`status-badge ${order.order_status}`}>{order.order_status.replaceAll("_", " ")}</span><span className={`status-badge ${order.payment_status}`} style={{ marginLeft: 6 }}>{order.payment_status.replaceAll("_", " ")}</span></div><div className="order-row-right"><strong>{inr(order.total_amount)}</strong><Link className="text-button" href={`/orders/${order.id}`}>{["pending", "confirmed", "processing", "out_for_delivery"].includes(order.order_status) ? "Track order →" : "View details →"}</Link><br /><button className="text-button" onClick={() => reorder(items)}>Order again</button></div></article>)}</div></div>;
}
