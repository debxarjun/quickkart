"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCart } from "@/components/cart-provider";
import { Icon } from "@/components/icon";

export function SiteHeader() {
  const { itemCount } = useCart();
  const pathname = usePathname();
  if (pathname === "/login" || pathname.startsWith("/auth/")) return null;
  return (
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="brand" aria-label="QuickKart home"><span className="brand-mark">q<span>.</span></span><span>quickkart</span></Link>
        <Link href="/addresses" className="delivery-location"><span className="location-icon"><Icon name="pin" size={17} /></span><span><small>DELIVERING TO</small><strong>Choose your address</strong></span><Icon name="chevron" size={15} className="muted-icon" /></Link>
        <nav className="header-nav" aria-label="Main navigation">
          <Link className={pathname === "/orders" ? "nav-link active" : "nav-link"} href="/orders">My orders</Link>
          <Link className="nav-link" href="/profile">Account</Link>
        </nav>
        <Link href="/cart" className="header-cart"><Icon name="cart" size={18} /><span>Cart</span>{itemCount > 0 && <b>{itemCount}</b>}</Link>
      </div>
    </header>
  );
}

export function SiteFooter() {
  const pathname = usePathname();
  if (pathname === "/login" || pathname.startsWith("/auth/")) return null;
  return <footer className="site-footer"><div className="footer-inner"><Link href="/" className="brand footer-brand"><span className="brand-mark">q<span>.</span></span><span>quickkart</span></Link><span>Good groceries, right on time.</span><span>© {new Date().getFullYear()} QuickKart</span></div></footer>;
}
