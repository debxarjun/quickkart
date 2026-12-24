"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <div className="page-shell"><div className="cart-empty"><span aria-hidden="true">🌱</span><h2>We hit a small bump</h2><p>Your basket is still here. Try loading this page again.</p><button className="button button-primary" onClick={() => reset()}>Try again</button></div></div>;
}
