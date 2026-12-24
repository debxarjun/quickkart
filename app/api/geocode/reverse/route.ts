import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to look up a delivery area." }, { status: 401 });
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lon = Number(url.searchParams.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return NextResponse.json({ error: "Map coordinates are invalid." }, { status: 400 });
  const contact = process.env.GEOCODING_CONTACT;
  if (!contact) return NextResponse.json({ error: "Reverse geocoding needs a contact email in GEOCODING_CONTACT. You can still enter the address manually." }, { status: 503 });
  try {
    const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&zoom=18&addressdetails=1`, {
      headers: { "User-Agent": `QuickKart/1.0 (${contact})`, "Accept-Language": "en" }, cache: "no-store", signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("Map provider unavailable.");
    const result = await response.json() as { address?: Record<string, string | undefined> };
    const address = result.address ?? {};
    const street = [address.road, address.neighbourhood ?? address.suburb].filter(Boolean).join(", ");
    return NextResponse.json({ address: {
      address_line: street,
      city: address.city ?? address.town ?? address.village ?? address.municipality ?? "",
      state: address.state ?? "",
      pincode: address.postcode?.replace(/\D/g, "").slice(0, 6) ?? "",
    } });
  } catch {
    return NextResponse.json({ error: "Nearby map details are unavailable right now. Please enter your address manually." }, { status: 502 });
  }
}
