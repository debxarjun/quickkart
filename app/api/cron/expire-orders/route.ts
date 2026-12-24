import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    const { data, error } = await createAdminClient().rpc("quickkart_expire_unpaid_orders");
    if (error) throw error;
    return NextResponse.json({ expiredOrders: data ?? 0 });
  } catch {
    return NextResponse.json({ error: "Expired checkout cleanup failed." }, { status: 500 });
  }
}
