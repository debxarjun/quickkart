"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/browser";
import { errorMessage } from "@/lib/format";
import { safeInternalPath } from "@/lib/url";

type Mode = "login" | "register";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<Mode>(() => searchParams.get("mode") === "signup" ? "register" : "login");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"success" | "error" | "info">("info");

  const goToDestination = () => {
    router.replace(safeInternalPath(searchParams.get("next")));
    router.refresh();
  };

  const switchMode = (nextMode: Mode) => {
    setMode(nextMode);
    setMessage("");
    setPassword("");
    setConfirmPassword("");
    if (nextMode === "register") setName("");
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");
    if (!isSupabaseConfigured()) {
      setTone("error");
      setMessage("QuickKart is waiting for its Supabase project settings. Please try again shortly.");
      return;
    }
    if (mode === "register" && name.trim().length < 2) {
      setTone("error");
      setMessage("Add your name so we can set up your account.");
      return;
    }
    if (password.length < 8) {
      setTone("error");
      setMessage("Use a password with at least 8 characters.");
      return;
    }
    if (mode === "register" && password !== confirmPassword) {
      setTone("error");
      setMessage("Those passwords don’t match yet.");
      return;
    }

    setBusy(true);
    try {
      const supabase = createClient();
      if (mode === "register") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: name.trim(), phone: phone.trim() || null },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeInternalPath(searchParams.get("next")))}`,
          },
        });
        if (error) throw error;
        if (data.session) {
          goToDestination();
          return;
        }

        // Some Supabase configurations create the user without returning a
        // session. With email confirmation disabled, signing in with the same
        // credentials completes the intended create-and-enter flow.
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (!signInError) {
          goToDestination();
          return;
        }

        const signInMessage = signInError.message.toLowerCase();
        setTone("error");
        if (signInMessage.includes("email not confirmed")) {
          setMessage("This email belongs to an older QuickKart account that still needs one-time activation. New accounts created now sign in immediately. Sign in after activation, or use another email to create a new account.");
        } else if (signInMessage.includes("invalid login credentials")) {
          setMessage("This email already has a QuickKart account. Sign in with that account or reset its password.");
        } else {
          setMessage(errorMessage(signInError, "Your account was created, but automatic sign-in didn’t finish. Try signing in with the details you just used."));
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        goToDestination();
      }
    } catch (error) {
      setTone("error");
      const authMessage = error instanceof Error ? error.message.toLowerCase() : "";
      if (mode === "register" && authMessage.includes("user already registered")) {
        setMessage("This email already has a QuickKart account. Sign in with it or reset its password.");
      } else {
        setMessage(errorMessage(error, mode === "login" ? "We couldn’t sign you in. Check your details and try again." : "We couldn’t create your account. Check your details and try again."));
      }
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async () => {
    setMessage("");
    if (!email.trim()) {
      setTone("error");
      setMessage("Enter your email address first, then request a reset link.");
      return;
    }
    if (!isSupabaseConfigured()) {
      setTone("error");
      setMessage("Password reset isn’t available until QuickKart is connected to Supabase.");
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/callback?next=/auth/reset-password`,
      });
      if (error) throw error;
      setTone("success");
      setMessage("If an account uses that email, a password reset link is on its way.");
    } catch (error) {
      setTone("error");
      setMessage(errorMessage(error, "We couldn’t send the reset link. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return <div className="auth-shell">
    <div className="auth-layout">
      <section className="auth-story" aria-label="QuickKart benefits">
        <Link href="/login" className="brand auth-brand"><span className="brand-mark">q<span>.</span></span><span>quickkart</span></Link>
        <div className="auth-story-copy">
          <span className="eyebrow">YOUR NEIGHBOURHOOD, IN YOUR BASKET</span>
          <h1>Good things,<br /><em>right on time.</em></h1>
          <p>Fresh groceries and the little everyday essentials, delivered with care.</p>
        </div>
        <div className="auth-story-art" aria-hidden="true"><span className="auth-produce auth-produce-one">🥑</span><span className="auth-produce auth-produce-two">🍊</span><span className="auth-produce auth-produce-three">🥖</span><span className="auth-bag">q.</span></div>
        <div className="auth-benefits"><span><b>✳</b><strong>Picked with care</strong></span><span><b>↗</b><strong>Delivered to your door</strong></span><span><b>♡</b><strong>Your orders, all in one place</strong></span></div>
      </section>

      <section className="auth-card" aria-labelledby="auth-title">
        <span className="auth-mobile-brand"><span className="brand-mark">q<span>.</span></span> quickkart</span>
        <span className="eyebrow">A LITTLE CLOSER TO HOME</span>
        <h2 id="auth-title">{mode === "login" ? "Welcome back." : "Let’s get you started."}</h2>
        <p className="auth-intro">{mode === "login" ? "Sign in to shop, track deliveries, and find your favourites." : "Create your account once. Your basket and deliveries will be ready whenever you are."}</p>

        <div className="auth-tabs" role="tablist" aria-label="Account access">
          <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "auth-tab active" : "auth-tab"} onClick={() => switchMode("login")}>Sign in</button>
          <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "auth-tab active" : "auth-tab"} onClick={() => switchMode("register")}>Create account</button>
        </div>

        <form className="auth-form" onSubmit={(event) => void submit(event)} aria-busy={busy}>
          {mode === "register" && <>
            <div className="field"><label htmlFor="full-name">Full name</label><input id="full-name" autoComplete="name" required minLength={2} value={name} onChange={(event) => setName(event.target.value)} placeholder="How should we greet you?" /></div>
            <div className="field"><label htmlFor="phone">Phone number <span className="field-optional">optional</span></label><input id="phone" type="tel" autoComplete="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="For delivery updates" /></div>
          </>}
          <div className="field"><label htmlFor="email">Email address</label><input id="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></div>
          <div className="field"><label htmlFor="password">Password</label><div className="password-wrap"><input id="password" type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" /><button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? "Hide" : "Show"}</button></div></div>
          {mode === "register" && <div className="field"><label htmlFor="confirm-password">Confirm password</label><input id="confirm-password" type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter it once more" /></div>}
          <button className="button button-primary auth-submit" disabled={busy}>{busy ? "One moment…" : mode === "login" ? "Sign in to QuickKart" : "Create my account"}<span aria-hidden="true">→</span></button>
        </form>

        {mode === "login" && <button type="button" className="auth-forgot" disabled={busy} onClick={() => void resetPassword()}>Forgot password?</button>}
        {message && <p className={`notice ${tone} auth-message`} role={tone === "error" ? "alert" : "status"}>{message}</p>}
        <p className="auth-terms">Your details help us manage your account, orders, and deliveries.</p>
        <p className="auth-help">{mode === "login" ? "New around here? Create your account above." : "Already have a QuickKart account? Sign in above."}</p>
      </section>
    </div>
  </div>;
}

