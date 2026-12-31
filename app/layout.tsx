import type { Metadata } from "next";
import "./globals.css";
import "./auth.css";
import "./mobile-nav.css";
import "./delivery-live.css";
import "./delivery-live-map.css";
import "./catalog-features.css";
import { CartProvider } from "@/components/cart-provider";
import { SiteFooter, SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: { default: "QuickKart — Groceries, on their way", template: "%s · QuickKart" },
  description: "Your neighbourhood groceries, delivered with care.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><CartProvider><SiteHeader /><main>{children}</main><SiteFooter /></CartProvider></body></html>;
}
