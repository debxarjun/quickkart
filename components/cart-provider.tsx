"use client";

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import type { CartMap } from "@/lib/types";

const CART_KEY = "quickkart-cart";
type Snapshot = { cart: CartMap; loaded: boolean };
const SERVER_SNAPSHOT: Snapshot = { cart: {}, loaded: false };
let snapshot: Snapshot = SERVER_SNAPSHOT;
let initialized = false;
const listeners = new Set<() => void>();

type CartContextValue = {
  cart: CartMap;
  itemCount: number;
  loaded: boolean;
  add: (id: string) => void;
  decrement: (id: string) => void;
  setQuantity: (id: string, quantity: number) => void;
  remove: (id: string) => void;
  clear: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

function parseCart(raw: string | null): CartMap {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const result: CartMap = {};
    for (const [id, rawQuantity] of Object.entries(value)) {
      const quantity = typeof rawQuantity === "number" ? rawQuantity :
        rawQuantity && typeof rawQuantity === "object" && "quantity" in rawQuantity ? Number(rawQuantity.quantity) : 0;
      if (Number.isInteger(quantity) && quantity > 0) result[id] = Math.min(quantity, 50);
    }
    return result;
  } catch {
    return {};
  }
}

function getSnapshot() { return snapshot; }
function getServerSnapshot() { return SERVER_SNAPSHOT; }
function notify() { listeners.forEach((listener) => listener()); }

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (typeof window !== "undefined" && !initialized) {
    initialized = true;
    let stored: string | null = null;
    try { stored = window.localStorage.getItem(CART_KEY); } catch { /* The in-memory basket still works when storage is blocked. */ }
    snapshot = { cart: parseCart(stored), loaded: true };
    queueMicrotask(notify);
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === CART_KEY || event.key === null) {
      snapshot = { cart: parseCart(event.newValue), loaded: true };
      notify();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(listener); window.removeEventListener("storage", onStorage); };
}

function updateCart(update: (current: CartMap) => CartMap) {
  if (typeof window === "undefined") return;
  if (!initialized) {
    initialized = true;
    let stored: string | null = null;
    try { stored = window.localStorage.getItem(CART_KEY); } catch { /* The in-memory basket still works when storage is blocked. */ }
    snapshot = { cart: parseCart(stored), loaded: true };
  }
  snapshot = { cart: update(snapshot.cart), loaded: true };
  try { window.localStorage.setItem(CART_KEY, JSON.stringify(snapshot.cart)); } catch { /* Keep the basket usable for this tab when storage is full or blocked. */ }
  notify();
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const { cart, loaded } = state;
  const setQuantity = useCallback((id: string, quantity: number) => updateCart((current) => {
    if (quantity <= 0) { const next = { ...current }; delete next[id]; return next; }
    return { ...current, [id]: Math.min(Math.floor(quantity), 50) };
  }), []);
  const add = useCallback((id: string) => updateCart((current) => ({ ...current, [id]: Math.min((current[id] ?? 0) + 1, 50) })), []);
  const decrement = useCallback((id: string) => updateCart((current) => {
    const nextQuantity = (current[id] ?? 0) - 1;
    if (nextQuantity <= 0) { const next = { ...current }; delete next[id]; return next; }
    return { ...current, [id]: nextQuantity };
  }), []);
  const remove = useCallback((id: string) => setQuantity(id, 0), [setQuantity]);
  const clear = useCallback(() => updateCart(() => ({})), []);
  const itemCount = useMemo(() => Object.values(cart).reduce((sum, quantity) => sum + quantity, 0), [cart]);
  const value = useMemo(() => ({ cart, itemCount, loaded, add, decrement, setQuantity, remove, clear }), [cart, itemCount, loaded, add, decrement, setQuantity, remove, clear]);
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const value = useContext(CartContext);
  if (!value) throw new Error("useCart must be used inside CartProvider");
  return value;
}
