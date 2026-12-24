export function safeInternalPath(value: string | null | undefined, fallback = "/") {
  if (!value?.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  const pathname = value.split(/[?#]/, 1)[0];
  if (
    pathname === "/login" || pathname.startsWith("/login/") ||
    pathname === "/auth/callback" || pathname.startsWith("/auth/callback/")
  ) return fallback;
  return value;
}
