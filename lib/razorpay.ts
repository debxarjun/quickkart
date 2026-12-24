import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

function credentials() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) throw new Error("Razorpay is not configured on the server.");
  return { keyId, keySecret };
}

function basicAuth(keyId: string, keySecret: string) {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;
}

async function razorpayRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { keyId, keySecret } = credentials();
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    ...init,
    headers: { Authorization: basicAuth(keyId, keySecret), "Content-Type": "application/json", ...init.headers },
    cache: "no-store",
  });
  const body = await response.json() as { error?: { description?: string } } & T;
  if (!response.ok) throw new Error(body.error?.description ?? `Razorpay request failed (${response.status}).`);
  return body;
}

export function razorpayKeyId() {
  return credentials().keyId;
}

export async function createRazorpayOrder(input: { amount: number; receipt: string; quickkartOrderId: string }) {
  return razorpayRequest<{ id: string; amount: number; currency: string }>("/orders", {
    method: "POST",
    body: JSON.stringify({ amount: input.amount, currency: "INR", receipt: input.receipt.slice(0, 40), notes: { quickkart_order_id: input.quickkartOrderId } }),
  });
}

export async function getRazorpayPayment(paymentId: string) {
  return razorpayRequest<{ id: string; order_id: string; amount: number; currency: string; status: string; captured: boolean }>(`/payments/${encodeURIComponent(paymentId)}`);
}

export async function createRazorpayRefund(paymentId: string, amount: number) {
  return razorpayRequest<{ id: string; status: string }>(`/payments/${encodeURIComponent(paymentId)}/refund`, {
    method: "POST",
    body: JSON.stringify({ amount, speed: "normal", notes: { source: "quickkart-order-cancellation" } }),
  });
}

export async function getRazorpayRefunds(paymentId: string) {
  return razorpayRequest<{ items: { id: string; amount: number; status: string }[] }>(`/payments/${encodeURIComponent(paymentId)}/refunds?count=100`);
}

function constantTimeHexEquals(expected: string, received: string) {
  if (!/^[a-f\d]+$/i.test(received) || received.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(received, "hex"));
}

export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string) {
  const { keySecret } = credentials();
  const expected = createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");
  return constantTimeHexEquals(expected, signature);
}

export function verifyWebhookSignature(rawBody: string, signature: string) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) throw new Error("Razorpay webhook secret is not configured.");
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  return constantTimeHexEquals(expected, signature);
}
