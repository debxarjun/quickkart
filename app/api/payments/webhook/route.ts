import { NextResponse } from "next/server";
import { createRazorpayRefund, getRazorpayRefunds, verifyWebhookSignature } from "@/lib/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

type RazorpayEvent = {
  payload?: {
    payment?: { entity?: { id?: string; order_id?: string; amount?: number } };
    refund?: { entity?: { id?: string; payment_id?: string; amount?: number } };
  };
};

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-razorpay-signature") ?? "";
    const eventId = request.headers.get("x-razorpay-event-id") ?? "";
    if (!signature || !eventId || !verifyWebhookSignature(rawBody, signature)) return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
    const eventType = request.headers.get("x-razorpay-event") ?? "";
    const body = JSON.parse(rawBody) as RazorpayEvent;
    const admin = createAdminClient();

    if (eventType === "payment.captured" || eventType === "payment.failed") {
      const entity = body.payload?.payment?.entity;
      if (!entity?.id || !entity.order_id) return NextResponse.json({ error: "Payment event is incomplete." }, { status: 400 });
      const { error } = await admin.rpc("quickkart_apply_webhook", {
        p_event_id: eventId,
        p_event_type: eventType,
        p_provider_order_id: entity.order_id,
        p_payment_id: entity.id,
        p_amount_paise: entity.amount ?? 0,
      });
      if (error) throw error;
      if (eventType === "payment.captured") {
        const { data: order } = await admin.from("orders").select("id,total_amount,payment_status,payment_id").eq("payment_provider_order_id", entity.order_id).maybeSingle();
        if (order?.payment_status === "refund_pending" && order.payment_id === entity.id) {
          const amount = Math.round(Number(order.total_amount) * 100);
          const { data: storedRefunds } = await admin.from("payment_refunds").select("provider_refund_id,status").eq("order_id", order.id).order("created_at", { ascending: false });
          const saved = storedRefunds?.find((refund) => refund.provider_refund_id && refund.status === "pending");
          let refundId = saved?.provider_refund_id ?? "";
          let refundStatus = saved?.status ?? "pending";
          if (!refundId) {
            const remote = await getRazorpayRefunds(entity.id);
            const existing = remote.items.find((refund) => refund.amount === amount && ["pending", "processed"].includes(refund.status));
            if (existing) { refundId = existing.id; refundStatus = existing.status; }
            else {
              const refund = await createRazorpayRefund(entity.id, amount);
              refundId = refund.id;
              refundStatus = refund.status;
            }
          }
          const { error: refundError } = await admin.rpc("quickkart_finalize_refund", {
            p_order_id: order.id,
            p_provider_refund_id: refundId,
            p_refund_status: refundStatus === "processed" ? "processed" : "pending",
          });
          if (refundError) throw refundError;
        }
      }
      return NextResponse.json({ received: true });
    }

    if (eventType === "refund.processed" || eventType === "refund.failed") {
      const refund = body.payload?.refund?.entity;
      if (!refund?.id || !refund.payment_id) return NextResponse.json({ error: "Refund event is incomplete." }, { status: 400 });
      const { data: order } = await admin.from("orders").select("payment_provider_order_id").eq("payment_id", refund.payment_id).maybeSingle();
      if (!order?.payment_provider_order_id) return NextResponse.json({ error: "Refund order not found." }, { status: 404 });
      const { error } = await admin.rpc("quickkart_apply_webhook", {
        p_event_id: eventId,
        p_event_type: eventType,
        p_provider_order_id: order.payment_provider_order_id,
        p_payment_id: refund.id,
        p_amount_paise: refund.amount ?? 0,
      });
      if (error) throw error;
      return NextResponse.json({ received: true });
    }

    // Store a recognized signed event only when it is handled. Unknown event names are safely acknowledged.
    return NextResponse.json({ received: true, ignored: true });
  } catch {
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
