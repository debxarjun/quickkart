"use client";

import { useState } from "react";
import { errorMessage, shortDate } from "@/lib/format";
import type { DeliveryWindow, ProductCategory, StoreBanner } from "@/lib/types";

export type InventoryEvent = { id: number; product_id: number; previous_quantity: number; new_quantity: number; adjustment: number; reason: string; created_at: string; product_name: string };
type WindowDraft = { label: string; starts_at: string; ends_at: string; capacity: number };

export function StoreOpsPanel({ initialCategories, initialBanners, initialWindows, inventoryEvents }: { initialCategories: ProductCategory[]; initialBanners: StoreBanner[]; initialWindows: DeliveryWindow[]; inventoryEvents: InventoryEvent[] }) {
  const [categories, setCategories] = useState(initialCategories);
  const [banners, setBanners] = useState(initialBanners);
  const [windows, setWindows] = useState(initialWindows);
  const [categoryName, setCategoryName] = useState("");
  const [categoryEmoji, setCategoryEmoji] = useState("🛒");
  const [bannerTitle, setBannerTitle] = useState("");
  const [bannerSubtitle, setBannerSubtitle] = useState("");
  const [bannerEmoji, setBannerEmoji] = useState("🛍️");
  const [bannerTheme, setBannerTheme] = useState<StoreBanner["theme"]>("mint");
  const [slot, setSlot] = useState<WindowDraft>({ label: "", starts_at: "", ends_at: "", capacity: 20 });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState<"success" | "error">("success");

  const send = async (method: "POST" | "PATCH" | "DELETE", body: Record<string, unknown>) => {
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/admin/storefront", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json() as { error?: string; category?: ProductCategory; banner?: StoreBanner; window?: DeliveryWindow };
      if (!response.ok) throw new Error(data.error ?? "The store change could not be saved.");
      setNotice("Store settings saved."); setNoticeTone("success");
      return data;
    } catch (error) { setNoticeTone("error"); setNotice(errorMessage(error)); return null; }
    finally { setBusy(false); }
  };

  const addCategory = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = await send("POST", { kind: "category", name: categoryName, emoji: categoryEmoji, sort_order: categories.length * 10 });
    if (data?.category) { setCategories((current) => [...current, data.category!].sort((a, b) => a.sort_order - b.sort_order)); setCategoryName(""); }
  };
  const toggleCategory = async (category: ProductCategory) => {
    const data = await send("PATCH", { kind: "category", action: "update", name: category.name, emoji: category.emoji, sort_order: category.sort_order, is_active: !category.is_active });
    if (data?.category) setCategories((current) => current.map((item) => item.name === category.name ? data.category! : item));
  };
  const addBanner = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = await send("POST", { kind: "banner", title: bannerTitle, subtitle: bannerSubtitle, emoji: bannerEmoji, theme: bannerTheme, cta_label: "Shop now", sort_order: banners.length * 10 });
    if (data?.banner) { setBanners((current) => [...current, data.banner!]); setBannerTitle(""); setBannerSubtitle(""); }
  };
  const toggleBanner = async (banner: StoreBanner) => {
    const data = await send("PATCH", { kind: "banner", id: banner.id, action: "update", title: banner.title, subtitle: banner.subtitle, emoji: banner.emoji, theme: banner.theme, cta_label: banner.cta_label, category: banner.category, sort_order: banner.sort_order, is_active: !banner.is_active });
    if (data?.banner) setBanners((current) => current.map((item) => item.id === banner.id ? data.banner! : item));
  };
  const addWindow = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = await send("POST", { kind: "window", ...slot, starts_at: new Date(slot.starts_at).toISOString(), ends_at: new Date(slot.ends_at).toISOString() });
    if (data?.window) { setWindows((current) => [...current, data.window!].sort((a, b) => a.starts_at.localeCompare(b.starts_at))); setSlot({ label: "", starts_at: "", ends_at: "", capacity: 20 }); }
  };
  const toggleWindow = async (window: DeliveryWindow) => {
    const data = await send("PATCH", { kind: "window", id: window.id, action: "update", label: window.label, starts_at: window.starts_at, ends_at: window.ends_at, capacity: window.capacity, is_active: !window.is_active });
    if (data?.window) setWindows((current) => current.map((item) => item.id === window.id ? data.window! : item));
  };

  return <section className="store-ops">
    {notice && <p className={`notice ${noticeTone}`} role={noticeTone === "error" ? "alert" : "status"}>{notice}</p>}
    <div className="store-ops-grid">
      <section className="surface-card"><h2>Categories</h2><p className="legal-note">Keep aisles tidy and control which ones appear on the storefront.</p><form className="inline-admin-form" onSubmit={(event) => void addCategory(event)}><input aria-label="New category name" required minLength={2} maxLength={80} value={categoryName} onChange={(event) => setCategoryName(event.target.value)} placeholder="New aisle name" /><input aria-label="Category emoji" value={categoryEmoji} onChange={(event) => setCategoryEmoji(event.target.value)} maxLength={8} /><button className="button button-primary" disabled={busy}>Add aisle</button></form><div className="ops-list">{categories.map((category) => <div className="ops-row" key={category.name}><strong>{category.emoji} {category.name}</strong><span className={category.is_active ? "ops-active" : "ops-muted"}>{category.is_active ? "Live" : "Hidden"}</span><button className="text-button" disabled={busy} onClick={() => void toggleCategory(category)}>{category.is_active ? "Hide" : "Show"}</button></div>)}</div></section>
      <section className="surface-card"><h2>Storefront banners</h2><p className="legal-note">Publish two short offers to the home page. Product prices and MRP control the actual deal.</p><form className="banner-form" onSubmit={(event) => void addBanner(event)}><input aria-label="Banner title" required minLength={2} maxLength={100} value={bannerTitle} onChange={(event) => setBannerTitle(event.target.value)} placeholder="Banner headline" /><input aria-label="Banner subtitle" maxLength={180} value={bannerSubtitle} onChange={(event) => setBannerSubtitle(event.target.value)} placeholder="Short supporting line" /><div><input aria-label="Banner emoji" value={bannerEmoji} onChange={(event) => setBannerEmoji(event.target.value)} maxLength={8} /><select aria-label="Banner colour" value={bannerTheme} onChange={(event) => setBannerTheme(event.target.value as StoreBanner["theme"])}><option value="mint">Mint</option><option value="peach">Peach</option><option value="sky">Sky</option><option value="cream">Cream</option></select><button className="button button-primary" disabled={busy}>Add banner</button></div></form><div className="ops-list">{banners.map((banner) => <div className="ops-row" key={banner.id}><strong>{banner.emoji} {banner.title}<small>{banner.subtitle}</small></strong><span className={banner.is_active ? "ops-active" : "ops-muted"}>{banner.is_active ? "Live" : "Hidden"}</span><button className="text-button" disabled={busy} onClick={() => void toggleBanner(banner)}>{banner.is_active ? "Hide" : "Show"}</button></div>)}{!banners.length && <p className="legal-note">No custom banners yet. QuickKart will show its built-in home promos.</p>}</div></section>
    </div>
    <div className="store-ops-grid">
      <section className="surface-card"><h2>Scheduled delivery</h2><p className="legal-note">Add future windows customers can reserve. Capacity is checked again when they confirm an order.</p><form className="window-form" onSubmit={(event) => void addWindow(event)}><label>Delivery window name<input required minLength={3} value={slot.label} onChange={(event) => setSlot({ ...slot, label: event.target.value })} placeholder="Tomorrow · 9–11 AM" /></label><label>Starts<input required type="datetime-local" min={new Date().toISOString().slice(0, 16)} value={slot.starts_at} onChange={(event) => setSlot({ ...slot, starts_at: event.target.value })} /></label><label>Ends<input required type="datetime-local" min={slot.starts_at || new Date().toISOString().slice(0, 16)} value={slot.ends_at} onChange={(event) => setSlot({ ...slot, ends_at: event.target.value })} /></label><label>Order capacity<input required type="number" min="1" max="500" value={slot.capacity} onChange={(event) => setSlot({ ...slot, capacity: Number(event.target.value) })} /></label><button className="button button-primary" disabled={busy}>Add window</button></form><div className="ops-list">{windows.map((window) => { const active = window.is_active; return <div className="ops-row" key={window.id}><strong>{window.label}<small>{new Date(window.starts_at).toLocaleString()} – {new Date(window.ends_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · capacity {window.capacity}</small></strong><span className={active ? "ops-active" : "ops-muted"}>{active ? "Open" : "Closed"}</span><button className="text-button" disabled={busy} onClick={() => void toggleWindow(window)}>{active ? "Close" : "Reopen"}</button></div>; })}{!windows.length && <p className="legal-note">No scheduled windows yet. Express delivery remains available.</p>}</div></section>
      <section className="surface-card"><h2>Inventory audit</h2><p className="legal-note">Stock reservations, releases, and administrator adjustments are recorded here.</p><div className="ops-list inventory-audit">{inventoryEvents.map((event) => <div className="ops-row" key={event.id}><strong>{event.product_name}<small>{event.reason} · {shortDate(event.created_at)}</small></strong><span>{event.previous_quantity} → {event.new_quantity}</span><b className={event.adjustment < 0 ? "stock-low" : "ops-active"}>{event.adjustment > 0 ? "+" : ""}{event.adjustment}</b></div>)}{!inventoryEvents.length && <p className="legal-note">Inventory changes will appear here.</p>}</div></section>
    </div>
  </section>;
}
