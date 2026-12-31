import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError) return NextResponse.json({ error: "Sign-in could not be verified. Please try again." }, { status: 503 });
    if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
    const { data: profile, error: profileError } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (profileError) return NextResponse.json({ error: "Could not verify delivery access." }, { status: 503 });
    if (profile?.role !== "delivery") return NextResponse.json({ error: "Active delivery account required." }, { status: 403 });
    const body = await request.json() as { status?: unknown; deliveryCode?: unknown };
    if (body.status !== "delivered") return NextResponse.json({ error: "Only delivery completion can be updated here." }, { status: 400 });
    if (typeof body.deliveryCode !== "string" || !/^\d{6}$/.test(body.deliveryCode)) {
      return NextResponse.json({ error: "Enter the 6-digit code from the customer." }, { status: 400 });
    }
    const { data, error } = await supabase.rpc("quickkart_delivery_set_order_status", {
      p_order_id: id,
      p_status: body.status,
      p_delivery_code: body.deliveryCode,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    if (!data) return NextResponse.json({ error: "That delivery code is incorrect or has reached its attempt limit." }, { status: 400 });
    return NextResponse.json({ order: data });
  } catch { return NextResponse.json({ error: "Couldn’t update this delivery." }, { status: 500 }); }
}
