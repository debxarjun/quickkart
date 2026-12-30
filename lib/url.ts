export function safeInternalPath(value: string | null | undefined, fallback = "/") {
  if (!value?.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  const pathname = value.split(/[?#]/, 1)[0];
  if (
    pathname === "/login" || pathname.startsWith("/login/") ||
    pathname === "/auth/callback" || pathname.startsWith("/auth/callback/")
  ) return fallback;
  return value;
}

type MappableAddress = {
  address_line: string;
  landmark?: string | null;
  city: string;
  state: string;
  pincode: string;
  latitude?: number | null;
  longitude?: number | null;
};

export function googleMapsSearchUrl(address: MappableAddress) {
  const hasCoordinates = Number.isFinite(address.latitude) && Number.isFinite(address.longitude);
  const query = hasCoordinates
    ? `${address.latitude},${address.longitude}`
    : [address.address_line, address.landmark, address.city, address.state, address.pincode].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
