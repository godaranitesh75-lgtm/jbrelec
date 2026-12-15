import { Link, useNavigate } from 'react-router-dom';
import { useState, useEffect, type FormEvent } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  CircleCheck,
  FileText,
  Menu,
  MessageCircle,
  Phone,
  Search,
  ShieldCheck,
  X,
  Zap,
  Plus,
  Minus,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { GlobalSearchProvider } from './contexts/GlobalSearchContext.tsx';
import { useGlobalSearch } from './hooks/use-global-search.ts';
import { useAuth } from './hooks/use-auth.ts';
import { CheckoutModal } from './components/CheckoutModal.tsx';

interface Product {
  id: string;
  name: string;
  brand: string;
  category: string;
  model: string;
  specifications: Record<string, unknown> | null;
  price: string;
  stock: number;
  images: string[];
  description: string;
}

interface CartItem {
  productId: string;
  item: string;
  qty: number;
}

function readStoredCart(): CartItem[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem('jbr_cart') ?? '[]');
    if (!Array.isArray(stored)) return [];
    return stored.filter((item): item is CartItem =>
      typeof item === 'object' &&
      item !== null &&
      typeof item.productId === 'string' &&
      typeof item.item === 'string' &&
      Number.isInteger(item.qty) &&
      item.qty > 0
    );
  } catch {
    return [];
  }
}

const whatsappPhone = '916377374179';
const phoneNumber = '6377374179';

const getApiBaseUrl = () => {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '');
  if (configured) return configured.endsWith('/api') ? configured : `${configured}/api`;

  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.local')) {
    return 'http://localhost:4000/api';
  }

  return 'https://jbrelec.onrender.com/api';
};

const API_BASE = getApiBaseUrl();

