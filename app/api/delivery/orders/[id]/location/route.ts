import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError) return NextResponse.json({ error: "Sign-in could not be verified. Please try again." }, { status: 503 });
    if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
    const { data: profile, error: profileError } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (profileError) return NextResponse.json({ error: "Could not verify delivery access." }, { status: 503 });
    if (profile?.role !== "delivery") return NextResponse.json({ error: "Active delivery account required." }, { status: 403 });

    const body = await request.json() as { latitude?: unknown; longitude?: unknown };
    if (typeof body.latitude !== "number" || typeof body.longitude !== "number"
      || !Number.isFinite(body.latitude) || !Number.isFinite(body.longitude)
      || body.latitude < -90 || body.latitude > 90 || body.longitude < -180 || body.longitude > 180) {
      return NextResponse.json({ error: "A valid GPS location is required." }, { status: 400 });
    }
    const { error } = await supabase.rpc("quickkart_update_delivery_location", {
      p_order_id: id,
      p_latitude: body.latitude,
      p_longitude: body.longitude,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Couldn’t share the delivery location." }, { status: 500 });
  }
}
