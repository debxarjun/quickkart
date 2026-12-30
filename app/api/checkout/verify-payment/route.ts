import { NextResponse } from "next/server";
import { getRazorpayPayment, verifyCheckoutSignature } from "@/lib/razorpay";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError) return NextResponse.json({ error: "Sign-in could not be verified. Please try again." }, { status: 503 });
    if (!user) return NextResponse.json({ error: "Please sign in again to verify this payment." }, { status: 401 });
    const body = await request.json() as { orderId?: unknown; razorpay_order_id?: unknown; razorpay_payment_id?: unknown; razorpay_signature?: unknown };
    if (typeof body.orderId !== "string" || typeof body.razorpay_order_id !== "string" || typeof body.razorpay_payment_id !== "string" || typeof body.razorpay_signature !== "string") {
      return NextResponse.json({ error: "Payment details are incomplete." }, { status: 400 });
    }
    const { data: order, error } = await supabase.from("orders").select("id,order_number,total_amount,payment_method,payment_status,payment_provider_order_id,user_id").eq("id", body.orderId).eq("user_id", user.id).single();
    if (error) return NextResponse.json({ error: "We couldn’t load this order. Please refresh and try again." }, { status: 503 });
    if (!order) return NextResponse.json({ error: "We couldn’t find this order." }, { status: 404 });
    if (order.payment_status === "paid") return NextResponse.json({ orderId: order.id, orderNumber: order.order_number });
    if (order.payment_method !== "UPI" || order.payment_status !== "pending" || order.payment_provider_order_id !== body.razorpay_order_id) return NextResponse.json({ error: "This payment does not match the order." }, { status: 400 });
    if (!verifyCheckoutSignature(order.payment_provider_order_id, body.razorpay_payment_id, body.razorpay_signature)) return NextResponse.json({ error: "Payment signature could not be verified." }, { status: 400 });

    const payment = await getRazorpayPayment(body.razorpay_payment_id);
    if (payment.order_id !== order.payment_provider_order_id || payment.amount !== Math.round(Number(order.total_amount) * 100) || payment.currency !== "INR" || payment.status !== "captured" || !payment.captured) {
      return NextResponse.json({ error: "The payment amount or status does not match this order." }, { status: 400 });
    }
    const { error: updateError } = await supabase.rpc("quickkart_verify_payment", { p_order_id: order.id, p_payment_id: payment.id });
    if (updateError) return NextResponse.json({ error: "Payment was received, but order confirmation is still syncing. Refresh this page in a moment." }, { status: 503 });
    return NextResponse.json({ orderId: order.id, orderNumber: order.order_number });
  } catch {
    return NextResponse.json({ error: "We couldn’t verify the payment yet. Please refresh your orders before retrying." }, { status: 503 });
  }
}
