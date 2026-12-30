"use client";

import Link from "next/link";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <div className="page-shell"><div className="cart-empty"><span aria-hidden="true">🌱</span><h2>We couldn’t load this page</h2><p>Your account and basket are safe. Please try again in a moment.</p><div className="form-actions" style={{ justifyContent: "center" }}><button className="button button-primary" onClick={() => reset()}>Try again</button><Link className="button button-outline" href="/">Back to QuickKart</Link></div></div></div>;
}
