import Link from "next/link";

export default function NotFound() {
  return <div className="page-shell"><div className="cart-empty"><span aria-hidden="true">🔎</span><h2>This page wandered off</h2><p>The order or page you’re looking for couldn’t be found.</p><Link href="/" className="button button-primary">Back to QuickKart</Link></div></div>;
}
