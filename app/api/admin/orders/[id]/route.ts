import { NextResponse } from "next/server";
import { createRazorpayRefund } from "@/lib/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError) return NextResponse.json({ error: "Sign-in could not be verified. Please try again." }, { status: 503 });
    if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
    const { data: profile, error: profileError } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (profileError) return NextResponse.json({ error: "Could not verify administrator access." }, { status: 503 });
    if (profile?.role !== "admin") return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
    const body = await request.json() as { status?: unknown; deliveryUserId?: unknown };
    if (typeof body.status !== "string") return NextResponse.json({ error: "Choose an order status." }, { status: 400 });
    if (body.status === "cancelled") {
      const { data: existing, error: orderError } = await supabase.from("orders").select("payment_status,payment_id").eq("id", id).maybeSingle();
      if (orderError) return NextResponse.json({ error: "We couldn’t load this order. Please try again." }, { status: 503 });
      if (!existing) return NextResponse.json({ error: "Order not found." }, { status: 404 });
      if (existing.payment_status === "paid" && (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET || !process.env.SUPABASE_SERVICE_ROLE_KEY)) return NextResponse.json({ error: "Refund credentials are missing. Configure Razorpay and the server-only Supabase key first." }, { status: 503 });
      const { data, error } = await supabase.rpc("quickkart_cancel_order", { p_order_id: id, p_reason: "Cancelled by store" }).single();
      if (error || !data) return NextResponse.json({ error: error?.message ?? "Order cancellation failed." }, { status: 400 });
      const cancelled = data as { id: string; order_number: string; was_paid: boolean; payment_id: string | null; total_amount: number | string };
      if (cancelled.was_paid && cancelled.payment_id) {
        try {
          const refund = await createRazorpayRefund(cancelled.payment_id, Math.round(Number(cancelled.total_amount) * 100));
          await createAdminClient().rpc("quickkart_finalize_refund", { p_order_id: id, p_provider_refund_id: refund.id, p_refund_status: refund.status === "processed" ? "processed" : "pending" });
          return NextResponse.json({ orderNumber: cancelled.order_number, refundStatus: refund.status });
        } catch { return NextResponse.json({ orderNumber: cancelled.order_number, refundStatus: "pending" }, { status: 202 }); }
      }
      return NextResponse.json({ orderNumber: cancelled.order_number });
    }
    const deliveryUserId = typeof body.deliveryUserId === "string" ? body.deliveryUserId : null;
    const { data, error } = await supabase.rpc("quickkart_admin_set_order_status", { p_order_id: id, p_status: body.status, p_delivery_user_id: deliveryUserId });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ order: data });
  } catch { return NextResponse.json({ error: "Couldn’t update this order." }, { status: 500 }); }
}
