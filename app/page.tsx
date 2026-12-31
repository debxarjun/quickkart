import Link from "next/link";
import { ProductGrid } from "@/components/product-grid";
import { Icon } from "@/components/icon";
import { getCatalogCategories, getCatalogProducts, getStoreBanners } from "@/lib/catalog";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export default async function HomePage() {
  const [products, categories, banners] = await Promise.all([getCatalogProducts(), getCatalogCategories(), getStoreBanners()]);
  const isLive = isSupabaseConfigured();
  return <div className="home-shell">
    <section className="hero-grid" aria-label="QuickKart delivery">
      <div className="hero-main">
        <span className="eyebrow">YOUR NEIGHBOURHOOD, IN YOUR BASKET</span>
        <h1>Good food.<br /><em>Great timing.</em></h1>
        <p>Little everyday things, picked fresh and brought right to your door.</p>
        <a className="hero-action" href="#shop">Start your basket <Icon name="arrow" size={16} /></a>
        <div className="hero-delivery"><Icon name="clock" size={15} /><span><strong>Fast, careful delivery</strong> · local store favourites</span></div>
        <div className="hero-art" aria-hidden="true"><span className="hero-produce one">🥑</span><span className="hero-produce two">🍊</span><span className="hero-produce three">🥖</span><span className="hero-bag" /></div>
      </div>
      <div className="hero-side">
        {banners.length ? banners.slice(0, 2).map((banner, index) => <Link href="#shop" className={`promo-card banner-${banner.theme}${index ? " secondary" : ""}`} key={banner.id}><span className="promo-eyebrow">{banner.cta_label}</span><h2>{banner.title}</h2><p>{banner.subtitle}</p><span className="promo-emoji" aria-hidden="true">{banner.emoji}</span></Link>) : <><Link href="#shop" className="promo-card"><span className="promo-eyebrow">A FRESH START</span><h2>Make room<br />for good.</h2><p>Seasonal produce, picked today</p><span className="promo-emoji" aria-hidden="true">🍋</span></Link><Link href="#shop" className="promo-card secondary"><span className="promo-eyebrow">PANTRY, SORTED</span><h2>Your staples,<br />one tap away.</h2><p>The little things you always need</p><span className="promo-emoji" aria-hidden="true">🫙</span></Link></>}
      </div>
    </section>
    <section className="service-bar" aria-label="Our service">
      <div className="service-item"><span className="service-icon">✳</span><span><strong>Picked with care</strong><small>Fresh from your neighbourhood store</small></span></div>
      <div className="service-item"><span className="service-icon">↗</span><span><strong>At your door, sooner</strong><small>Thoughtful delivery, every time</small></span></div>
      <div className="service-item"><span className="service-icon">♡</span><span><strong>Little things, made easy</strong><small>Everything for the everyday</small></span></div>
    </section>
    {!isLive && <div className="notice info" role="status">Preview catalogue is ready. Add your Supabase settings to enable accounts, live inventory, checkout, and order tracking.</div>}
    <ProductGrid products={products} categories={categories} />
  </div>;
}
