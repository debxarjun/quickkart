"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/browser";
import { errorMessage } from "@/lib/format";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");
    if (!isSupabaseConfigured()) { setMessage("Supabase isn’t configured yet. Add the project URL and anon key in .env.local."); return; }
    if (mode === "register" && name.trim().length < 2) { setMessage("Please enter your name."); return; }
    setBusy(true);
    try {
      const supabase = createClient();
      if (mode === "register") {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: name.trim() }, emailRedirectTo: `${window.location.origin}/auth/callback?next=/profile` } });
        if (error) throw error;
        if (data.session) {
          const next = searchParams.get("next") ?? "/profile";
          router.push(next.startsWith("/") && !next.startsWith("//") ? next : "/profile");
          router.refresh();
        } else {
          setSuccess(true);
          setMessage("Your account is ready. Check your email to confirm it, then sign in.");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        const next = searchParams.get("next") ?? "/profile";
        router.push(next.startsWith("/") && !next.startsWith("//") ? next : "/profile");
        router.refresh();
      }
    } catch (error) {
      setMessage(errorMessage(error, "We couldn’t sign you in. Check your details and try again."));
      setSuccess(false);
    } finally {
      setBusy(false);
    }
  };

  return <div className="auth-shell"><section className="auth-card"><Link href="/" className="brand"><span className="brand-mark">q<span>.</span></span><span>quickkart</span></Link><span className="eyebrow">A LITTLE CLOSER TO HOME</span><h1>{mode === "login" ? "Welcome back." : "Let’s get you started."}</h1><p>{mode === "login" ? "Sign in and pick up where you left off." : "Create an account for a more thoughtful grocery run."}</p>
    <form className="auth-form" onSubmit={(event) => void submit(event)}>
      {mode === "register" && <div className="field"><label htmlFor="full-name">Full name</label><input id="full-name" autoComplete="name" required minLength={2} value={name} onChange={(event) => setName(event.target.value)} placeholder="How should we greet you?" /></div>}
      <div className="field"><label htmlFor="email">Email address</label><input id="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></div>
      <div className="field"><label htmlFor="password">Password</label><input id="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" /></div>
      <button className="button button-primary" disabled={busy}>{busy ? "One moment…" : mode === "login" ? "Sign in" : "Create account"}</button>
    </form>
    {message && <p className={`notice ${success ? "success" : "error"} auth-message`} role="status">{message}</p>}
    <p className="auth-switch">{mode === "login" ? "New to QuickKart? " : "Already have an account? "}<button className="text-button inline-link" onClick={() => { setMode(mode === "login" ? "register" : "login"); setMessage(""); }}>{mode === "login" ? "Create an account" : "Sign in"}</button></p>
  </section></div>;
}
