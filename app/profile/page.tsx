import type { Metadata } from "next";
import { ProfileCard } from "@/app/profile/profile-card";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Your account" };
export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const { user, profile } = await requireUser();
  const fallback = { id: user.id, full_name: user.user_metadata.full_name ?? "", phone: null, role: "customer" as const };
  return <ProfileCard profile={profile ?? fallback} email={user.email ?? ""} />;
}
