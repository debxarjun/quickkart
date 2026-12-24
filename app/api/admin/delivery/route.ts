import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (profile?.role !== "admin") return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
    const body = await request.json() as { userId?: unknown; slot?: unknown };
    if (typeof body.userId !== "string" || !(body.slot === null || body.slot === 1 || body.slot === 2)) return NextResponse.json({ error: "Choose a user and delivery slot 1 or 2." }, { status: 400 });
    const { error } = await supabase.rpc("quickkart_assign_delivery", { p_user_id: body.userId, p_slot: body.slot });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch { return NextResponse.json({ error: "Delivery account assignment failed." }, { status: 500 }); }
}
