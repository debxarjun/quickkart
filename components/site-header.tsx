"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useCart } from "@/components/cart-provider";
import { Icon } from "@/components/icon";
import { NotificationCenter } from "@/components/notification-center";
import { createClient } from "@/lib/supabase/browser";
import { isSupabaseConfigured } from "@/lib/supabase/env";

function DeliveryLocation({ pathname }: { pathname: string }) {
  const [location, setLocation] = useState("Choose your address");

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    const load = async () => {
      try {
        const supabase = createClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) { if (active) setLocation("Choose your address"); return; }
        const { data, error } = await supabase.from("addresses").select("address_line,city,pincode").eq("user_id", user.id).order("is_default", { ascending: false }).order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (error) throw error;
        if (active) setLocation(data ? `${data.address_line}, ${data.city} ${data.pincode}` : "Choose your address");
      } catch {
        if (active) setLocation("Choose your address");
      }
    };
    void load();
    window.addEventListener("quickkart:address-change", load);
    return () => { active = false; window.removeEventListener("quickkart:address-change", load); };
  }, [pathname]);

  return <Link href="/addresses" className="delivery-location" title={location} aria-label={`Delivering to ${location}`}><span className="location-icon"><Icon name="pin" size={17} /></span><span><small>DELIVERING TO</small><strong>{location}</strong></span><Icon name="chevron" size={15} className="muted-icon" /></Link>;
}

export function SiteHeader() {
  const { itemCount } = useCart();
  const pathname = usePathname();
  if (pathname === "/login" || pathname.startsWith("/auth/")) return null;
  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <Link href="/" className="brand" aria-label="QuickKart home"><span className="brand-mark">q<span>.</span></span><span>quickkart</span></Link>
          <DeliveryLocation pathname={pathname} />
          <nav className="header-nav" aria-label="Main navigation">
            <Link className={pathname === "/orders" ? "nav-link active" : "nav-link"} href="/orders">My orders</Link>
            <Link className="nav-link" href="/profile">Account</Link>
          </nav>
          <NotificationCenter />
          <Link href="/cart" className="header-cart"><Icon name="cart" size={18} /><span>Cart</span>{itemCount > 0 && <b>{itemCount}</b>}</Link>
        </div>
      </header>
      <nav className="mobile-bottom-nav" aria-label="Quick navigation">
        <Link href="/" className={pathname === "/" ? "mobile-nav-link active" : "mobile-nav-link"} aria-current={pathname === "/" ? "page" : undefined}><Icon name="home" size={19} /><span>Home</span></Link>
        <Link href="/orders" className={pathname.startsWith("/orders") ? "mobile-nav-link active" : "mobile-nav-link"} aria-current={pathname.startsWith("/orders") ? "page" : undefined}><Icon name="orders" size={19} /><span>Orders</span></Link>
        <Link href="/cart" className={pathname.startsWith("/cart") ? "mobile-nav-link active" : "mobile-nav-link"} aria-current={pathname.startsWith("/cart") ? "page" : undefined}><Icon name="cart" size={19} /><span>Cart</span>{itemCount > 0 && <b>{itemCount}</b>}</Link>
        <Link href="/profile" className={pathname.startsWith("/profile") || pathname.startsWith("/addresses") ? "mobile-nav-link active" : "mobile-nav-link"} aria-current={pathname.startsWith("/profile") || pathname.startsWith("/addresses") ? "page" : undefined}><Icon name="user" size={19} /><span>Account</span></Link>
      </nav>
    </>
  );
}

export function SiteFooter() {
  const pathname = usePathname();
  if (pathname === "/login" || pathname.startsWith("/auth/")) return null;
  return <footer className="site-footer"><div className="footer-inner"><Link href="/" className="brand footer-brand"><span className="brand-mark">q<span>.</span></span><span>quickkart</span></Link><span>Good groceries, right on time.</span><span>© {new Date().getFullYear()} QuickKart</span></div></footer>;
}
