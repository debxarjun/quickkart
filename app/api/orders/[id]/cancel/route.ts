import { NextResponse } from "next/server";
import { createRazorpayRefund } from "@/lib/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError) return NextResponse.json({ error: "Sign-in could not be verified. Please try again." }, { status: 503 });
    if (!user) return NextResponse.json({ error: "Please sign in to cancel this order." }, { status: 401 });
    const { data: existing, error: orderError } = await supabase.from("orders").select("id,payment_status,payment_id,total_amount").eq("id", id).eq("user_id", user.id).maybeSingle();
    if (orderError) return NextResponse.json({ error: "We couldn’t load this order. Please try again." }, { status: 503 });
    if (!existing) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    if (existing.payment_status === "paid" && (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET || !process.env.SUPABASE_SERVICE_ROLE_KEY)) return NextResponse.json({ error: "A secure refund service is not configured. Please contact the store before cancelling this paid order." }, { status: 503 });

    const { data, error } = await supabase.rpc("quickkart_cancel_order", { p_order_id: id, p_reason: "Cancelled by customer" }).single();
    if (error || !data) return NextResponse.json({ error: error?.message ?? "This order can no longer be cancelled." }, { status: 400 });
    const cancelled = data as { id: string; order_number: string; was_paid: boolean; payment_id: string | null; total_amount: number | string };
    if (cancelled.was_paid && cancelled.payment_id) {
      try {
        const refund = await createRazorpayRefund(cancelled.payment_id, Math.round(Number(cancelled.total_amount) * 100));
        const admin = createAdminClient();
        await admin.rpc("quickkart_finalize_refund", { p_order_id: cancelled.id, p_provider_refund_id: refund.id, p_refund_status: refund.status === "processed" ? "processed" : "pending" });
        return NextResponse.json({ orderId: cancelled.id, orderNumber: cancelled.order_number, refundStatus: refund.status });
      } catch {
        return NextResponse.json({ orderId: cancelled.id, orderNumber: cancelled.order_number, refundStatus: "pending", message: "The order is cancelled. The refund is pending store reconciliation." }, { status: 202 });
      }
    }
    return NextResponse.json({ orderId: cancelled.id, orderNumber: cancelled.order_number, refundStatus: null });
  } catch {
    return NextResponse.json({ error: "We couldn’t cancel this order. Please refresh and try again." }, { status: 500 });
  }
}
