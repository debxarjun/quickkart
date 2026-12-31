"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useCart } from "@/components/cart-provider";
import { Icon } from "@/components/icon";
import { errorMessage, inr, shortDate } from "@/lib/format";
import type { Product, ProductReview } from "@/lib/types";

export function ProductDetail({ product, variants, reviews: initialReviews, canReview }: { product: Product; variants: Product[]; reviews: ProductReview[]; canReview: boolean }) {
  const { cart, add, decrement } = useCart();
  const [reviews, setReviews] = useState(initialReviews);
  const [rating, setRating] = useState(5);
  const [review, setReview] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState<"success" | "error">("success");
  const quantity = cart[product.id] ?? 0;
  const average = reviews.length ? reviews.reduce((sum, item) => sum + item.rating, 0) / reviews.length : null;

  const submitReview = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      const response = await fetch(`/api/products/${product.id}/reviews`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rating, review }) });
      const data = await response.json() as { error?: string; review?: ProductReview };
      if (!response.ok || !data.review) throw new Error(data.error ?? "Your review could not be saved.");
      setReviews((current) => [data.review!, ...current.filter((item) => item.id !== data.review!.id)]);
      setReview(""); setNotice("Thanks for sharing a helpful review.");
    } catch (error) { setNoticeTone("error"); setNotice(errorMessage(error)); }
    finally { setBusy(false); }
  };

  return <>
    <nav className="breadcrumb"><Link href="/">Shop</Link><span>›</span><span>{product.category}</span><span>›</span><strong>{product.name}</strong></nav>
    <div className="product-detail-grid">
      <div className="product-detail-art">{product.image_url ? <Image src={product.image_url} alt={product.name} fill sizes="(max-width: 760px) 100vw, 50vw" priority /> : <span aria-hidden="true">{product.emoji || "🛒"}</span>}{product.mrp > product.price && <b className="discount-badge">{Math.round((1 - product.price / product.mrp) * 100)}% OFF</b>}</div>
      <section className="product-detail-copy"><span className="eyebrow">{product.category}</span><h1>{product.name}</h1><p className="product-detail-unit">{product.unit}</p><div className="rating-summary"><span className="rating-stars">{average ? "★".repeat(Math.round(average)) + "☆".repeat(5 - Math.round(average)) : "☆☆☆☆☆"}</span><strong>{average ? average.toFixed(1) : "New"}</strong><span>{reviews.length ? `${reviews.length} ${reviews.length === 1 ? "review" : "reviews"}` : "Be the first to review"}</span></div><div className="detail-price"><strong>{inr(product.price)}</strong>{product.mrp > product.price && <del>{inr(product.mrp)}</del>}{product.mrp > product.price && <span>Save {inr(product.mrp - product.price)}</span>}</div><p className="detail-description">{product.description}</p>
        {variants.length > 1 && <div className="variant-picker"><strong>Choose size</strong><div>{variants.map((variant) => <Link key={variant.id} href={`/products/${variant.id}`} className={variant.id === product.id ? "variant-option selected" : "variant-option"}><span>{variant.unit}</span><b>{inr(variant.price)}</b></Link>)}</div></div>}
        <div className="detail-stock">{product.stock_quantity > 0 ? <><span className="stock-dot" />{product.stock_quantity < 6 ? `Only ${product.stock_quantity} left` : "In stock · ready for quick delivery"}</> : <span className="stock-low">Currently unavailable</span>}</div>
        {quantity ? <div className="quantity-control detail-quantity"><button aria-label={`Remove one ${product.name}`} onClick={() => decrement(product.id)}><Icon name="minus" size={16} /></button><b>{quantity} in basket</b><button aria-label={`Add one ${product.name}`} disabled={quantity >= product.stock_quantity} onClick={() => add(product.id)}><Icon name="plus" size={16} /></button></div> : <button className="button button-primary detail-add" disabled={product.stock_quantity < 1} onClick={() => add(product.id)}>{product.stock_quantity ? "Add to basket" : "Sold out"} · {inr(product.price)}</button>}
      </section>
    </div>
    <section className="reviews-section surface-card" id="reviews"><div className="reviews-heading"><div><span className="eyebrow">FROM YOUR NEIGHBOURS</span><h2>Ratings & reviews</h2></div><span className="review-count">{reviews.length} {reviews.length === 1 ? "review" : "reviews"}</span></div>
      {canReview && <form className="review-form" onSubmit={(event) => void submitReview(event)}><label>Your rating<select value={rating} onChange={(event) => setRating(Number(event.target.value))}>{[5,4,3,2,1].map((value) => <option key={value} value={value}>{"★".repeat(value)}{"☆".repeat(5 - value)} · {value} out of 5</option>)}</select></label><label>Your review<textarea maxLength={1000} value={review} onChange={(event) => setReview(event.target.value)} placeholder="What should other shoppers know?" /></label><div className="review-submit-row"><small>{review.length}/1000</small><button className="button button-primary" disabled={busy}>{busy ? "Saving…" : "Post review"}</button></div></form>}
      {notice && <p className={`notice ${noticeTone}`} role={noticeTone === "error" ? "alert" : "status"}>{notice}</p>}
      {!canReview && <p className="review-hint">Reviews are available after a QuickKart delivery of this product.</p>}
      {reviews.length ? <div className="review-list">{reviews.map((item) => <article key={item.id}><div className="review-byline"><strong>Verified QuickKart shopper</strong><span className="rating-stars">{"★".repeat(item.rating)}{"☆".repeat(5 - item.rating)}</span><time>{shortDate(item.created_at)}</time></div>{item.review && <p>{item.review}</p>}</article>)}</div> : <div className="review-empty"><span>✳</span><strong>No reviews yet</strong><p>Once this product has been delivered, you can share your experience here.</p></div>}
    </section>
  </>;
}
