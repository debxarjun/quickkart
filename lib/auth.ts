import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { Profile } from "@/lib/types";

export async function getCurrentUserAndProfile() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { supabase, user: null, profile: null as Profile | null };
  const { data, error: profileError } = await supabase.from("profiles").select("id,full_name,phone,role").eq("id", user.id).maybeSingle();
  if (profileError) throw profileError;
  return { supabase, user, profile: (data as Profile | null) ?? null };
}

export async function requireUser() {
  if (!isSupabaseConfigured()) redirect("/login?setup=1");
  const result = await getCurrentUserAndProfile();
  if (!result.user) redirect("/login?next=/profile");
  return result as typeof result & { user: NonNullable<typeof result.user> };
}

export async function requireRole(role: "admin" | "delivery") {
  const result = await requireUser();
  if (result.profile?.role !== role) redirect("/profile?notice=restricted");
  return result;
}
