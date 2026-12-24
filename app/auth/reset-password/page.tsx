"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { errorMessage } from "@/lib/format";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data } = await createClient().auth.getUser();
        if (!active) return;
        if (!data.user) router.replace("/login");
        setChecking(false);
      } catch {
        if (!active) return;
        setChecking(false);
        router.replace("/login");
      }
    })();
    return () => { active = false; };
  }, [router]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");
    if (password.length < 8) {
      setMessage("Use a password with at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setMessage("Those passwords don’t match yet.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await createClient().auth.updateUser({ password });
      if (error) throw error;
      setSuccess(true);
      setMessage("Your password has been updated. You can continue shopping now.");
      setTimeout(() => {
        router.replace("/");
        router.refresh();
      }, 900);
    } catch (error) {
      setMessage(errorMessage(error, "We couldn’t update your password. Request a fresh reset link and try again."));
    } finally {
      setBusy(false);
    }
  };

  return <div className="auth-shell"><section className="auth-card auth-reset-card">
    <Link href="/login" className="brand"><span className="brand-mark">q<span>.</span></span><span>quickkart</span></Link>
    <span className="eyebrow">ACCOUNT RECOVERY</span>
    <h2>Choose a new password.</h2>
    <p className="auth-intro">Make it at least 8 characters so your account stays protected.</p>
    {checking ? <div className="loading-skeleton" style={{ height: 180 }} /> : <form className="auth-form" onSubmit={(event) => void submit(event)}>
      <div className="field"><label htmlFor="new-password">New password</label><input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" /></div>
      <div className="field"><label htmlFor="confirm-password">Confirm password</label><input id="confirm-password" type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter it once more" /></div>
      <button className="button button-primary auth-submit" disabled={busy}>{busy ? "Updating…" : "Update password"}<span aria-hidden="true">→</span></button>
      {message && <p className={`notice ${success ? "success" : "error"} auth-message`} role={success ? "status" : "alert"}>{message}</p>}
    </form>}
  </section></div>;
}
