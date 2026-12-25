import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type GeocodedAddress = { address_line: string; city: string; state: string; pincode: string };
type GeocodePrecision = "premise" | "street" | "area";

type GoogleResult = {
  types?: string[];
  formatted_address?: string;
  geometry?: { location_type?: string };
  address_components?: Array<{ long_name: string; types: string[] }>;
};

function uniqueParts(parts: Array<string | undefined>) {
  return [...new Set(parts.map((part) => part?.trim()).filter((part): part is string => Boolean(part)))];
}

async function reverseGoogle(lat: number, lon: number, apiKey: string) {
  const params = new URLSearchParams({ latlng: `${lat},${lon}`, key: apiKey, language: "en", region: "in" });
  const response = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${params}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Google Maps is temporarily unavailable.");

  const payload = await response.json() as { status?: string; results?: GoogleResult[] };
  const results = payload.status === "OK" ? payload.results ?? [] : [];
  const result = results.find((item) => item.types?.some((type) => ["street_address", "premise", "subpremise"].includes(type))) ?? results[0];
  if (!result) return null;

  const component = (type: string) => result.address_components?.find((item) => item.types.includes(type))?.long_name;
  const houseNumber = component("street_number");
  const route = component("route");
  const premise = component("premise");
  const subpremise = component("subpremise");
  const neighbourhood = component("neighborhood") ?? component("sublocality_level_1") ?? component("sublocality");
  const addressLine = uniqueParts([
    houseNumber && route ? `${houseNumber}, ${route}` : houseNumber ?? route,
    premise,
    subpremise,
    neighbourhood,
  ]).join(", ");
  const hasPremise = Boolean(houseNumber || premise || subpremise);
  const precision: GeocodePrecision = hasPremise && result.geometry?.location_type === "ROOFTOP" ? "premise" : route ? "street" : "area";

  return {
    address: {
      address_line: addressLine,
      city: component("locality") ?? component("postal_town") ?? component("administrative_area_level_2") ?? "",
      state: component("administrative_area_level_1") ?? "",
      pincode: component("postal_code")?.replace(/\D/g, "").slice(0, 6) ?? "",
    } satisfies GeocodedAddress,
    precision,
    source: "Google Maps" as const,
    formatted_address: result.formatted_address ?? "",
  };
}

async function reverseOpenStreetMap(lat: number, lon: number) {
  const params = new URLSearchParams({ format: "jsonv2", lat: String(lat), lon: String(lon), zoom: "18", addressdetails: "1" });
  const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
    headers: { "User-Agent": "QuickKart/1.1 (+https://quickkart-pink.vercel.app)", "Accept-Language": "en" },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Nearby map details are unavailable.");

  const result = await response.json() as { name?: string; address?: Record<string, string | undefined> };
  const address = result.address ?? {};
  const houseNumber = address.house_number ?? address.house_name;
  const road = address.road ?? address.pedestrian ?? address.residential ?? address.footway ?? address.path;
  const premise = address.building ?? address.amenity ?? address.shop ?? result.name;
  const neighbourhood = address.neighbourhood ?? address.quarter ?? address.suburb ?? address.city_district;
  const addressLine = uniqueParts([
    houseNumber && road ? `${houseNumber}, ${road}` : houseNumber ?? road ?? premise,
    houseNumber && road ? premise : undefined,
    neighbourhood,
  ]).join(", ");
  const precision: GeocodePrecision = houseNumber || premise ? "premise" : road ? "street" : "area";

  return {
    address: {
      address_line: addressLine,
      city: address.city ?? address.town ?? address.village ?? address.municipality ?? address.borough ?? address.county ?? "",
      state: address.state ?? "",
      pincode: address.postcode?.replace(/\D/g, "").slice(0, 6) ?? "",
    } satisfies GeocodedAddress,
    precision,
    source: "OpenStreetMap" as const,
    formatted_address: "",
  };
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to look up a delivery area." }, { status: 401 });
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lon = Number(url.searchParams.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return NextResponse.json({ error: "Map coordinates are invalid." }, { status: 400 });
  try {
    const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
    let googleAddress: Awaited<ReturnType<typeof reverseGoogle>> = null;
    if (apiKey) {
      try {
        googleAddress = await reverseGoogle(lat, lon, apiKey);
      } catch {
        // Keep location entry usable if the Google key or quota is unavailable.
      }
    }
    const result = googleAddress ?? await reverseOpenStreetMap(lat, lon);
    return NextResponse.json({
      address: result.address,
      precision: result.precision,
      source: result.source,
      map_url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lon}`)}`,
      formatted_address: result.formatted_address,
    });
  } catch {
    return NextResponse.json({ error: "Nearby map details are unavailable right now. Please enter your address manually." }, { status: 502 });
  }
}
