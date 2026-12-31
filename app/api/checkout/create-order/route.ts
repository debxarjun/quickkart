import { NextResponse } from "next/server";
import { createRazorpayOrder, razorpayKeyId } from "@/lib/razorpay";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

function safeMessage(message: string) {
  if (/not enough stock|no longer available|select a saved delivery address|quantity is invalid|cart contains|cart item count|delivery slot|slot just filled/i.test(message)) return message;
  if (/authentication required/i.test(message)) return "Please sign in to place your order.";
  return "We couldn’t place this order. Your basket is still saved; please check your details and try again.";
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Please sign in to place your order." }, { status: 401 });

    const body = await request.json() as { addressId?: unknown; paymentMethod?: unknown; cart?: unknown; deliveryWindowId?: unknown };
    if (typeof body.addressId !== "string" || !/^[\da-f]{8}-[\da-f-]{27}$/i.test(body.addressId)) return NextResponse.json({ error: "Choose a valid saved delivery address." }, { status: 400 });
    if (body.paymentMethod !== "COD" && body.paymentMethod !== "UPI") return NextResponse.json({ error: "Choose Cash on Delivery or UPI." }, { status: 400 });
    if (body.deliveryWindowId !== undefined && body.deliveryWindowId !== null && (typeof body.deliveryWindowId !== "string" || !/^[\da-f]{8}-[\da-f-]{27}$/i.test(body.deliveryWindowId))) return NextResponse.json({ error: "Choose an available delivery time." }, { status: 400 });
    if (!body.cart || typeof body.cart !== "object" || Array.isArray(body.cart)) return NextResponse.json({ error: "Your basket is empty or invalid." }, { status: 400 });
    const entries = Object.entries(body.cart as Record<string, unknown>);
    if (!entries.length || entries.length > 80) return NextResponse.json({ error: "Your basket must contain between 1 and 80 products." }, { status: 400 });
    const items = entries.map(([productId, rawQuantity]) => ({ product_id: productId, quantity: Number(rawQuantity) }));
    if (items.some((item) => !/^[1-9]\d{0,18}$/.test(item.product_id) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 50)) return NextResponse.json({ error: "Your basket contains an invalid product quantity. Please refresh and try again." }, { status: 400 });
    if (body.paymentMethod === "UPI" && (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET)) return NextResponse.json({ error: "Online payments are not configured yet. You can choose Cash on Delivery." }, { status: 503 });

    const { data, error } = await supabase.rpc("quickkart_create_order", {
      p_address_id: body.addressId,
      p_items: items,
      p_payment_method: body.paymentMethod,
    }).single();
    if (error || !data) return NextResponse.json({ error: safeMessage(error?.message ?? "Order was not saved") }, { status: 400 });
    const saved = data as { id: string; order_number: string; total_amount: number | string; payment_method: string };

    if (typeof body.deliveryWindowId === "string") {
      const { error: windowError } = await supabase.rpc("quickkart_set_order_delivery_window", { p_order_id: saved.id, p_window_id: body.deliveryWindowId });
      if (windowError) {
        await supabase.rpc("quickkart_cancel_order", { p_order_id: saved.id, p_reason: "Selected delivery window was unavailable" });
        return NextResponse.json({ error: safeMessage(windowError.message) }, { status: 409 });
      }
    }

    if (body.paymentMethod === "COD") {
      return NextResponse.json({ orderId: saved.id, orderNumber: saved.order_number, total: Number(saved.total_amount) }, { status: 201 });
    }

    try {
      const razorpayOrder = await createRazorpayOrder({ amount: Math.round(Number(saved.total_amount) * 100), receipt: saved.order_number, quickkartOrderId: saved.id });
      const { data: attached, error: attachError } = await supabase.rpc("quickkart_attach_razorpay_order", { p_order_id: saved.id, p_provider_order_id: razorpayOrder.id }).single();
      if (attachError || !attached) throw new Error("Could not attach the secure payment order.");
      return NextResponse.json({
        orderId: saved.id,
        orderNumber: saved.order_number,
        total: Number(saved.total_amount),
        razorpay: { keyId: razorpayKeyId(), orderId: razorpayOrder.id, amount: razorpayOrder.amount, currency: razorpayOrder.currency },
      }, { status: 201 });
    } catch {
      await supabase.rpc("quickkart_cancel_order", { p_order_id: saved.id, p_reason: "Payment setup did not complete" });
      return NextResponse.json({ error: "Secure payment setup didn’t finish. Your basket is still here; please try again or choose Cash on Delivery." }, { status: 502 });
    }
  } catch {
    return NextResponse.json({ error: "We couldn’t start checkout. Please refresh and try again." }, { status: 500 });
  }
}
