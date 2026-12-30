"use client";

import { useState } from "react";
import { errorMessage, inr, shortDate } from "@/lib/format";
import { googleMapsSearchUrl } from "@/lib/url";
import type { Order } from "@/lib/types";

export function DeliveryQueue({ initialOrders }: { initialOrders: Order[] }) {
  const [orders, setOrders] = useState(initialOrders);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState<"success" | "error">("success");
  const markDelivered = async (order: Order) => {
    setBusy(order.id); setNotice("");
    try {
      const response = await fetch(`/api/delivery/orders/${order.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "delivered" }) });
      const data = await response.json() as { error?: string; order?: Order };
      if (!response.ok) throw new Error(data.error ?? "Couldn’t complete the delivery.");
      setOrders((current) => current.map((item) => item.id === order.id ? { ...item, ...(data.order ?? {}), order_status: "delivered" } : item)); setNotice(`${order.order_number} marked delivered.`); setNoticeTone("success");
    } catch (error) { setNotice(errorMessage(error)); setNoticeTone("error"); }
    finally { setBusy(null); }
  };
  const active = orders.filter((order) => order.order_status === "out_for_delivery");
  const complete = orders.filter((order) => order.order_status === "delivered");
  return <div>{notice && <p className={"notice " + noticeTone} role={noticeTone === "error" ? "alert" : "status"}>{notice}</p>}<div className="role-banner"><span className="role-icon">🚲</span><span><strong>Your assigned deliveries</strong><small>Only orders assigned to your QuickKart account appear here.</small></span></div><h2 style={{ fontSize: 15 }}>On the way · {active.length}</h2>{active.length ? <div className="orders-list">{active.map((order) => <article className="surface-card" key={order.id}><div className="page-title-row" style={{ alignItems: "center", marginBottom: 13 }}><div><span className="status-badge out_for_delivery" style={{ margin: "0 0 7px" }}>Out for delivery</span><h3 style={{ margin: 0, fontSize: 15 }}>{order.order_number}</h3><p>{order.delivery_name} · {order.delivery_phone ?? "No phone saved"}</p></div><strong>{inr(order.total_amount)}</strong></div><div className="notice info" style={{ margin: "0 0 13px" }}><strong>{order.address_label}</strong><br />{order.address_line}{order.landmark ? ` · ${order.landmark}` : ""}<br />{order.city}, {order.state} {order.pincode}<br /><a className="inline-link" href={googleMapsSearchUrl(order)} target="_blank" rel="noreferrer">Open delivery location in Google Maps →</a></div><p className="legal-note">Placed {shortDate(order.created_at)} · {order.payment_method} · {order.payment_status}</p><button className="button button-primary" disabled={busy === order.id} onClick={() => void markDelivered(order)}>{busy === order.id ? "Updating…" : "Mark delivered"}</button></article>)}</div> : <div className="empty-state"><span>✓</span><h3>No active deliveries</h3><p>New orders assigned to you will appear here.</p></div>}
    <h2 style={{ fontSize: 15, marginTop: 28 }}>Recently completed · {complete.length}</h2>{complete.length > 0 && <div className="orders-list">{complete.slice(0, 15).map((order) => <article className="order-row" key={order.id}><div><h3>{order.order_number}</h3><p>{order.delivery_name} · {order.city} · {shortDate(order.updated_at)}</p></div><span className="status-badge">Delivered</span></article>)}</div>}
  </div>;
}
