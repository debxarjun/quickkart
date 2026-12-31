"use client";

import Image from "next/image";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useCart } from "@/components/cart-provider";
import { Icon } from "@/components/icon";
import { categories } from "@/lib/catalog-data";
import { inr } from "@/lib/format";
import type { Product } from "@/lib/types";

const favoritesStorageKey = "quickkart:favourites:v1";
const favoritesChangeEvent = "quickkart:favourites-change";
let sessionFavoritesSnapshot = "[]";

function subscribeToFavorites(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(favoritesChangeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(favoritesChangeEvent, onChange);
  };
}

function getFavoritesSnapshot() {
  try {
    const stored = window.localStorage.getItem(favoritesStorageKey);
    if (stored !== null) sessionFavoritesSnapshot = stored;
  } catch { /* Keep the current session usable when storage is unavailable. */ }
  return sessionFavoritesSnapshot;
}

function saveFavoritesSnapshot(ids: string[]) {
  sessionFavoritesSnapshot = JSON.stringify(ids);
  try { window.localStorage.setItem(favoritesStorageKey, sessionFavoritesSnapshot); } catch { /* The in-memory snapshot still updates this session. */ }
  window.dispatchEvent(new Event(favoritesChangeEvent));
}

function tone(category: string) {
  if (category.includes("Fruits")) return "tone-green";
  if (category.includes("Dairy")) return "tone-cream";
  if (category.includes("Snacks")) return "tone-peach";
  if (category.includes("Drinks")) return "tone-blue";
  if (category.includes("Pantry")) return "tone-lilac";
  return "tone-yellow";
}

function ProductCard({ product, index, favorite, onToggleFavorite }: { product: Product; index: number; favorite: boolean; onToggleFavorite: (productId: string) => void }) {
  const { cart, add, decrement } = useCart();
  const [imageFailed, setImageFailed] = useState(false);
  const quantity = cart[product.id] ?? 0;
  const discount = product.mrp > 0 ? Math.round((1 - product.price / product.mrp) * 100) : 0;
  return (
    <article className="product-card" style={{ animationDelay: `${index * 35}ms` }}>
      <div className={`product-art ${tone(product.category)}`}>
        {discount > 0 && <span className="discount-badge">{discount}% OFF</span>}
        <button type="button" className={`favorite-button ${favorite ? "is-favorite" : ""}`} aria-label={favorite ? `Remove ${product.name} from favourites` : `Add ${product.name} to favourites`} aria-pressed={favorite} onClick={() => onToggleFavorite(product.id)}><Icon name="heart" size={18} /></button>
        {product.image_url && !imageFailed ? <Image src={product.image_url} alt={product.name} fill sizes="(max-width: 640px) 45vw, (max-width: 1000px) 30vw, 220px" className="product-photo" onError={() => setImageFailed(true)} /> : <span className="product-emoji" aria-hidden="true">{product.emoji || "🛒"}</span>}
        {quantity === 0 ? <button className="add-button" onClick={() => add(product.id)} disabled={product.stock_quantity < 1}>{product.stock_quantity < 1 ? "Sold out" : "ADD"}<span aria-hidden="true">{quantity === 0 && product.stock_quantity > 0 ? "+" : ""}</span></button> : <div className="quantity-control" aria-label={`${quantity} ${product.name} in cart`}><button aria-label={`Remove one ${product.name}`} onClick={() => decrement(product.id)}><Icon name="minus" size={15} /></button><b>{quantity}</b><button aria-label={`Add one ${product.name}`} onClick={() => add(product.id)} disabled={quantity >= product.stock_quantity}><Icon name="plus" size={15} /></button></div>}
      </div>
      <div className="product-info"><span className="product-unit">{product.unit}</span><h3>{product.name}</h3><p>{product.description}</p><div className="product-price"><strong>{inr(product.price)}</strong>{product.mrp > product.price && <del>{inr(product.mrp)}</del>}</div></div>
    </article>
  );
}

export function ProductGrid({ products }: { products: Product[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All items");
  const [sort, setSort] = useState("popular");
  const [showFavorites, setShowFavorites] = useState(false);
  const favoriteSnapshot = useSyncExternalStore(subscribeToFavorites, getFavoritesSnapshot, () => "[]");
  const favoriteIds = useMemo(() => {
    try {
      const parsed: unknown = JSON.parse(favoriteSnapshot);
      if (Array.isArray(parsed)) {
        const available = new Set(products.map((product) => product.id));
        return parsed.filter((id): id is string => typeof id === "string" && available.has(id));
      }
    } catch {
      return [];
    }
    return [];
  }, [favoriteSnapshot, products]);

  const toggleFavorite = (productId: string) => {
    const next = favoriteIds.includes(productId) ? favoriteIds.filter((id) => id !== productId) : [...favoriteIds, productId];
    saveFavoritesSnapshot(next);
  };

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const favourites = showFavorites ? new Set(favoriteIds) : null;
    return products.filter((item) => (category === "All items" || item.category === category) && (!q || `${item.name} ${item.description} ${item.category}`.toLowerCase().includes(q)) && (!favourites || favourites.has(item.id)))
      .sort((a, b) => sort === "price-low" ? a.price - b.price : sort === "price-high" ? b.price - a.price : a.name.localeCompare(b.name));
  }, [products, query, category, sort, favoriteIds, showFavorites]);

  return <section className="catalog-section" id="shop">
    <div className="section-heading"><div><span className="eyebrow">THE GOOD STUFF</span><h2>Today’s little <em>essentials.</em></h2><p>Everyday favourites, picked fresh for your basket.</p></div><label className="sort-select"><span>Sort by</span><select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort products"><option value="popular">Recommended</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="name">Name A–Z</option></select></label></div>
    <div className="catalog-tools"><label className="search-field"><Icon name="search" size={19} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find something lovely…" aria-label="Search products" />{query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search"><Icon name="close" size={16} /></button>}</label><div className="category-chips" aria-label="Product categories"><button type="button" className={category === "All items" && !showFavorites ? "category-chip selected" : "category-chip"} onClick={() => { setCategory("All items"); setShowFavorites(false); }}>Everything</button><button type="button" className={showFavorites ? "category-chip selected" : "category-chip"} aria-pressed={showFavorites} onClick={() => setShowFavorites((current) => !current)}>♡ Favourites{favoriteIds.length ? ` · ${favoriteIds.length}` : ""}</button>{categories.map((item) => <button type="button" key={item.name} className={category === item.name && !showFavorites ? "category-chip selected" : "category-chip"} onClick={() => { setCategory(item.name); setShowFavorites(false); }}><span>{item.emoji}</span>{item.name}</button>)}</div></div>
    {visible.length ? <div className="product-grid">{visible.map((product, index) => <ProductCard key={product.id} product={product} index={index} favorite={favoriteIds.includes(product.id)} onToggleFavorite={toggleFavorite} />)}</div> : <div className="empty-state"><span>{showFavorites ? "♡" : "🧺"}</span><h3>{showFavorites ? "No favourites saved yet" : "No groceries found"}</h3><p>{showFavorites ? "Tap the heart on any product to keep it close." : "Try another search or choose a different aisle."}</p><button type="button" className="button button-soft" onClick={() => { setQuery(""); setCategory("All items"); setShowFavorites(false); }}>{showFavorites ? "Browse all groceries" : "Show everything"}</button></div>}
  </section>;
}
