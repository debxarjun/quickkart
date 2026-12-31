"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { LiveDeliveryMap } from "@/components/live-delivery-map";
import { createClient } from "@/lib/supabase/browser";
import { dateTime, errorMessage, inr } from "@/lib/format";
import { googleMapsSearchUrl } from "@/lib/url";
import type { DeliveryLocation, Order, OrderEvent, OrderItem, Profile } from "@/lib/types";

const stages: { status: Order["order_status"]; label: string; detail: string }[] = [
  { status: "pending", label: "Order placed", detail: "We’ve got your basket." },
  { status: "confirmed", label: "Order confirmed", detail: "Your store is getting it ready." },
  { status: "processing", label: "Packing your groceries", detail: "Your fresh picks are being packed." },
  { status: "out_for_delivery", label: "Out for delivery", detail: "It’s on the way to you." },
  { status: "delivered", label: "Delivered", detail: "Enjoy the good things." },
];

export function OrderTracker({ initialOrder, initialItems, initialEvents, initialDeliveryPerson }: { initialOrder: Order; initialItems: OrderItem[]; initialEvents: OrderEvent[]; initialDeliveryPerson: Profile | null }) {
  const router = useRouter();
  const [order, setOrder] = useState(initialOrder);
  const [events, setEvents] = useState(initialEvents);
  const [deliveryPerson, setDeliveryPerson] = useState(initialDeliveryPerson);
  const [deliveryLocation, setDeliveryLocation] = useState<DeliveryLocation | null>(null);
  const [deliveryCode, setDeliveryCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState<"info" | "error" | "success">("info");
  const currentIndex = stages.findIndex((stage) => stage.status === order.order_status);
  const canCancel = ["pending", "confirmed", "processing"].includes(order.order_status);
  const eventByStatus = useMemo(() => new Map(events.map((event) => [event.status, event])), [events]);

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    const refresh = async () => {
      try {
        const [orderResult, eventsResult, assignmentResult, locationResult] = await Promise.all([
          supabase.from("orders").select("*").eq("id", initialOrder.id).maybeSingle(),
          supabase.from("order_status_events").select("*").eq("order_id", initialOrder.id).order("created_at"),
          supabase.from("delivery_assignments").select("delivery_user_id").eq("order_id", initialOrder.id).maybeSingle(),
          supabase.from("delivery_locations").select("*").eq("order_id", initialOrder.id).maybeSingle(),
        ]);
        if (orderResult.error) throw orderResult.error;
        if (eventsResult.error) throw eventsResult.error;
        if (assignmentResult.error) throw assignmentResult.error;
        if (locationResult.error) throw locationResult.error;
        if (!active) return;
        const latestOrder = orderResult.data as Order | null;
        if (latestOrder) setOrder(latestOrder);
        if (eventsResult.data) setEvents(eventsResult.data as OrderEvent[]);
        setDeliveryLocation((locationResult.data as DeliveryLocation | null) ?? null);
        if (latestOrder?.order_status === "out_for_delivery") {
          const { data: code, error: codeError } = await supabase.rpc("quickkart_customer_delivery_code", { p_order_id: initialOrder.id });
          if (codeError) throw codeError;
          if (active) setDeliveryCode(typeof code === "string" ? code : null);
        } else {
          setDeliveryCode(null);
        }
        if (assignmentResult.data?.delivery_user_id) {
          const { data, error } = await supabase.from("profiles").select("id,full_name,phone,role").eq("id", assignmentResult.data.delivery_user_id).maybeSingle();
          if (error) throw error;
          if (active) setDeliveryPerson((data as Profile | null) ?? null);
        }
      } catch (error) {
        if (active) { setNotice(errorMessage(error, "Live order updates are temporarily unavailable.")); setNoticeTone("error"); }
      }
    };
    const channel = supabase.channel(`quickkart-order-${initialOrder.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `id=eq.${initialOrder.id}` }, () => { void refresh(); })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "order_status_events", filter: `order_id=eq.${initialOrder.id}` }, () => { void refresh(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "delivery_locations", filter: `order_id=eq.${initialOrder.id}` }, () => { void refresh(); })
      .subscribe();
    void refresh();
    return () => { active = false; void supabase.removeChannel(channel); };
  }, [initialOrder.id, router]);

  const cancel = async () => {
    setBusy(true); setNotice("");
    try {
      const response = await fetch(`/api/orders/${initialOrder.id}/cancel`, { method: "POST" });
      const data = await response.json() as { error?: string; refundStatus?: string | null; message?: string };
      if (!response.ok && response.status !== 202) throw new Error(data.error ?? "Couldn’t cancel this order.");
      setNotice(data.message ?? (data.refundStatus ? "Order cancelled. The payment refund is being processed." : "Order cancelled and the reserved stock is released."));
      setNoticeTone(response.status === 202 ? "info" : "success");
      const supabase = createClient();
      const { data: latest } = await supabase.from("orders").select("*").eq("id", initialOrder.id).maybeSingle();
      if (latest) setOrder(latest as Order);
      router.refresh();
    } catch (error) { setNotice(errorMessage(error)); setNoticeTone("error"); }
    finally { setBusy(false); }
  };

  const eta = new Date(order.estimated_delivery_at);
  const etaText = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" }).format(eta);
  return <div>
    {order.order_status !== "cancelled" && order.order_status === "confirmed" && <div className="confetti" aria-hidden="true">{Array.from({ length: 24 }, (_, index) => <i key={index} style={{ left: `${(index * 37) % 100}%`, animationDelay: `${(index % 8) * 90}ms`, background: ["#c8e867", "#f28a4a", "#4fa67d", "#ffce63"][index % 4] }} />)}</div>}
    <div className="page-shell" style={{ paddingTop: 27 }}><div className="page-title-row"><div><span className="eyebrow">ORDER DETAILS</span><h1>{order.order_number}</h1><p>Placed {dateTime(order.created_at)}</p></div><Link href="/orders" className="button button-outline">All orders</Link></div>
      {notice && <p className={`notice ${noticeTone}`} role="status">{notice}</p>}
      {order.order_status === "cancelled" ? <div className="order-hero" style={{ background: "#fff0ed" }}><span className="success-mark" style={{ background: "#c55a47" }}><Icon name="close" size={24} /></span><div><h2>Order cancelled</h2><p>{order.cancelled_reason ?? "This order has been cancelled."}{order.payment_status === "refund_pending" ? " Your payment refund is being reconciled." : ""}</p></div></div> : <div className="order-hero"><span className="success-mark"><Icon name="check" size={25} /></span><div><h2>{order.order_status === "delivered" ? "Delivered with care." : "Order placed successfully!"}</h2><p>{order.order_status === "delivered" ? "Hope it made your day a little easier." : "Your groceries are in good hands. We’ll keep this page up to date."}</p></div></div>}
      <div className="order-detail-grid"><div><section className="surface-card" style={{ marginBottom: 13 }}><h2 style={{ fontSize: 14, margin: "0 0 17px" }}>Your delivery</h2>{order.order_status !== "cancelled" && <div className="estimate-card"><small>{order.order_status === "delivered" ? "DELIVERY COMPLETE" : "ESTIMATED ARRIVAL"}</small><strong>{order.order_status === "delivered" ? "Delivered" : `${order.estimated_delivery_min}–${order.estimated_delivery_max} minutes`}</strong><span>{order.order_status === "delivered" ? "Thank you for shopping with QuickKart." : `${order.delivery_window_label ?? "Express delivery"} · expected around ${etaText}.`}</span></div>}
          {order.order_status === "cancelled" ? <div><strong style={{ fontSize: 11 }}>Order placed</strong><p className="legal-note">{dateTime(order.created_at)}</p><div className="status-badge cancelled">Cancelled</div></div> : <ol className="timeline">{stages.map((stage, index) => { const event = eventByStatus.get(stage.status); const isDone = index <= currentIndex; const isCurrent = index === currentIndex; const timestamp = event?.created_at ?? (index === 0 ? order.created_at : null); return <li key={stage.status} className={`${isDone ? "done" : ""} ${isCurrent ? "current" : ""}`}><span className="timeline-dot">{isDone ? "✓" : index + 1}</span><div className="timeline-copy"><strong>{stage.label}</strong><small>{timestamp ? dateTime(timestamp) : stage.detail}</small></div></li>; })}</ol>}
          {deliveryPerson && order.order_status === "out_for_delivery" && <div className="notice info" style={{ margin: "12px 0 0" }}>Delivery partner: <strong>{deliveryPerson.full_name}</strong>{deliveryPerson.phone ? ` · ${deliveryPerson.phone}` : ""}</div>}
          {order.order_status === "out_for_delivery" && <LiveDeliveryMap destination={{ latitude: order.latitude, longitude: order.longitude }} courier={deliveryLocation} updatedAt={deliveryLocation?.updated_at} />}
          {order.order_status === "out_for_delivery" && deliveryCode && <div className="handoff-card"><div><strong>Delivery verification code</strong><small>Share this code with your courier at the door to complete the handoff.</small></div><span className="handoff-code" aria-label={`Delivery code ${deliveryCode}`}>{deliveryCode}</span></div>}
          {canCancel && <button className="button button-outline" onClick={() => void cancel()} disabled={busy}>{busy ? "Updating order…" : "Cancel order"}</button>}
        </section>
          <section className="surface-card"><h2 style={{ fontSize: 14, margin: "0 0 16px" }}>In your basket</h2><div className="order-item-list">{initialItems.map((item) => <div className="order-detail-item" key={item.id}><span>{item.quantity} × {item.product_name} <small>({item.unit})</small></span><strong>{inr(item.line_total)}</strong></div>)}</div><div className="summary-row" style={{ borderTop: "1px solid var(--line)", paddingTop: 12, marginTop: 14 }}><span>Items subtotal</span><strong>{inr(order.subtotal)}</strong></div><div className="summary-row"><span>Delivery fee</span><strong>{order.delivery_fee ? inr(order.delivery_fee) : "FREE"}</strong></div><div className="summary-row summary-total"><span>Total paid / due</span><strong>{inr(order.total_amount)}</strong></div></section>
        </div><aside className="cart-aside"><section className="surface-card"><h2 style={{ fontSize: 14, margin: "0 0 13px" }}>Delivery address</h2><div style={{ fontSize: 11, lineHeight: 1.7 }}><strong>{order.address_label} · {order.delivery_name}</strong><br /><span style={{ color: "var(--muted)" }}>{order.address_line}{order.landmark ? `, ${order.landmark}` : ""}<br />{order.city}, {order.state} {order.pincode}</span>{order.delivery_phone && <div style={{ marginTop: 7, color: "var(--muted)" }}>{order.delivery_phone}</div>}</div><a className="inline-link" href={googleMapsSearchUrl(order)} target="_blank" rel="noreferrer" style={{ display: "inline-block", marginTop: 8 }}>Review delivery location in Google Maps ↗</a></section><section className="surface-card" style={{ marginTop: 12 }}><h2 style={{ fontSize: 14, margin: "0 0 13px" }}>Payment</h2><div className="summary-row"><span>Method</span><strong>{order.payment_method === "UPI" ? "UPI / Razorpay" : "Cash on delivery"}</strong></div><div className="summary-row"><span>Status</span><span className={`status-badge ${order.payment_status}`} style={{ margin: 0 }}>{order.payment_status.replaceAll("_", " ")}</span></div><div className="summary-row"><span>Order date</span><strong>{dateTime(order.created_at)}</strong></div></section><Link href="/" className="button button-soft" style={{ width: "100%", marginTop: 12 }}>Continue shopping →</Link></aside></div>
    </div></div>;
}
