"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useCart } from "@/components/cart-provider";
import { Icon } from "@/components/icon";
import { createClient } from "@/lib/supabase/browser";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { errorMessage, inr } from "@/lib/format";
import type { Address, DeliveryWindow, Product } from "@/lib/types";

type RazorpayResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type CheckoutResponse = { orderId: string; orderNumber: string; total: number; razorpay?: { keyId: string; orderId: string; amount: number; currency: string } };

async function ensureRazorpay() {
  if (window.Razorpay) return true;
  const existing = document.querySelector<HTMLScriptElement>('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
  const script = existing ?? document.createElement("script");
  if (!existing) {
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.dataset.quickkartState = "loading";
    document.body.appendChild(script);
  }
  if (script.dataset.quickkartState === "loaded") return Boolean(window.Razorpay);
  if (script.dataset.quickkartState === "failed") return false;
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (loaded: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      script.dataset.quickkartState = loaded ? "loaded" : "failed";
      resolve(loaded && Boolean(window.Razorpay));
    };
    const timeout = window.setTimeout(() => finish(false), 12000);
    script.addEventListener("load", () => finish(true), { once: true });
    script.addEventListener("error", () => finish(false), { once: true });
    if (window.Razorpay) finish(true);
  });
}

export function CartView({ products, onlinePaymentsEnabled, initialNotice = "" }: { products: Product[]; onlinePaymentsEnabled: boolean; initialNotice?: string }) {
  const router = useRouter();
  const { cart, loaded, add, decrement, remove, clear } = useCart();
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [windows, setWindows] = useState<DeliveryWindow[]>([]);
  const [deliveryWindowId, setDeliveryWindowId] = useState("");
  const [addressId, setAddressId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"COD" | "UPI">("COD");
  const [deliveryFee, setDeliveryFee] = useState(25);
  const [freeThreshold, setFreeThreshold] = useState(499);
  const [busy, setBusy] = useState(false);
  const [backendLoaded, setBackendLoaded] = useState(() => !isSupabaseConfigured());
  const [backendError, setBackendError] = useState("");
  const [message, setMessage] = useState(initialNotice);
  const [messageTone, setMessageTone] = useState<"error" | "info">(initialNotice ? "info" : "error");

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    const load = async () => {
      try {
        const supabase = createClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) throw new Error("Please sign in again to load checkout details.");
        const { data, error: addressesError } = await supabase.from("addresses").select("*").eq("user_id", user.id).order("is_default", { ascending: false }).order("created_at", { ascending: false });
        if (addressesError) throw addressesError;
        const saved = (data as Address[] | null) ?? [];
        if (active) {
          setAddresses(saved);
          setAddressId(saved.find((item) => item.is_default)?.id ?? saved[0]?.id ?? "");
        }
        const { data: settings, error: settingsError } = await supabase.from("store_settings").select("delivery_fee,free_delivery_threshold").eq("singleton", true).maybeSingle();
        if (settingsError) throw settingsError;
        if (!settings) throw new Error("Delivery settings are not available yet.");
        if (active) {
          setDeliveryFee(Math.max(0, Number(settings.delivery_fee)));
          setFreeThreshold(Math.max(0, Number(settings.free_delivery_threshold)));
        }
        const { data: availableWindows, error: windowsError } = await supabase.rpc("quickkart_available_delivery_windows");
        if (windowsError) throw windowsError;
        if (active) setWindows((availableWindows as DeliveryWindow[] | null) ?? []);
      } catch (error) {
        if (active) setBackendError(errorMessage(error, "We couldn’t load your address and delivery settings. Refresh the page and try again."));
      } finally {
        if (active) setBackendLoaded(true);
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  const items = useMemo(() => Object.entries(cart).map(([id, quantity]) => ({ product: products.find((product) => product.id === id), quantity })).filter((item): item is { product: Product; quantity: number } => Boolean(item.product)), [cart, products]);
  const activeProductIds = useMemo(() => new Set(products.map((product) => product.id)), [products]);
  const staleIds = Object.keys(cart).filter((id) => !activeProductIds.has(id));
  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const stockIssues = items.filter(({ product, quantity }) => quantity > product.stock_quantity);
  const finalDeliveryFee = subtotal >= freeThreshold ? 0 : deliveryFee;
  const total = subtotal + finalDeliveryFee;
  const remaining = Math.max(0, freeThreshold - subtotal);
  const progress = freeThreshold > 0 ? Math.min(100, (subtotal / freeThreshold) * 100) : 100;

  const verifyPayment = useCallback(async (checkout: CheckoutResponse, response: RazorpayResponse) => {
    const result = await fetch("/api/checkout/verify-payment", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId: checkout.orderId, ...response }) });
    const data = await result.json() as { error?: string; orderId?: string };
    if (!result.ok || !data.orderId) throw new Error(data.error ?? "Payment verification failed. Your order has not been confirmed.");
    clear();
    router.push(`/orders/${data.orderId}`);
  }, [clear, router]);

  const checkout = async () => {
    setMessage("");
    if (!items.length || backendError || stockIssues.length || staleIds.length) return;
    if (!isSupabaseConfigured()) {
      setMessage("Connect Supabase and run the QuickKart migration to enable checkout.");
      setMessageTone("info");
      return;
    }
    if (!addressId) {
      setMessage("Add a delivery address before placing your order.");
      setMessageTone("error");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/checkout/create-order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ addressId, paymentMethod, cart, deliveryWindowId: deliveryWindowId || null }) });
      const data = await response.json() as CheckoutResponse & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "We couldn’t start checkout.");
      if (paymentMethod === "COD") {
        if (!data.orderId) throw new Error("The store did not return the saved order. Your cart is still here; please retry.");
        clear();
        router.push(`/orders/${data.orderId}`);
        return;
      }
      if (!data.razorpay || !data.orderId) throw new Error("The payment order was not returned. Your cart is still here; please retry.");
      const loadedScript = await ensureRazorpay();
      if (!loadedScript || !window.Razorpay) throw new Error("Razorpay Checkout could not load. Check your connection and try again.");
      const razorpay = new window.Razorpay({
        key: data.razorpay.keyId,
        amount: data.razorpay.amount,
        currency: data.razorpay.currency,
        name: "QuickKart",
        description: `Grocery order ${data.orderNumber}`,
        order_id: data.razorpay.orderId,
        theme: { color: "#125c43" },
        handler: (result) => { void verifyPayment(data, result).catch((error: unknown) => { setMessage(errorMessage(error)); setMessageTone("error"); setBusy(false); }); },
        modal: { ondismiss: () => setBusy(false) },
      });
      razorpay.on("payment.failed", (failure) => { setMessage(failure.error.description || "Payment did not complete. Your cart is still saved."); setMessageTone("error"); setBusy(false); });
      razorpay.open();
    } catch (error) {
      setMessage(errorMessage(error));
      setMessageTone("error");
      setBusy(false);
    }
  };

  if (!loaded || (isSupabaseConfigured() && !backendLoaded)) return <div className="page-shell"><div className="loading-skeleton" style={{ height: 280 }} /></div>;
  if (!items.length && !staleIds.length) return <div className="page-shell"><div className="page-title-row"><div><span className="eyebrow">YOUR BASKET</span><h1>Room for something good?</h1></div></div><div className="cart-empty"><span aria-hidden="true">🧺</span><h2>Your basket is taking a breather</h2><p>Let’s find a few lovely things to bring home.</p><Link className="button button-primary" href="/">Browse groceries <Icon name="arrow" size={16} /></Link></div></div>;

  return <div className="page-shell">
    <div className="page-title-row"><div><span className="eyebrow">YOUR BASKET · {items.reduce((sum, item) => sum + item.quantity, 0)} ITEMS</span><h1>A few good things.</h1><p>Give it a quick look before we bring it to you.</p></div><Link href="/" className="button button-soft">Keep browsing <Icon name="arrow" size={15} /></Link></div>
    <div className="cart-layout"><section className="cart-list" aria-label="Cart items">{items.map(({ product, quantity }) => <article className="cart-item" key={product.id}><div className="cart-thumb" aria-hidden="true">{product.emoji}</div><div><h3>{product.name}</h3><small>{product.unit}</small>{quantity > product.stock_quantity && <small className="stock-low">{product.stock_quantity > 0 ? `Only ${product.stock_quantity} in stock. Reduce the quantity.` : "Currently sold out. Remove this item or wait for restock."}</small>}<div className="line-price">{inr(product.price * quantity)}</div></div><div className="cart-item-side"><div className="cart-quantity"><button aria-label={`Remove one ${product.name}`} onClick={() => decrement(product.id)}><Icon name="minus" size={13} /></button><b>{quantity}</b><button aria-label={`Add one ${product.name}`} onClick={() => add(product.id)} disabled={quantity >= product.stock_quantity}><Icon name="plus" size={13} /></button></div><button className="remove-button" aria-label={`Remove ${product.name} from basket`} onClick={() => remove(product.id)}><Icon name="close" size={15} /></button></div></article>)}</section>
      <aside className="cart-aside"><div className="summary-card"><h2>Delivery & payment</h2><div className="delivery-progress">{remaining ? <>You’re {inr(remaining)} away from free delivery.<div className="progress-track"><span style={{ width: `${progress}%` }} /></div></> : <>Lovely! Your delivery fee is on us.<div className="progress-track"><span style={{ width: "100%" }} /></div></>}</div>
          <div className="checkout-section"><h3>Deliver to</h3>{addresses.length ? <div className="address-select">{addresses.map((address) => <label className="address-option" key={address.id}><input type="radio" name="address" checked={addressId === address.id} onChange={() => setAddressId(address.id)} /><span><strong>{address.label}{address.is_default ? " · Default" : ""}</strong><small>{address.address_line}, {address.city} {address.pincode}</small></span></label>)}<Link href="/addresses" className="text-button">Manage addresses →</Link></div> : <><p className="legal-note">Choose where we should bring your groceries.</p><Link href="/addresses" className="button button-outline" style={{ width: "100%", marginTop: 7 }}>{isSupabaseConfigured() ? "Add a delivery address" : "Set up your address"}</Link></>}</div>
          <div className="checkout-section"><h3>Delivery time</h3><label className="delivery-window-select"><span className="delivery-window-icon">↗</span><select value={deliveryWindowId} onChange={(event) => setDeliveryWindowId(event.target.value)} aria-label="Choose delivery time"><option value="">Express · 30–45 minutes</option>{windows.map((window) => <option key={window.id} value={window.id}>{window.label} · {window.spots_remaining ?? window.capacity} spots</option>)}</select></label><p className="legal-note" style={{ marginTop: 6 }}>{deliveryWindowId ? "Your chosen time is reserved when the order is placed." : windows.length ? "Pick a later window or get the basket as soon as possible." : "Express delivery is available. The store has no future slots open right now."}</p></div>
          <div className="checkout-section"><h3>How would you like to pay?</h3><div className="payment-row"><label className="payment-option"><input type="radio" name="payment" checked={paymentMethod === "COD"} onChange={() => setPaymentMethod("COD")} /><span><strong>Cash on delivery</strong><small>Pay when it arrives</small></span></label>{onlinePaymentsEnabled && <label className="payment-option"><input type="radio" name="payment" checked={paymentMethod === "UPI"} onChange={() => setPaymentMethod("UPI")} /><span><strong>UPI / card</strong><small>Secure Razorpay checkout</small></span></label>}</div>{!onlinePaymentsEnabled && <p className="legal-note" style={{ margin: "9px 0 0" }}>Online payments will appear here when the store enables them. Cash on delivery is available.</p>}</div>
          <div className="checkout-section"><h3>Bill details</h3><div className="summary-row"><span>Items subtotal</span><strong>{inr(subtotal)}</strong></div><div className="summary-row"><span>Delivery</span><strong>{finalDeliveryFee ? inr(finalDeliveryFee) : <span style={{ color: "#368358" }}>FREE</span>}</strong></div><div className="summary-row summary-total"><span>Total</span><strong>{inr(total)}</strong></div></div>
          {staleIds.length > 0 && <p className="notice info" role="status" style={{ marginTop: 14 }}>{staleIds.length} saved {staleIds.length === 1 ? "item is" : "items are"} no longer available. <button type="button" className="text-button" onClick={() => staleIds.forEach(remove)}>Remove unavailable items</button></p>}
          {backendError && <p className="notice error" role="alert" style={{ marginTop: 14 }}>{backendError}</p>}
          {stockIssues.length > 0 && <p className="notice error" role="alert" style={{ marginTop: 14 }}>Live stock changed for {stockIssues.map(({ product }) => product.name).join(", ")}. Reduce the quantity before placing your order.</p>}
          {message && <p className={`notice ${messageTone}`} role="alert" style={{ marginTop: 14 }}>{message}</p>}
          <button className="button button-primary checkout-button" onClick={() => void checkout()} disabled={busy || !items.length || Boolean(backendError) || stockIssues.length > 0 || staleIds.length > 0}>{busy ? "Preparing your order…" : <>Place order <span>·</span> {inr(total)}</>}</button>
          {!isSupabaseConfigured() && <div className="checkout-setup">The storefront is running in preview mode. Configure Supabase in <code>.env.local</code> for real orders.</div>}
          <p className="checkout-note"><Icon name="shield" size={13} /> {paymentMethod === "UPI" ? "Payment is securely processed by Razorpay." : "Your order is checked against live stock before it’s confirmed."}</p>
        </div></aside></div>
  </div>;
}
