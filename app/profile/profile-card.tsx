"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { errorMessage } from "@/lib/format";
import type { Profile } from "@/lib/types";

export function ProfileCard({ profile, email }: { profile: Profile; email: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [name, setName] = useState(profile.full_name);
  const [phone, setPhone] = useState(profile.phone ?? "");
  const signOut = async () => {
    setBusy(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      router.push("/"); router.refresh();
    } catch { setMessage("Couldn’t sign out. Please try again."); }
    finally { setBusy(false); }
  };
  const saveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const supabase = createClient();
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error("Please sign in again to update your profile.");
      const { error } = await supabase.from("profiles").update({ full_name: name.trim(), phone: phone.trim() || null }).eq("id", user.id);
      if (error) throw error;
      setMessage("Your details are saved."); router.refresh();
    } catch (error) { setMessage(errorMessage(error, "We couldn’t save your details.")); }
    finally { setBusy(false); }
  };
  return <div className="page-shell"><div className="page-title-row"><div><span className="eyebrow">YOUR QUICKKART</span><h1>A good place to be.</h1><p>Your details, addresses and grocery orders in one place.</p></div><button className="button button-outline" onClick={() => void signOut()} disabled={busy}>{busy ? "One moment…" : "Sign out"}</button></div>
    {message && <p className="notice error">{message}</p>}
    <div className="profile-grid"><section className="profile-hero"><span className="profile-avatar">{(profile.full_name.trim()[0] ?? email[0] ?? "Q").toUpperCase()}</span><h2>{profile.full_name || "QuickKart customer"}</h2><p>{email}</p><p style={{ marginTop: 10, textTransform: "capitalize" }}>{profile.role} account</p></section><section className="surface-card"><h2 style={{ fontSize: 15, margin: "0 0 13px" }}>Your details</h2><form className="auth-form" onSubmit={(event) => void saveProfile(event)}><div className="field"><label htmlFor="profile-name">Full name</label><input id="profile-name" autoComplete="name" minLength={2} required value={name} onChange={(event) => setName(event.target.value)} /></div><div className="field"><label htmlFor="profile-email">Email address</label><input id="profile-email" value={email} disabled /></div><div className="field"><label htmlFor="profile-phone">Phone (optional)</label><input id="profile-phone" autoComplete="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></div><button className="button button-primary" disabled={busy}>Save details</button></form><div className="profile-links" aria-label="Account links" style={{ marginTop: 15 }}><Link className="profile-link" href="/orders"><span><span className="link-icon">▤</span>My orders</span><span>→</span></Link><Link className="profile-link" href="/addresses"><span><span className="link-icon">⌖</span>Delivery addresses</span><span>→</span></Link>{profile.role === "admin" && <Link className="profile-link" href="/admin"><span><span className="link-icon">✳</span>Store dashboard</span><span>→</span></Link>}{profile.role === "delivery" && <Link className="profile-link" href="/delivery"><span><span className="link-icon">↗</span>Delivery queue</span><span>→</span></Link>}</div></section></div>
  </div>;
}