function AppInner() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const { query, setQuery } = useGlobalSearch();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [quoteName, setQuoteName] = useState('');
  const [quotePhone, setQuotePhone] = useState('');
  const [quoteRequirement, setQuoteRequirement] = useState('');
  const [quoteAddress, setQuoteAddress] = useState('');
  const [quoteShopTime, setQuoteShopTime] = useState('');

  const [cart, setCart] = useState<CartItem[]>(readStoredCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [productDetailOpen, setProductDetailOpen] = useState(false);
  const [dbProducts, setDbProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [deliveryName, setDeliveryName] = useState('');
  const [deliveryPhone, setDeliveryPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryShopTime, setDeliveryShopTime] = useState('');
  const [shopImage, setShopImage] = useState('');
  const [deliveryError, setDeliveryError] = useState('');

  useEffect(() => {
    fetch(`${API_BASE}/products?limit=3000`)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Product request failed (${res.status}).`);
        }
        return res.json();
      })
      .then((data) => {
        if (!Array.isArray(data.products)) {
          throw new Error('The product service returned an invalid response.');
        }
        const mapped: Product[] = data.products.map((p: { id: string; name: string; brand?: { name: string }; category?: { name: string }; sku?: string; description?: string; specifications?: Record<string, unknown> | null; price?: number; salePrice?: number | null; stock?: number; inventory?: { available: number } | null; images?: string[] }) => ({
          id: p.id,
          name: p.name,
          brand: p.brand?.name || '',
          category: p.category?.name || '',
          model: p.sku || '',
          specifications: p.specifications ?? null,
          price: String(p.salePrice ?? p.price ?? ''),
          stock: p.inventory?.available ?? 0,
          images: Array.isArray(p.images) ? p.images : [],
          description: p.description || '',
        }));
        setDbProducts(mapped);
      })
      .catch((err) => {
        console.error('Failed to load products', err);
        setProductsError(err instanceof Error ? err.message : 'Unable to load products.');
      })
      .finally(() => {
        setProductsLoading(false);
      });
  }, []);

  useEffect(() => {
    localStorage.setItem('jbr_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    const modalOpen = cartOpen || checkoutOpen || quoteOpen || productDetailOpen;
    const previousOverflow = document.body.style.overflow;
    if (modalOpen) document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [cartOpen, checkoutOpen, quoteOpen, productDetailOpen]);

  useEffect(() => {
    setSelectedImageIndex(0);
    if (!productDetailOpen || !selectedProduct || selectedProduct.images.length < 2) return;
    const timer = window.setInterval(() => {
      setSelectedImageIndex((index) => (index + 1) % selectedProduct.images.length);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [productDetailOpen, selectedProduct]);

  const totalItems = cart.reduce((sum, c) => sum + c.qty, 0);

  function addToCart(product: Product) {
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === product.id);
      if (product.stock <= (existing?.qty ?? 0)) return prev;
      if (existing) return prev.map((c) => c.productId === product.id ? { ...c, qty: c.qty + 1 } : c);
      return [...prev, { productId: product.id, item: product.name, qty: 1 }];
    });
  }

  function decreaseQty(productId: string) {
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === productId);
      if (!existing) return prev;
      if (existing.qty <= 1) return prev.filter((c) => c.productId !== productId);
      return prev.map((c) => c.productId === productId ? { ...c, qty: c.qty - 1 } : c);
    });
  }

  function removeFromCart(productId: string) {
    setCart((prev) => prev.filter((c) => c.productId !== productId));
  }

  function getQty(productId: string) {
    return cart.find((c) => c.productId === productId)?.qty ?? 0;
  }

  function setQty(productId: string, value: number) {
    const product = dbProducts.find((candidate) => candidate.id === productId);
    const qty = Math.min(product?.stock ?? 0, Math.max(0, Number(value) || 0));
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === productId);
      if (!existing) {
        if (qty <= 0) return prev;
        if (!product) return prev;
        return [...prev, { productId, item: product.name, qty }];
      }
      if (qty <= 0) return prev.filter((c) => c.productId !== productId);
      return prev.map((c) => c.productId === productId ? { ...c, item: product?.name ?? c.item, qty } : c);
    });
  }

  function sendEnquiry() {
    if (!deliveryName.trim() || !deliveryPhone.trim() || !deliveryAddress.trim() || !deliveryShopTime.trim()) {
      setDeliveryError('Please fill all delivery details: name, mobile number, address, and shop opening time.');
      return;
    }
    setDeliveryError('');
    const subject = encodeURIComponent('JBR Electrical — Product Enquiry / Order');
    const body = encodeURIComponent(
      `JBR Electrical — Product Enquiry\n\nItems I am interested in:\n${cart.map((c, idx) => `${idx + 1}. ${c.item}  x${c.qty}`).join('\n')}\n\nDelivery Details:\nName: ${deliveryName || 'N/A'}\nMobile: ${deliveryPhone || 'N/A'}\nAddress: ${deliveryAddress || 'N/A'}\nShop Opening Time: ${deliveryShopTime || 'N/A'}\n\nPlease share availability and pricing.`
    );
    window.open(`mailto:jabraram8015@gmail.com?subject=${subject}&body=${body}`);
  }

  async function whatsappEnquiry() {
    if (!deliveryName.trim() || !deliveryPhone.trim() || !deliveryAddress.trim() || !deliveryShopTime.trim()) {
      setDeliveryError('Please fill all delivery details: name, mobile number, address, and shop opening time.');
      return;
    }
    setDeliveryError('');
    const totalItems = cart.reduce((sum, c) => sum + c.qty, 0);
    const text = encodeURIComponent(
      `Hello JBR Electrical,\n\nI have placed an order request with ${cart.length} items (${totalItems} units).\n\nDelivery Details:\nName: ${deliveryName}\nMobile: ${deliveryPhone}\nAddress: ${deliveryAddress}\nShop Opening Time: ${deliveryShopTime}\n\nI will call to confirm this order.`
    );
    const { generateOrderPdf } = await import('./utils/pdfGenerator.ts');
    const file = generateOrderPdf(cart, {
      name: deliveryName,
      phone: deliveryPhone,
      address: deliveryAddress,
      shopTime: deliveryShopTime,
      shopImage,
    });
    const downloadUrl = URL.createObjectURL(file);
    const downloadLink = document.createElement('a');
    downloadLink.href = downloadUrl;
    downloadLink.download = file.name;
    document.body.appendChild(downloadLink);
    downloadLink.click();
    downloadLink.remove();
    URL.revokeObjectURL(downloadUrl);

    window.location.assign(`https://wa.me/916377374179?text=${text}`);
  }

  function openProductDetail(product: Product) {
    setSelectedProduct(product);
    setSelectedImageIndex(0);
    setProductDetailOpen(true);
  }

  function closeProductDetail() {
    setProductDetailOpen(false);
    setSelectedProduct(null);
  }

  const navItems = [
    { label: 'Products', to: '/' },
    { label: 'Blog', to: '/blog' },
    { label: 'About', to: '/about' },
    { label: 'Brands', to: '/brands' },
    { label: 'Services', to: '/services' },
    { label: 'Contact', to: '/contact' },
  ];

  const electricalHeroArt = {
    wires: 'https://images.unsplash.com/photo-1590500246978-5cd7d6f8a17f?auto=format&fit=crop&w=1400&q=80',
    switches: 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=1400&q=80',
    lighting: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1400&q=80',
    stock: 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=1400&q=80',
  } as const;

  const heroFallbackArt = electricalHeroArt.stock;
  const productFallbackArt = electricalHeroArt.switches;

  const heroSlides = [
    {
      eyebrow: 'Electrical essentials',
      title: 'Wires, switches, bulbs, sockets and more for every electrical need.',
      subtitle: 'Trusted electrical shop for wiring accessories, modular products, lighting solutions, protection devices, and everyday hardware for homes and projects.',
      primaryCta: 'Shop electrical items',
      secondaryCta: 'Get a quote',
      image: electricalHeroArt.wires,
      badge: 'Wiring & accessories',
    },
    {
      eyebrow: 'Reliable power supply',
      title: 'High-quality switches, sockets, pins and control solutions.',
      subtitle: 'Built for safe installations and daily performance, with dependable components for homes, offices, shops, and industrial setups.',
      primaryCta: 'Browse products',
      secondaryCta: 'Talk to JBR',
      image: electricalHeroArt.switches,
      badge: 'Switches & sockets',
    },
    {
      eyebrow: 'Lighting & protection',
      title: 'Bulbs, fittings, MCBs and safety gear for dependable performance.',
      subtitle: 'Find the right lighting, protection devices, and wiring essentials that help every setup run safely and efficiently.',
      primaryCta: 'Explore catalogue',
      secondaryCta: 'Enquire now',
      image: electricalHeroArt.lighting,
      badge: 'Lighting & safety',
    },
    {
      eyebrow: 'Built for real work',
      title: 'Your electrical shop for bulk, repair and project-ready supplies.',
      subtitle: 'From cable rolls to pin sockets and installation essentials, JBR supports every electrical requirement with practical stock and trusted service.',
      primaryCta: 'View categories',
      secondaryCta: 'Request stock list',
      image: electricalHeroArt.stock,
      badge: 'Project-ready stock',
    },
  ];

  const resolveImage = (image?: string) => image && image.trim() ? image : heroFallbackArt;

  const [activeHeroIndex, setActiveHeroIndex] = useState(0);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setActiveHeroIndex((prev) => (prev + 1) % heroSlides.length);
    }, 5000);

    return () => window.clearInterval(interval);
  }, [heroSlides.length]);

  const openQuoteModal = () => {
    setSubmitted(false);
    setQuoteName('');
    setQuotePhone('');
    setQuoteRequirement('');
    setQuoteAddress('');
    setQuoteShopTime('');
    setQuoteOpen(true);
  };

  const submitQuote = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const subject = encodeURIComponent('JBR Electrical — New Quote Enquiry');
    const body = encodeURIComponent(
      `JBR Electrical Enquiry\n\nName: ${quoteName || 'N/A'}\nPhone: ${quotePhone || 'N/A'}\nDelivery Address: ${quoteAddress || 'N/A'}\nShop Opening Time: ${quoteShopTime || 'N/A'}\nRequirement: ${quoteRequirement || 'N/A'}`
    );

    window.location.href = `mailto:jabraram8015@gmail.com?subject=${subject}&body=${body}`;
    setSubmitted(true);
  };

  return (
    <div className="site-shell">
      {/* Admin redirect banner - shown when an admin is browsing the public site */}
      {user && (user.role === 'ADMIN' || user.role === 'STAFF') && (
        <div style={{
          background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
          color: '#1c1917',
          padding: '14px 5.5%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          fontWeight: 600,
          fontSize: 13,
          borderBottom: '2px solid rgba(0,0,0,.1)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShieldCheck size={18} />
            <span>You are logged in as <strong>Administrator</strong>.</span>
          </div>
          <Link
            to="/admin"
            style={{
              background: 'rgba(0,0,0,.15)',
              color: '#1c1917',
              padding: '8px 16px',
              borderRadius: 6,
              fontSize: 12,
              fontWeight: 800,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              border: '1px solid rgba(0,0,0,.1)',
            }}
          >
            Go to Admin Dashboard →
          </Link>
        </div>
      )}
      
      <div style={{ background: 'var(--navy)', color: 'white', textAlign: 'center', padding: '10px 18px', fontSize: 13, lineHeight: 1.5 }}>
        <strong>🚀 Full version launching 1st November 2026.</strong> For any inquiry, contact us on <a href="tel:6377374179" style={{ color: '#fbbf24', textDecoration: 'underline' }}>6377374179</a> or <a href="https://wa.me/916377374179" target="_blank" rel="noreferrer" style={{ color: '#fbbf24', textDecoration: 'underline' }}>WhatsApp</a>.
      </div>
      <div className="announcement"><span><Zap size={13} fill="currentColor" /> Quality electrical products <i /> Reliable service <i /> Easy enquiry</span><span className="announcement-location">JBR Electrical, Syed Jung Ln, Troop Bazaar, Koti, Hyderabad, Telangana 500001</span></div>
      <header className="site-header">
        <a className="brand" href="#top" aria-label="JBR Electrical home">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontFamily: "'Manrope', sans-serif" }}>
            <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--navy)', letterSpacing: '-.05em' }}>
              JBR <span style={{ color: 'var(--orange)' }}>ELECTRICAL</span>
            </div>
          </div>
        </a>
        <nav className={menuOpen ? 'main-nav is-open' : 'main-nav'} aria-label="Primary navigation">
          {navItems.map((item) => (
            <Link key={item.label} to={item.to} onClick={() => setMenuOpen(false)}>{item.label}</Link>
          ))}
        </nav>
        <div className="header-actions">
          <a className="whatsapp-link" href="https://wa.me/916377374179" target="_blank" rel="noreferrer"><MessageCircle size={17} /> WhatsApp</a>
          <Link className="button button-orange small" to="/quote">Get a quote <ArrowRight size={16} /></Link>
        </div>
        <button className="mobile-menu" aria-label="Open menu" onClick={() => setMenuOpen((open) => !open)}>{menuOpen ? <X /> : <Menu />}</button>
      </header>

      <main id="top">
        <section className="hero section-grid">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-line" /> {heroSlides[activeHeroIndex].eyebrow} <span className="eyebrow-dot" /></div>
            <h1>{heroSlides[activeHeroIndex].title}</h1>
            <p className="hero-lede">{heroSlides[activeHeroIndex].subtitle}</p>
            <div className="hero-actions">
              <Link className="button button-orange" to="/">{heroSlides[activeHeroIndex].primaryCta}</Link>
              <Link className="button button-outline" to="/quote">{heroSlides[activeHeroIndex].secondaryCta}</Link>
            </div>
            <div className="hero-note"><BadgeCheck size={18} /> <span>Product availability and pricing may vary. <strong>Ask JBR for current details.</strong></span></div>
          </div>

          <div className="hero-visual">
            <div className="hero-grid-pattern" />
            <div className="hero-carousel-shell">
              <div
                className="hero-carousel-track"
                style={{ transform: `translateX(-${activeHeroIndex * 100}%)` }}
              >
                {heroSlides.map((slide) => (
                  <div className="hero-slide" key={slide.title}>
                    <div className="hero-slide-glow" />
                    <img
                      src={resolveImage(slide.image)}
                      alt={slide.title}
                      onError={(event) => {
                        event.currentTarget.src = heroFallbackArt;
                      }}
                    />
                    <div className="hero-slide-badge">{slide.badge}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="hero-carousel-controls" aria-label="Hero slide controls">
              <button
                type="button"
                className="hero-arrow"
                onClick={() => setActiveHeroIndex((prev) => (prev - 1 + heroSlides.length) % heroSlides.length)}
                aria-label="Previous slide"
              >
                ←
              </button>
              <div className="hero-dots" aria-label="Slide indicators">
                {heroSlides.map((slide, index) => (
                  <button
                    key={`${slide.title}-${index}`}
                    type="button"
                    className={index === activeHeroIndex ? 'dot active' : 'dot'}
                    onClick={() => setActiveHeroIndex(index)}
                    aria-label={`Show slide ${index + 1}`}
                  />
                ))}
              </div>
              <button
                type="button"
                className="hero-arrow"
                onClick={() => setActiveHeroIndex((prev) => (prev + 1) % heroSlides.length)}
                aria-label="Next slide"
              >
                →
              </button>
            </div>

            <div className="hero-product-card"><div className="product-card-icon"><ShieldCheck size={20} /></div><div><strong>Built for real work</strong><span>Products selected for everyday reliability</span></div></div>
            <div className="hero-stamp"><span>JBR</span><small>Electrical<br />partner</small></div>
          </div>
        </section>

        {/* ALL PRODUCTS SECTION */}
        <section className="products-section">
          <div style={{ maxWidth: 1200, margin: '0 auto' }}>
            <div style={{ textAlign: 'center', marginBottom: 40 }}>
              <div className="section-eyebrow"><span className="section-eyebrow-line" /> ALL PRODUCTS</div>
              <h2 className="section-heading" style={{ textAlign: 'center', display: 'block' }}>Complete product list</h2>
              <p className="section-subtitle">
                All items across every category. Add to cart and send us an enquiry in one click.
              </p>
            </div>
            <div className="products-search" style={{ marginBottom: 24 }}>
              <div style={{ position: 'relative', maxWidth: 480, margin: '0 auto' }}>
                <input
                  type="search"
                  placeholder="Search products..."
                  aria-label="Search products"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  style={{
                    width: '100%',
                    padding: '12px 16px 12px 40px',
                    borderRadius: 8,
                    border: '1.5px solid #e2eaed',
                    background: 'white',
                    fontSize: 14,
                    color: 'var(--navy)',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
                <Search size={18} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#8a9aa5', pointerEvents: 'none' }} />
              </div>
            </div>
            {productsLoading && <p className="empty-state-text">Loading products…</p>}
            {productsError && <p className="empty-state-text" role="alert">Products could not be loaded: {productsError}</p>}
            {!productsLoading && !productsError && dbProducts.length === 0 && (
              <p className="empty-state-text">No products are currently available.</p>
            )}
            <div className="products-grid">
              {dbProducts
                .filter((product) => {
                  if (!query.trim()) return true;
                  const q = query.toLowerCase();
                  return (
                    product.name.toLowerCase().includes(q) ||
                    (product.description && product.description.toLowerCase().includes(q)) ||
                    (product.brand && product.brand.toLowerCase().includes(q)) ||
                    (product.model && product.model.toLowerCase().includes(q))
                  );
                })
                .map((product) => {
                const qty = getQty(product.id);
                const inCart = qty > 0;
                return (
                  <div
                    key={product.id}
                    onClick={() => openProductDetail(product)}
                    className={`product-card ${inCart ? 'product-card--active' : ''}`}
                  >
                    {product.images && product.images.length > 0 ? (
                      <div className="product-card-image">
                        <img
                          src={resolveImage(product.images[0])}
                          alt={product.name}
                          onError={(event) => {
                            event.currentTarget.src = productFallbackArt;
                          }}
                        />
                      </div>
                    ) : (
                      <div className="product-card-image">
                        <img
                          src={productFallbackArt}
                          alt={product.name}
                          onError={(event) => {
                            event.currentTarget.src = productFallbackArt;
                          }}
                        />
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                      <span className="product-card-name" style={{ flex: 1 }}>
                        {product.name}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                        <button
                          onClick={(e) => { e.stopPropagation(); decreaseQty(product.id); }}
                          disabled={qty === 0}
                          className="qty-button minus"
                          style={{ opacity: qty === 0 ? 0.4 : 1 }}
                        >
                          <Minus size={11} />
                        </button>
                        <input
                          key={`${product.id}-${product.name}-${qty}`}
                          className="qty-value"
                          type="text"
                          inputMode="numeric"
                          defaultValue={qty}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            const val = e.target.value.replace(/[^0-9]/g, '');
                            e.currentTarget.value = val;
                          }}
                          onBlur={(e) => {
                            const val = parseInt(e.currentTarget.value) || 0;
                            setQty(product.id, val);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              const val = parseInt((e.target as HTMLInputElement).value) || 0;
                              setQty(product.id, val);
                              (e.target as HTMLInputElement).blur();
                            }
                          }}
                          style={{ width: 28, textAlign: 'center', border: 'none', background: 'transparent', fontSize: 14, fontWeight: 800, color: 'var(--navy)', padding: 0 }}
                        />
                        <button
                          onClick={(e) => { e.stopPropagation(); addToCart(product); }}
                          disabled={product.stock <= qty}
                          aria-label={product.stock <= 0 ? 'Out of stock' : 'Add one to cart'}
                          className="qty-button plus"
                        >
                          <Plus size={11} />
                        </button>
                      </div>
                    </div>
                    <div className="product-card-meta">
                      {product.description && <span>{product.description}</span>}
                      {product.price && <span className="product-card-price">Price: ₹{product.price}</span>}
                      <span>{product.stock > 0 ? `${product.stock} in stock` : 'Out of stock'}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* SHOPPING CART MODAL */}
      {cartOpen && (
        <div className="modal-backdrop modal-backdrop--scrollable" onClick={() => setCartOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Shopping Cart ({cart.length} items)</h2>
              <button onClick={() => setCartOpen(false)} className="modal-close">✕</button>
            </div>

            {cart.length === 0 ? (
              <p style={{ color: '#6b7f8c', fontSize: 14, textAlign: 'center', padding: '20px 0' }}>No items added yet. Browse categories and click + to add items.</p>
            ) : (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
                  {cart.map(({ productId, item, qty }) => (
                    <div key={productId} className="cart-item">
                      <span className="cart-item-name">{item}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <button onClick={() => decreaseQty(productId)} className="qty-button minus"><Minus size={13} /></button>
                        <input
                          key={`${productId}-${qty}`}
                          className="qty-value"
                          type="text"
                          inputMode="numeric"
                          defaultValue={qty}
                          onChange={(e) => {
                            const val = e.target.value.replace(/[^0-9]/g, '');
                            e.currentTarget.value = val;
                          }}
                          onBlur={(e) => {
                            const val = parseInt(e.currentTarget.value) || 0;
                            setQty(productId, val);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              const val = parseInt((e.target as HTMLInputElement).value) || 0;
                              setQty(productId, val);
                              (e.target as HTMLInputElement).blur();
                            }
                          }}
                          style={{ width: 28, textAlign: 'center', border: 'none', background: 'transparent', fontSize: 14, fontWeight: 800, color: 'var(--navy)', padding: 0 }}
                        />
                        <button onClick={() => { const product = dbProducts.find((candidate) => candidate.id === productId); if (product) addToCart(product); }} className="qty-button plus"><Plus size={13} /></button>
                        <button onClick={() => removeFromCart(productId)} style={{ height: 28, padding: '0 10px', borderRadius: 6, border: 'none', background: '#e11d48', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, color: 'white', fontSize: 11, fontWeight: 700, marginLeft: 4 }}><Trash2 size={12} /> Delete</button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="cart-summary">
                  <span>Total items</span>
                  <span>{cart.length} product{cart.length > 1 ? 's' : ''} · {totalItems} unit{totalItems > 1 ? 's' : ''}</span>
                </div>

                <div style={{ display: 'grid', gap: 12, marginBottom: 20 }}>
                  <label style={{ fontSize: 11, fontWeight: 700, color: '#344054', textTransform: 'uppercase', letterSpacing: '.12em' }}>Delivery Details</label>
                  <input value={deliveryName} onChange={(e) => setDeliveryName(e.target.value)} placeholder="Full name *" required style={{ padding: '13px 16px', border: '1.5px solid #e2eaed', borderRadius: 12, background: '#f8fbfc', fontSize: 14, color: 'var(--ink)', outline: 'none', boxSizing: 'border-box', width: '100%' }} />
                  <input value={deliveryPhone} onChange={(e) => setDeliveryPhone(e.target.value)} placeholder="Mobile number *" type="tel" required style={{ padding: '13px 16px', border: '1.5px solid #e2eaed', borderRadius: 12, background: '#f8fbfc', fontSize: 14, color: 'var(--ink)', outline: 'none', boxSizing: 'border-box', width: '100%' }} />
                  <textarea value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} placeholder="Delivery address *" required rows={3} style={{ padding: '13px 16px', border: '1.5px solid #e2eaed', borderRadius: 12, background: '#f8fbfc', fontSize: 14, color: 'var(--ink)', outline: 'none', boxSizing: 'border-box', width: '100%', resize: 'vertical' }} />
                  <input value={deliveryShopTime} onChange={(e) => setDeliveryShopTime(e.target.value)} placeholder="Shop opening time *" required style={{ padding: '13px 16px', border: '1.5px solid #e2eaed', borderRadius: 12, background: '#f8fbfc', fontSize: 14, color: 'var(--ink)', outline: 'none', boxSizing: 'border-box', width: '100%' }} />
                  <label className="shop-image-upload">
                    <span>Shop card or banner <small>(optional)</small></span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={async (event) => {
                        const file = event.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => setShopImage(String(reader.result));
                        reader.readAsDataURL(file);
                      }}
                    />
                    {shopImage && <img src={shopImage} alt="Selected shop card or banner" />}
                  </label>
                  {deliveryError && <p style={{ color: '#e11d48', fontSize: 12, margin: 0 }}>{deliveryError}</p>}
                </div>

                <div className="cart-actions">
                  <p className="whatsapp-pdf-note"><span style={{ color: 'orange' }}>NOTE: </span>Please attach the downloaded PDF on WhatsApp. PDF file will download automatically. </p>
                  <button onClick={() => { setCartOpen(false); setCheckoutOpen(true); }} className="button button-orange" disabled={cart.length === 0}>
                    <ShoppingCart size={15} /> Place Order
                  </button>
                  <button onClick={whatsappEnquiry} className="button button-navy">
                    <MessageCircle size={15} /> Send order request on WhatsApp
                  </button>
                  <button onClick={sendEnquiry} className="button button-orange">
                    <ArrowRight size={15} /> Send via Email
                  </button>
                  <button onClick={() => setCart([])} style={{ marginTop: 8, background: 'none', border: 'none', color: '#e11d48', fontSize: 12, fontWeight: 700, cursor: 'pointer', width: '100%', textAlign: 'center' }}>
                    Clear all items
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {checkoutOpen && (
        <CheckoutModal
          isCustomer={user?.role === 'CUSTOMER'}
          items={cart.map(({ productId, item, qty }) => {
            const product = dbProducts.find((candidate) => candidate.id === productId);
            const unitPrice = product ? Number(product.price) : NaN;
            return {
              productId,
              name: item,
              quantity: qty,
              unitPrice: Number.isFinite(unitPrice) ? unitPrice : null,
            };
          })}
          onClose={() => setCheckoutOpen(false)}
          onOrderPlaced={(orderId) => {
            setCart([]);
            localStorage.removeItem('jbr_cart');
            setCheckoutOpen(false);
            navigate(`/account/orders/${orderId}`);
          }}
        />
      )}

      {/* PRODUCT DETAIL MODAL */}
      {productDetailOpen && selectedProduct && (
        <div className="modal-backdrop" onClick={closeProductDetail}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520, padding: 0, overflow: 'hidden' }}>
            {selectedProduct.images && selectedProduct.images.length > 0 ? (
              <div style={{ width: '100%', background: '#f4f8f6' }}>
                <img
                  src={resolveImage(selectedProduct.images[selectedImageIndex])}
                  alt={`${selectedProduct.name} image ${selectedImageIndex + 1}`}
                  onError={(event) => {
                    event.currentTarget.src = productFallbackArt;
                  }}
                  style={{ width: '100%', height: 'auto', display: 'block' }}
                />
                {selectedProduct.images.length > 1 && (
                  <div className="product-carousel-dots" aria-label="Product images">
                    {selectedProduct.images.map((image, index) => (
                      <button key={`${image}-${index}`} type="button" className={index === selectedImageIndex ? 'active' : ''} onClick={() => setSelectedImageIndex(index)} aria-label={`Show image ${index + 1}`} />
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ width: '100%', background: '#f4f8f6' }}>
                <img
                  src={productFallbackArt}
                  alt={`${selectedProduct.name} product illustration`}
                  style={{ width: '100%', height: 'auto', display: 'block' }}
                />
              </div>
            )}

            <div style={{ padding: '18px 20px 20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                <div>
                  <h2 style={{ fontFamily: "'Manrope', sans-serif", fontSize: 18, color: 'var(--navy)', margin: '0 0 6px', letterSpacing: '-.02em' }}>{selectedProduct.name}</h2>
                  <p style={{ margin: 0, color: '#6b7f8c', fontSize: 12 }}>{selectedProduct.description || ''}</p>
                </div>
                <button onClick={closeProductDetail} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: '#6b7f8c', padding: 0, lineHeight: 1 }}>✕</button>
              </div>

              <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
                {selectedProduct.price && <span style={{ background: '#fef3c7', padding: '4px 10px', borderRadius: 6, fontWeight: 700, color: '#92400e', fontSize: 12 }}>₹{selectedProduct.price}</span>}
                {selectedProduct.brand && <span>Brand: {selectedProduct.brand}</span>}
                {selectedProduct.category && <span>Category: {selectedProduct.category}</span>}
                {selectedProduct.model && <span>SKU: {selectedProduct.model}</span>}
                <span>{selectedProduct.stock > 0 ? `${selectedProduct.stock} in stock` : 'Out of stock'}</span>
              </div>

              {selectedProduct.specifications && Object.keys(selectedProduct.specifications).length > 0 && (
                <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 12px', margin: '16px 0 0', fontSize: 12 }}>
                  {Object.entries(selectedProduct.specifications).map(([key, value]) => (
                    <div key={key} style={{ display: 'contents' }}>
                      <dt style={{ color: '#6b7f8c', fontWeight: 700 }}>{key}</dt>
                      <dd style={{ margin: 0, color: 'var(--navy)' }}>
                        {typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
                          ? String(value)
                          : JSON.stringify(value)}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}

              <div style={{ marginTop: 18, display: 'flex', gap: 10 }}>
                <button onClick={() => { addToCart(selectedProduct); closeProductDetail(); }} className="button button-navy" style={{ flex: 1, justifyContent: 'center' }} disabled={selectedProduct.stock <= getQty(selectedProduct.id)}>
                  <ShoppingCart size={15} /> Add to Cart
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FLOATING CART BUTTON */}
      {cart.length > 0 && !cartOpen && (
        <button
          onClick={() => setCartOpen(true)}
          className="floating-cart"
        >
          <ShoppingCart size={16} />
          {cart.length} product{cart.length > 1 ? 's' : ''} · {totalItems} unit{totalItems > 1 ? 's' : ''}
        </button>
      )}

      <footer className="footer"><div className="footer-main"><div><div style={{ fontSize: 20, fontWeight: 900, color: 'white', letterSpacing: '-.05em', marginBottom: 16, fontFamily: "'Manrope', sans-serif" }}>JBR <span style={{ color: 'var(--orange)' }}>ELECTRICAL</span></div><p>Reliable electrical products and support for homes, businesses, electricians and projects.</p></div><div className="footer-col"><span>Explore</span><Link to="/about">About JBR</Link><Link to="/">Products</Link><Link to="/services">Why JBR</Link></div><div className="footer-col"><span>Need help?</span><Link to="/quote">Request a quote</Link><a href="https://wa.me/916377374179" target="_blank" rel="noreferrer">WhatsApp JBR</a><Link to="/contact">Contact us</Link></div><div className="footer-col"><span>Head office</span><strong>JBR Electrical</strong><small>Syed Jung Ln, Troop Bazaar, Koti, Hyderabad, Telangana 500001</small></div></div><div className="footer-bottom">
        <span>© JBR Electrical. All rights reserved.</span>
        <span>
          Built by{' '}
          <a href="https://www.linkedin.com/in/vijay----ramdev/" target="_blank" rel="noreferrer" style={{ color: '#d9e6f4', textDecoration: 'underline' }}>@vijay----ramdev</a>
          {' '}&amp;{' '}
          <a href="https://www.linkedin.com/in/nitesh-godara-4473b037a" target="_blank" rel="noreferrer" style={{ color: '#d9e6f4', textDecoration: 'underline' }}>Nitesh Godara</a>
        </span>
        <div className="footer-small-note">
          Need delivery status updates? Contact us on WhatsApp.
          <Link className="footer-admin-link" to="/admin" aria-label="Staff portal">Staff</Link>
        </div>
      </div></footer>

      <div className="mobile-bar"><a href={`tel:${phoneNumber}`}><PhoneIcon /> Call</a><a href={`https://wa.me/${whatsappPhone}`} target="_blank" rel="noreferrer"><MessageCircle size={18} /> WhatsApp</a><button onClick={openQuoteModal}><FileText size={18} /> Get quote</button></div>
      {quoteOpen && <div className="modal-backdrop modal-backdrop--scrollable" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) setQuoteOpen(false); }}><div className="quote-modal" role="dialog" aria-modal="true" aria-labelledby="quote-title"><button className="modal-close" onClick={() => setQuoteOpen(false)} aria-label="Close"><X size={20} /></button>{submitted ? <div className="success-state"><div className="success-icon"><CircleCheck size={28} /></div><h2>Requirement received.</h2><p>Thank you. JBR will review your request and get back to you with the next step.</p><button className="button button-navy" onClick={() => { setQuoteOpen(false); setSubmitted(false); }}>Done</button></div> : <><div className="section-kicker">QUICK ENQUIRY</div><h2 id="quote-title">Tell us what you need.</h2><p className="modal-subtitle">Share a few details and JBR will help you move forward.</p><form className="quote-form" onSubmit={submitQuote}>
                <label>Name<input required value={quoteName} onChange={(event) => setQuoteName(event.target.value)} placeholder="Your name" /></label>
                <label>Phone number<input required type="tel" value={quotePhone} onChange={(event) => setQuotePhone(event.target.value)} placeholder="Your phone number" /></label>
                <label>Delivery address<textarea required value={quoteAddress} onChange={(event) => setQuoteAddress(event.target.value)} placeholder="Full delivery address" rows={3} /></label>
                <label>Shop opening time<input value={quoteShopTime} onChange={(event) => setQuoteShopTime(event.target.value)} placeholder="e.g. 9:00 AM - 8:00 PM" /></label>
            <label>Description<textarea required value={quoteRequirement} onChange={(event) => setQuoteRequirement(event.target.value)} placeholder="Describe the products or work you need" rows={4} /></label>
                <button className="button button-orange" type="submit">Get my quotation <ArrowRight size={17} /></button>
              </form></>}</div></div>}
    </div>
  );
}

function PhoneIcon() { return <Phone size={18} />; }

export default function App() {
  return (
    <GlobalSearchProvider>
      <AppInner />
    </GlobalSearchProvider>
  );
}
