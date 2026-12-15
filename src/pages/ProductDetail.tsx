import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ProductCard from "@/components/ProductCard";
import ProductReviews from "@/components/ProductReviews";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Star, ShoppingCart, Heart, Shield, ShieldCheck, Leaf, Sparkles,
  Truck, RotateCcw, CheckCircle2, Flame, Clock, ArrowRight,
  MessageCircle, HelpCircle, Activity, Info, Award, Check
} from "lucide-react";
import { SUPPORT_WHATSAPP_NUMBER } from "@/config/site";

import { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { useCart } from "@/contexts/CartContext";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import SEOHead from "@/components/SEOHead";

// Helper to extract YouTube video ID
const getYouTubeVideoId = (url: string): string | null => {
  if (!url) return null;
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  return match && match[2].length === 11 ? match[2] : null;
};

// Robust bullet / list parser that strips tags, colons, and prefixes
const parseListItems = (val: unknown): string[] => {
  if (!val) return [];
  let rawList: string[] = [];

  if (Array.isArray(val)) {
    rawList = val.map(String);
  } else if (typeof val === "string") {
    const trimmed = val.trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) rawList = parsed.map(String);
      } catch {
        // Not valid JSON array, fall back to delimiter split
      }
    }
    if (rawList.length === 0) {
      rawList = trimmed.split(/\r?\n|•/);
    }
  }

  const cleaned: string[] = [];
  for (const raw of rawList) {
    const str = raw.trim();
    if (!str) continue;

    // Check if the item contains a prefix tag with colon e.g. "Youth Refreshing Cleanser: Thoroughly purifies..."
    let content = str;
    if (content.includes(":") && !content.startsWith("http")) {
      const parts = content.split(":");
      // If the part after the colon is substantial, take it
      if (parts[1] && parts[1].trim().length > 3) {
        content = parts.slice(1).join(":").trim();
      }
    }

    // Clean leading bullets, numbers, hyphens, ticks
    content = content.replace(/^[-*•\d.\s✓–—]+/, "").trim();

    if (content.length > 0) {
      // Capitalize first character
      content = content.charAt(0).toUpperCase() + content.slice(1);
      cleaned.push(content);
    }
  }

  return cleaned;
};

// Ingredient parser that splits comma-separated items into clean individual pills
const parseIngredientItems = (val: unknown): string[] => {
  if (!val) return [];
  const list = parseListItems(val);
  const result: string[] = [];

  for (const item of list) {
    // If an ingredient line has multiple items separated by commas
    if (item.includes(",")) {
      const subItems = item.split(",");
      for (const sub of subItems) {
        let s = sub.trim().replace(/^[-*•\d.\s✓–—]+/, "").trim();
        if (s.includes(":")) {
          s = s.split(":").pop()?.trim() || "";
        }
        if (s.length > 1) {
          s = s.charAt(0).toUpperCase() + s.slice(1);
          result.push(s);
        }
      }
    } else {
      let s = item.trim();
      if (s.includes(":")) {
        s = s.split(":").pop()?.trim() || "";
      }
      if (s.length > 1) {
        result.push(s);
      }
    }
  }

  return result;
};



