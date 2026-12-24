export function inr(value: number | string | null | undefined) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(value ?? 0));
}

export function dateTime(value: string | Date) {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function shortDate(value: string | Date) {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(value));
}

export function errorMessage(value: unknown, fallback = "Something went wrong. Please try again.") {
  if (value instanceof Error && value.message) return value.message;
  if (typeof value === "string" && value) return value;
  if (value && typeof value === "object" && "message" in value && typeof value.message === "string") return value.message;
  return fallback;
}

export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}
