"use client";

import Link from "next/link";
import { Icon } from "@/components/icon";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { isSupabaseConfigured } from "@/lib/supabase/env";

type Notification = { id: string; title: string; body: string; order_id: string | null; read_at: string | null; created_at: string };

export function NotificationCenter() {
  const [items, setItems] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(() => !isSupabaseConfigured());
  const unread = items.reduce((count, item) => count + Number(!item.read_at), 0);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    const load = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { if (active) { setItems([]); setLoaded(true); } return; }
        const { data, error } = await supabase.from("user_notifications").select("id,title,body,order_id,read_at,created_at").order("created_at", { ascending: false }).limit(12);
        if (error) throw error;
        if (!active) return;
        setItems((data as Notification[] | null) ?? []);
        setLoaded(true);
        if (!channel) {
          channel = supabase.channel(`quickkart-notifications-${user.id}`).on("postgres_changes", { event: "*", schema: "public", table: "user_notifications", filter: `user_id=eq.${user.id}` }, () => { void load(); }).subscribe();
        }
      } catch { if (active) { setItems([]); setLoaded(true); } }
    };
    void load();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => { void load(); });
    return () => { active = false; subscription.unsubscribe(); if (channel) void supabase.removeChannel(channel); };
  }, []);

  const markRead = async (item: Notification) => {
    if (item.read_at) return;
    const supabase = createClient();
    const now = new Date().toISOString();
    const { error } = await supabase.from("user_notifications").update({ read_at: now }).eq("id", item.id);
    if (!error) setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, read_at: now } : entry));
  };
  const markAllRead = async () => {
    const supabase = createClient();
    const now = new Date().toISOString();
    const { error } = await supabase.from("user_notifications").update({ read_at: now }).is("read_at", null);
    if (!error) setItems((current) => current.map((item) => ({ ...item, read_at: item.read_at ?? now })));
  };

  return <div className="notification-center"><button className="notification-trigger" type="button" aria-label={unread ? `${unread} unread notifications` : "Notifications"} aria-expanded={open} onClick={() => setOpen((current) => !current)}><Icon name="bell" size={17} />{unread > 0 && <b>{unread > 9 ? "9+" : unread}</b>}</button>{open && <div className="notification-popover"><div className="notification-heading"><strong>Updates</strong><button type="button" className="text-button" onClick={() => void markAllRead()}>Mark all read</button></div>{!loaded ? <p className="notification-empty">Loading updates…</p> : items.length ? <div className="notification-list">{items.map((item) => <Link key={item.id} href={item.order_id ? `/orders/${item.order_id}` : "/orders"} className={`notification-item${item.read_at ? "" : " unread"}`} onClick={() => { void markRead(item); setOpen(false); }}><span className="notification-dot" /><span><strong>{item.title}</strong><small>{item.body}</small><time>{new Date(item.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</time></span></Link>)}</div> : <p className="notification-empty">Your order updates will show up here.</p>}<Link href="/orders" className="notification-footer" onClick={() => setOpen(false)}>View all orders →</Link></div>}</div>;
}