const ProductDetail = () => {
  const { id } = useParams();
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [wishlisted, setWishlisted] = useState(false);
  const { addItem } = useCart();

  const { data: product, isLoading } = useQuery({
    queryKey: ["product", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("*, categories(name, slug)")
        .eq("id", id!)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!id,
    staleTime: 1000 * 60 * 5,
  });

  const { data: relatedProducts = [] } = useQuery({
    queryKey: ["related-products", product?.category_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("*, categories(name)")
        .eq("category_id", product?.category_id)
        .eq("is_active", true)
        .neq("id", id)
        .limit(4);
      if (error) throw error;
      return data;
    },
    enabled: !!product?.category_id,
    staleTime: 1000 * 60 * 5,
  });


  // Dynamic review count
  const { data: reviewCount = 0 } = useQuery({
    queryKey: ["review-count", id],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("product_reviews")
        .select("id", { count: "exact", head: true })
        .eq("product_id", id!);
      if (error) return 0;
      return count ?? 0;
    },
    enabled: !!id,
  });

  // Inject Schema.org Product structured data
  useEffect(() => {
    if (!product) return;
    const schema = {
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.name,
      description: product.description || "",
      image: product.image_url || "",
      brand: { "@type": "Brand", name: "BF Suma" },
      offers: {
        "@type": "Offer",
        priceCurrency: "KES",
        price: String(product.price),
        availability:
          (product.stock_quantity ?? 0) > 0
            ? "https://schema.org/InStock"
            : "https://schema.org/OutOfStock",
        seller: { "@type": "Organization", name: "BF Suma Nairobi" },
      },
      ...(Number(product.rating) > 0
        ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: String(Number(product.rating).toFixed(1)),
            reviewCount: String(reviewCount > 0 ? reviewCount : 1),
            bestRating: "5",
            worstRating: "1",
          },
        }
        : {}),
    };
    const scriptId = "product-schema-ld";
    let existing = document.getElementById(scriptId);
    if (!existing) {
      existing = document.createElement("script");
      existing.id = scriptId;
      (existing as HTMLScriptElement).type = "application/ld+json";
      document.head.appendChild(existing);
    }
    existing.textContent = JSON.stringify(schema);
    return () => { existing?.remove(); };
  }, [product, reviewCount]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-1 py-12 bg-background">
          <div className="container mx-auto px-4 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 mb-20">
              <div className="aspect-square rounded-2xl bg-muted animate-pulse" />
              <div className="space-y-4">
                <div className="h-6 w-24 rounded-full bg-muted animate-pulse" />
                <div className="h-12 w-3/4 rounded-xl bg-muted animate-pulse" />
                <div className="h-8 w-32 rounded-xl bg-muted animate-pulse" />
                <div className="h-40 rounded-2xl bg-muted animate-pulse" />
              </div>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-1 flex items-center justify-center">
          <p className="text-muted-foreground">Product not found</p>
        </main>
        <Footer />
      </div>
    );
  }

  const handleAddToCart = () => {
    for (let i = 0; i < quantity; i++) {
      addItem({
        id: product.id,
        name: product.name,
        price: Number(product.price),
        image: product.image_url || "/placeholder.svg",
        category: product.categories?.name || "",
      });
    }
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  };

  const youtubeVideoId = getYouTubeVideoId(product.youtube_url || "");
  const hasVideo = !!youtubeVideoId;

  // Cast to access extended DB columns not yet in auto-generated Supabase types
  type ExtendedProduct = typeof product & {
    compare_price?: number | null;
    benefits?: string | null;
    ingredients?: string | null;
  };
  const p = product as ExtendedProduct;

  const price = Number(product.price);
  const comparePrice = p.compare_price ? Number(p.compare_price) : null;
  const savings = comparePrice && comparePrice > price ? comparePrice - price : null;
  const discountPct = savings && comparePrice ? Math.round((savings / comparePrice) * 100) : null;
  const stock = product.stock_quantity ?? 0;
  const lowStock = stock > 0 && stock <= 5;
  const rating = Number(product.rating || 5);
  const filledStars = Math.max(0, Math.min(5, Math.round(rating)));

  // Parse benefits and ingredients robustly
  const benefitItems = parseListItems(p.benefits);
  const ingredientItems = parseIngredientItems(p.ingredients);
  const fullDesc = product.description || "";


  return (
    <div className="min-h-screen flex flex-col">
      <SEOHead
        title={product.name}
        description={(product.description || "").slice(0, 160) || `Buy ${product.name} from BF Suma Nairobi. Premium wellness products.`}
      />
      <Header />

      <main className="flex-1 bg-background">
        {/* Breadcrumb */}
        <div className="border-b border-border bg-secondary/30">
          <div className="container mx-auto px-4 lg:px-8 py-3">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Link to="/" className="hover:text-primary transition-colors">Home</Link>
              <span>/</span>
              <Link to="/shop" className="hover:text-primary transition-colors">Shop</Link>
              {product.categories?.name && (
                <>
                  <span>/</span>
                  <Link
                    to={`/shop?category=${product.categories.slug || product.categories.name.toLowerCase().replace(/ /g, '-')}`}
                    className="hover:text-primary transition-colors"
                  >
                    {product.categories.name}
                  </Link>
                </>
              )}
              <span>/</span>
              <span className="text-foreground font-medium line-clamp-1">{product.name}</span>
            </div>
          </div>
        </div>

        <div className={`container mx-auto px-4 lg:px-8 py-8 md:py-12 relative z-10 ${stock > 0 ? "pb-24 lg:pb-12" : ""}`}>
          {/* ── Main Product Section ── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 xl:gap-16 mb-14 md:mb-20">

            {/* LEFT — Image */}
            <div className="space-y-4">
              <div className="relative aspect-square rounded-3xl overflow-hidden bg-white dark:bg-muted/10 border border-border shadow-luxury group flex items-center justify-center p-6">
                <img
                  src={product.image_url || "/placeholder.svg"}
                  alt={product.name}
                  decoding="async"
                  className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-700 ease-out"
                />
                {discountPct && (
                  <div className="absolute top-4 left-4">
                    <span className="px-3 py-1.5 bg-red-500 text-white text-xs sm:text-sm font-bold rounded-full shadow-lg">
                      -{discountPct}% OFF
                    </span>
                  </div>
                )}
                {stock === 0 && (
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                    <span className="text-white text-2xl font-bold">Out of Stock</span>
                  </div>
                )}
              </div>

              {/* Delivery promise — desktop */}
              <div className="hidden lg:grid grid-cols-3 gap-3 text-center">
                {[
                  { icon: Truck, label: "Fast Delivery", sub: "Regional & Countrywide", anim: "animate-truck text-emerald-600" },
                  { icon: ShieldCheck, label: "100% Authentic", sub: "Certified BF Suma", anim: "animate-badge-shimmer text-amber-600" },
                  { icon: RotateCcw, label: "7-Day Returns", sub: "Easy Guarantee", anim: "text-primary" },
                ].map(({ icon: Icon, label, sub, anim }) => (
                  <div key={label} className="bg-card border border-border rounded-2xl p-3.5 flex flex-col items-center gap-1 transition-all duration-300 shadow-sm">
                    <Icon className={`h-5 w-5 ${anim}`} />
                    <span className="text-xs font-bold text-foreground">{label}</span>
                    <span className="text-[10px] text-muted-foreground">{sub}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* RIGHT — Product Info */}
            <div className="space-y-6">

              {/* Category + Name */}
              <div>
                <span className="inline-block px-3 py-1 bg-primary/10 text-primary text-xs font-bold rounded-full mb-3 uppercase tracking-wider">
                  {product.categories?.name}
                </span>
                <h1 className="font-display font-bold text-2xl sm:text-3xl md:text-4xl text-foreground leading-snug mb-3">
                  {product.name}
                </h1>

                {/* Stars + Social proof */}
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="flex items-center gap-0.5">
                    {[...Array(5)].map((_, i) => (
                      <Star key={i} className={`h-4 w-4 sm:h-5 sm:w-5 ${i < filledStars ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30"}`} />
                    ))}
                  </div>
                  <span className="text-sm font-semibold text-foreground">{rating.toFixed(1)}</span>
                  <span className="text-sm text-muted-foreground">
                    {reviewCount > 0 ? `· ${reviewCount} verified reviews` : "· Top Rated Authentic Product"}
                  </span>
                </div>
              </div>

              {/* Pricing */}
              <div className="flex items-baseline gap-4">
                <span className="font-display font-bold text-3xl sm:text-4xl md:text-5xl text-primary leading-none">
                  KSH {price.toLocaleString()}
                </span>
                {comparePrice && comparePrice > price && (
                  <div className="flex flex-col">
                    <span className="text-base sm:text-lg text-muted-foreground line-through leading-none">
                      KSH {comparePrice.toLocaleString()}
                    </span>
                    {savings && (
                      <span className="text-xs sm:text-sm text-emerald-600 font-bold mt-1">
                        Save KSH {savings.toLocaleString()}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Stock Status */}
              {lowStock && (
                <div className="flex items-center gap-2 px-3.5 py-2.5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/40 rounded-xl">
                  <Flame className="h-4 w-4 text-red-500 shrink-0" />
                  <span className="text-xs sm:text-sm font-semibold text-red-600 dark:text-red-400">
                    Only {stock} units left in stock — order today!
                  </span>
                </div>
              )}
              {stock === 0 && (
                <div className="flex items-center gap-2 px-3.5 py-2.5 bg-muted border border-border rounded-xl">
                  <Clock className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span className="text-xs sm:text-sm font-medium text-muted-foreground">Currently out of stock — restocked shortly</span>
                </div>
              )}
              {stock > 5 && (
                <div className="flex items-center gap-2 text-xs sm:text-sm text-emerald-600 dark:text-emerald-400 font-semibold">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>In Stock — Ready for Fast Regional & Countrywide Dispatch</span>
                </div>
              )}

              {/* Description — Under Product Price */}
              <div className="rounded-2xl bg-primary/5 border border-primary/10 px-4 py-4 space-y-1.5">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-primary/70">
                  <Sparkles className="h-3.5 w-3.5" />
                  What It Does
                </span>
                <p className="text-foreground text-base md:text-lg leading-relaxed font-medium">
                  {fullDesc || "Premium quality wellness product from BF Suma."}
                </p>
                {benefitItems.length > 0 && (
                  <p className="text-xs text-muted-foreground pt-0.5">
                    ✓ See full benefits &amp; ingredients below ↓
                  </p>
                )}
              </div>

              {/* Quantity + Add to Cart */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center gap-4">
                  <span className="font-semibold text-sm">Quantity:</span>
                  <div className="flex items-center border border-border rounded-full overflow-hidden bg-card">
                    <Button variant="ghost" size="sm" onClick={() => setQuantity(Math.max(1, quantity - 1))} className="rounded-none px-4 h-10 text-base font-bold">−</Button>
                    <span className="px-4 font-bold text-sm">{quantity}</span>
                    <Button variant="ghost" size="sm" onClick={() => setQuantity(q => q + 1)} className="rounded-none px-4 h-10 text-base font-bold">+</Button>
                  </div>
                </div>

                <div className="flex gap-3">
                  <Button
                    size="lg"
                    className={`flex-1 h-12 text-base font-bold rounded-full transition-all duration-300 ${added
                      ? "bg-emerald-600 hover:bg-emerald-600 text-white"
                      : "gradient-primary hover:shadow-luxury hover:scale-[1.01]"
                      }`}
                    onClick={handleAddToCart}
                    disabled={stock < 1}
                  >
                    <ShoppingCart className="mr-2 h-5 w-5" />
                    {added ? "Added to Cart ✓" : stock > 0 ? `Add to Cart • KSH ${(price * quantity).toLocaleString()}` : "Out of Stock"}
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    variant="outline"
                    aria-label={wishlisted ? "Remove from favorites" : "Save to favorites"}
                    onClick={() => setWishlisted((prev) => !prev)}
                    className={`h-12 w-12 p-0 rounded-full shrink-0 border-border transition-colors ${
                      wishlisted ? "border-red-300 text-red-500 bg-red-50 dark:bg-red-950/30" : "hover:border-red-300 hover:text-red-500"
                    }`}
                  >
                    <Heart className={`h-5 w-5 ${wishlisted ? "fill-red-500 text-red-500" : ""}`} />
                  </Button>
                </div>

                {/* Delivery + Returns row */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 pt-2 text-sm text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <Truck className="h-4 w-4 text-primary shrink-0" />
                    Order today → fast regional delivery
                  </span>
                  <span className="hidden sm:block text-border">|</span>
                  <span className="flex items-center gap-1.5">
                    <RotateCcw className="h-4 w-4 text-primary shrink-0" />
                    7-day returns
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* ── Product Tabs ── */}
          <div className="mb-16 md:mb-24">
            <Tabs defaultValue="benefits" className="w-full">
              <TabsList className="w-full justify-start border-b border-border rounded-none bg-transparent h-auto p-0 gap-6 md:gap-8 overflow-x-auto">
                <TabsTrigger
                  value="benefits"
                  className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-0 pb-3 whitespace-nowrap font-semibold text-base text-muted-foreground data-[state=active]:text-primary transition-colors"
                >
                  Benefits
                </TabsTrigger>

                <TabsTrigger
                  value="ingredients"
                  className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-0 pb-3 whitespace-nowrap font-semibold text-base text-muted-foreground data-[state=active]:text-primary transition-colors"
                >
                  Ingredients
                </TabsTrigger>

                {hasVideo && (
                  <TabsTrigger
                    value="video"
                    className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-0 pb-3 whitespace-nowrap font-semibold text-base text-muted-foreground data-[state=active]:text-primary transition-colors"
                  >
                    Video
                  </TabsTrigger>
                )}

                <TabsTrigger
                  value="reviews"
                  className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-0 pb-3 whitespace-nowrap font-semibold text-base text-muted-foreground data-[state=active]:text-primary transition-colors"
                >
                  Reviews ({reviewCount})
                </TabsTrigger>
              </TabsList>

              {/* TAB 1: BENEFITS */}
              <TabsContent value="benefits" className="mt-8">
                <div className="max-w-3xl space-y-4">
                  {benefitItems.length > 0 ? (
                    <ul className="space-y-2.5">
                      {benefitItems.map((benefit, i) => (
                        <li key={i} className="flex items-start gap-3 rounded-xl hover:bg-primary/5 transition-colors px-2 py-1.5">
                          <span className="mt-0.5 flex-shrink-0 w-5 h-5 rounded-full bg-emerald-500/15 flex items-center justify-center">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          </span>
                          <span className="text-base text-foreground leading-relaxed font-medium">{benefit}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground text-base">
                      {fullDesc || "Premium quality wellness product from BF Suma — backed by science and nature."}
                    </p>
                  )}
                </div>
              </TabsContent>

              {/* TAB 2: INGREDIENTS */}
              <TabsContent value="ingredients" className="mt-8">
                <div className="max-w-3xl space-y-4">
                  {ingredientItems.length > 0 ? (
                    <div className="flex flex-wrap gap-2.5">
                      {ingredientItems.map((ing, i) => (
                        <span
                          key={i}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-medium bg-primary/10 text-primary border border-primary/15 hover:bg-primary/15 transition-colors"
                        >
                          <Leaf className="h-3 w-3 shrink-0" />
                          {ing}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-base">
                      Premium natural ingredients carefully selected for quality and effectiveness.
                    </p>
                  )}
                </div>
              </TabsContent>

              {/* TAB 3: VIDEO */}
              {hasVideo && (
                <TabsContent value="video" className="mt-8">
                  <div className="max-w-3xl space-y-3">
                    <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black shadow-luxury">
                      <iframe
                        src={`https://www.youtube.com/embed/${youtubeVideoId}?rel=0`}
                        title={`${product.name} - Video Demo`}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="absolute inset-0 w-full h-full"
                      />
                    </div>
                    <p className="text-muted-foreground text-sm">
                      Watch how {product.name} works and its key benefits.
                    </p>
                  </div>
                </TabsContent>
              )}

              {/* TAB 4: REVIEWS */}
              <TabsContent value="reviews" className="mt-8">
                <div className="max-w-3xl">
                  {id && <ProductReviews productId={id} />}
                </div>
              </TabsContent>
            </Tabs>
          </div>



          {/* ── Related Products ── */}
          {relatedProducts.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-8">
                <h2 className="font-display font-bold text-2xl md:text-3xl text-foreground">
                  You May Also Like
                </h2>
                <Link to="/shop">
                  <Button variant="outline" className="rounded-full border-primary/30 text-primary hover:bg-primary hover:text-white transition-all">
                    View All <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </Link>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
                {relatedProducts.map((rp) => (
                  <ProductCard
                    key={rp.id}
                    id={rp.id}
                    name={rp.name}
                    price={Number(rp.price)}
                    comparePrice={(rp as ExtendedProduct).compare_price ? Number((rp as ExtendedProduct).compare_price) : undefined}
                    rating={Number(rp.rating) || 5}
                    image={rp.image_url || "/placeholder.svg"}
                    category={rp.categories?.name || ""}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* ── Sticky Mobile Add to Cart ── */}
      {stock > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-50 lg:hidden bg-background/95 backdrop-blur-md border-t border-border shadow-luxury px-4 py-3 safe-area-inset-bottom">
          <div className="flex items-center gap-3 max-w-lg mx-auto">
            <div>
              <p className="font-bold text-primary text-lg leading-none">KSH {price.toLocaleString()}</p>
              {comparePrice && comparePrice > price && (
                <p className="text-xs text-muted-foreground line-through">{comparePrice.toLocaleString()}</p>
              )}
            </div>
            <Button
              className={`flex-1 h-12 rounded-full font-bold text-sm transition-all duration-300 ${added ? "bg-green-500 hover:bg-green-500 text-white" : "gradient-primary"
                }`}
              onClick={handleAddToCart}
            >
              <ShoppingCart className="mr-2 h-4 w-4" />
              {added ? "Added ✓" : "Add to Cart"}
            </Button>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
};

export default ProductDetail;

