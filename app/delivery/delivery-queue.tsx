"use client";

import { useEffect, useRef, useState } from "react";
import { errorMessage, inr, shortDate } from "@/lib/format";
import { googleMapsSearchUrl } from "@/lib/url";
import type { Order } from "@/lib/types";

export function DeliveryQueue({ initialOrders }: { initialOrders: Order[] }) {
  const [orders, setOrders] = useState(initialOrders);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState<"success" | "error">("success");
  const [deliveryCodes, setDeliveryCodes] = useState<Record<string, string>>({});
  const [sharingOrderId, setSharingOrderId] = useState<string | null>(null);
  const [locationNotice, setLocationNotice] = useState("");
  const [locationNoticeTone, setLocationNoticeTone] = useState<"info" | "error">("info");
  const watchId = useRef<number | null>(null);
  const heartbeatId = useRef<ReturnType<typeof setInterval> | null>(null);
  const latestPosition = useRef<{ latitude: number; longitude: number } | null>(null);
  const lastSentAt = useRef(0);

  const stopSharing = () => {
    if (watchId.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId.current);
    }
    watchId.current = null;
    if (heartbeatId.current !== null) clearInterval(heartbeatId.current);
    heartbeatId.current = null;
    latestPosition.current = null;
    setSharingOrderId(null);
  };

  useEffect(() => () => {
    if (watchId.current !== null && navigator.geolocation) navigator.geolocation.clearWatch(watchId.current);
    if (heartbeatId.current !== null) clearInterval(heartbeatId.current);
  }, []);

  const startSharing = (order: Order) => {
    if (!navigator.geolocation) {
      setLocationNotice("This browser does not support live location sharing.");
      setLocationNoticeTone("error");
      return;
    }
    const sharePosition = async (latitude: number, longitude: number) => {
      const now = Date.now();
      if (now - lastSentAt.current < 12000) return;
      lastSentAt.current = now;
      try {
        const response = await fetch(`/api/delivery/orders/${order.id}/location`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ latitude, longitude }),
        });
        const data = await response.json() as { error?: string };
        if (!response.ok) throw new Error(data.error ?? "Couldn’t share this location.");
        setLocationNotice("Live location is sharing. Keep this page open while you travel.");
        setLocationNoticeTone("info");
      } catch (error) {
        setLocationNotice(errorMessage(error, "Couldn’t share this location."));
        setLocationNoticeTone("error");
      }
    };
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    if (heartbeatId.current !== null) clearInterval(heartbeatId.current);
    setLocationNotice("Waiting for GPS permission and a location fix…");
    setLocationNoticeTone("info");
    lastSentAt.current = 0;
    latestPosition.current = null;
    const id = navigator.geolocation.watchPosition(async (position) => {
      latestPosition.current = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      void sharePosition(position.coords.latitude, position.coords.longitude);
    }, (error) => {
      if (watchId.current !== null && navigator.geolocation) navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
      if (heartbeatId.current !== null) clearInterval(heartbeatId.current);
      heartbeatId.current = null;
      latestPosition.current = null;
      setSharingOrderId(null);
      setLocationNotice(error.code === error.PERMISSION_DENIED
        ? "Location permission is blocked. Allow location for QuickKart in your browser, then try again."
        : "Couldn’t get a GPS fix. Check location services and try again.");
      setLocationNoticeTone("error");
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
    watchId.current = id;
    heartbeatId.current = setInterval(() => {
      const latest = latestPosition.current;
      if (latest) void sharePosition(latest.latitude, latest.longitude);
    }, 12000);
    setSharingOrderId(order.id);
  };

  const markDelivered = async (order: Order) => {
    setBusy(order.id); setNotice("");
    try {
      const response = await fetch(`/api/delivery/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "delivered", deliveryCode: deliveryCodes[order.id] ?? "" }),
      });
      const data = await response.json() as { error?: string; order?: Order };
      if (!response.ok) throw new Error(data.error ?? "Couldn’t complete the delivery.");
      setOrders((current) => current.map((item) => item.id === order.id ? { ...item, ...(data.order ?? {}), order_status: "delivered" } : item));
      setNotice(`${order.order_number} marked delivered after customer code verification.`); setNoticeTone("success");
      setDeliveryCodes((current) => ({ ...current, [order.id]: "" }));
      if (sharingOrderId === order.id) stopSharing();
    } catch (error) { setNotice(errorMessage(error)); setNoticeTone("error"); }
    finally { setBusy(null); }
  };

  const active = orders.filter((order) => order.order_status === "out_for_delivery");
  const complete = orders.filter((order) => order.order_status === "delivered");
  return <div>
    {notice && <p className={`notice ${noticeTone}`} role={noticeTone === "error" ? "alert" : "status"}>{notice}</p>}
    <div className="role-banner"><span className="role-icon">🚲</span><span><strong>Your assigned deliveries</strong><small>Only orders assigned to your QuickKart account appear here.</small></span></div>
    <h2 style={{ fontSize: 15 }}>On the way · {active.length}</h2>
    {locationNotice && <p className={`notice ${locationNoticeTone}`} role={locationNoticeTone === "error" ? "alert" : "status"}>{locationNotice}</p>}
    {active.length ? <div className="orders-list">{active.map((order) => <article className="surface-card" key={order.id}>
      <div className="page-title-row" style={{ alignItems: "center", marginBottom: 13 }}><div><span className="status-badge out_for_delivery" style={{ margin: "0 0 7px" }}>Out for delivery</span><h3 style={{ margin: 0, fontSize: 15 }}>{order.order_number}</h3><p>{order.delivery_name} · {order.delivery_phone ?? "No phone saved"}</p></div><strong>{inr(order.total_amount)}</strong></div>
      <div className="notice info" style={{ margin: "0 0 11px" }}><strong>{order.address_label}</strong><br />{order.address_line}{order.landmark ? ` · ${order.landmark}` : ""}<br />{order.city}, {order.state} {order.pincode}<br /><a className="inline-link" href={googleMapsSearchUrl(order)} target="_blank" rel="noreferrer">Open delivery location in Google Maps →</a></div>
      <div className="location-share-actions"><button className="button button-soft" type="button" onClick={() => sharingOrderId === order.id ? stopSharing() : startSharing(order)}>{sharingOrderId === order.id ? "Stop live sharing" : "Share live location"}</button><span className="delivery-status-line">{sharingOrderId === order.id ? "GPS sharing is on" : "Customer tracking updates when sharing is on"}</span></div>
      <p className="location-share-note">QuickKart shares your GPS with this order’s customer while you keep this page open. Location sharing stops when you stop it or complete the order.</p>
      <div className="otp-entry"><label>Customer’s 6-digit delivery code<input aria-label={`Customer delivery code for ${order.order_number}`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={deliveryCodes[order.id] ?? ""} onChange={(event) => setDeliveryCodes((current) => ({ ...current, [order.id]: event.target.value.replace(/\D/g, "").slice(0, 6) }))} placeholder="000000" /></label><button className="button button-primary" disabled={busy === order.id || (deliveryCodes[order.id] ?? "").length !== 6} onClick={() => void markDelivered(order)}>{busy === order.id ? "Verifying…" : "Verify & complete"}</button></div>
      <p className="legal-note" style={{ marginTop: 9 }}>Placed {shortDate(order.created_at)} · {order.payment_method} · {order.payment_status}</p>
    </article>)}</div> : <div className="empty-state"><span>✓</span><h3>No active deliveries</h3><p>New orders assigned to you will appear here.</p></div>}
    <h2 style={{ fontSize: 15, marginTop: 28 }}>Recently completed · {complete.length}</h2>
    {complete.length > 0 && <div className="orders-list">{complete.slice(0, 15).map((order) => <article className="order-row" key={order.id}><div><h3>{order.order_number}</h3><p>{order.delivery_name} · {order.city} · {shortDate(order.updated_at)}</p></div><span className="status-badge">Delivered</span></article>)}</div>}
  </div>;
}
