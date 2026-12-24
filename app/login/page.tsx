import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/app/login/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return <Suspense fallback={<div className="auth-shell"><div className="auth-card loading-skeleton" style={{ height: 360 }} /></div>}><LoginForm /></Suspense>;
}
