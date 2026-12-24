"use client";

import Link from "next/link";
import { useState } from "react";
import { errorMessage, dateTime, inr } from "@/lib/format";
import type { Order, OrderItem } from "@/lib/types";

export function AdminOrderDetail({ order: initial, items }: { order: Order; items: OrderItem[] }) {
  const [order, setOrder] = useState(initial);
  const [status, setStatus] = useState(initial.order_status);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const update = async () => {
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/admin/orders/${order.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
      const data = await response.json() as { error?: string; order?: Order; refundStatus?: string };
      if (!response.ok && response.status !== 202) throw new Error(data.error ?? "Order status update failed.");
      setOrder((current) => ({ ...current, order_status: status, payment_status: data.refundStatus === "processed" ? "refunded" : current.payment_status }));
      setMessage(data.refundStatus === "pending" ? "Order cancelled. Refund reconciliation is pending." : "Order updated.");
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  };
  const stages = ["confirmed", "processing", "out_for_delivery", "delivered"];
  return <div className="page-shell"><div className="page-title-row"><div><span className="eyebrow">STORE ORDER</span><h1>{order.order_number}</h1><p>Placed {dateTime(order.created_at)}</p></div><Link href="/admin" className="button button-outline">Back to dashboard</Link></div>{message && <p className="notice info">{message}</p>}<div className="order-detail-grid"><section><div className="surface-card" style={{ marginBottom: 13 }}><div className="page-title-row" style={{ alignItems: "center", marginBottom: 14 }}><div><h2 style={{ margin: 0, fontSize: 15 }}>Order status</h2><span className={`status-badge ${order.order_status}`}>{order.order_status.replaceAll("_", " ")}</span></div><div className="table-actions"><select aria-label="New order status" value={status} onChange={(event) => setStatus(event.target.value as Order["order_status"])} disabled={order.order_status === "delivered" || order.order_status === "cancelled"}><option value="pending">Pending</option>{stages.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}<option value="cancelled">Cancelled</option></select><button className="button button-primary" onClick={() => void update()} disabled={busy || status === order.order_status}>{busy ? "Saving…" : "Save status"}</button></div></div><p className="legal-note">Dispatch requires assigning one of the two delivery staff in the dashboard. Use the Orders tab to assign and dispatch.</p></div><div className="surface-card"><h2 style={{ fontSize: 14, margin: "0 0 15px" }}>Order items</h2>{items.map((item) => <div className="order-detail-item" key={item.id} style={{ padding: "7px 0" }}><span>{item.quantity} × {item.product_name} · {item.unit}</span><strong>{inr(item.line_total)}</strong></div>)}<div className="summary-row" style={{ borderTop: "1px solid var(--line)", paddingTop: 12, marginTop: 10 }}><span>Subtotal</span><strong>{inr(order.subtotal)}</strong></div><div className="summary-row"><span>Delivery</span><strong>{order.delivery_fee ? inr(order.delivery_fee) : "Free"}</strong></div><div className="summary-row summary-total"><span>Total</span><strong>{inr(order.total_amount)}</strong></div></div></section><aside><section className="surface-card"><h2 style={{ fontSize: 14, margin: "0 0 13px" }}>Customer & address</h2><strong style={{ fontSize: 12 }}>{order.delivery_name}</strong><p className="legal-note">{order.delivery_phone ?? "No phone number saved"}</p><p style={{ fontSize: 11, lineHeight: 1.7 }}>{order.address_label}<br />{order.address_line}{order.landmark ? ` · ${order.landmark}` : ""}<br />{order.city}, {order.state} {order.pincode}</p></section><section className="surface-card" style={{ marginTop: 12 }}><h2 style={{ fontSize: 14, margin: "0 0 13px" }}>Payment</h2><div className="summary-row"><span>Method</span><strong>{order.payment_method}</strong></div><div className="summary-row"><span>Status</span><strong>{order.payment_status}</strong></div><div className="summary-row"><span>Estimate</span><strong>{order.estimated_delivery_min}–{order.estimated_delivery_max} min</strong></div></section></aside></div></div>;
}
