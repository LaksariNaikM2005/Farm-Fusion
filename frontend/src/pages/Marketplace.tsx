import React, { useState, useEffect } from "react";
import Navbar from "../components/Navbar";
import axios from "axios";

interface Product {
  _id: string;
  name: string;
  description: string;
  priceCents: number;
  stock: number;
  unit: string;
  categories: string[];
  imageUrl?: string;
  sellerId?: { fullName: string; email: string };
}

interface CartItem {
  product: Product;
  quantity: number;
}

const Marketplace: React.FC = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [orders, setOrders] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<"catalog" | "orders">("catalog");
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);

  const fetchProducts = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("token");
      const params: any = {};
      if (categoryFilter !== "ALL") params.category = categoryFilter;
      if (searchQuery) params.search = searchQuery;

      const res = await axios.get("http://localhost:4000/api/v1/marketplace/products", {
        headers: { Authorization: `Bearer ${token}` },
        params,
      });

      if (res.data?.success) {
        setProducts(res.data.data.products || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchOrders = async () => {
    try {
      const token = localStorage.getItem("token");
      const res = await axios.get("http://localhost:4000/api/v1/marketplace/orders", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.data?.success) {
        setOrders(res.data.data.orders || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, [categoryFilter]);

  useEffect(() => {
    if (activeTab === "orders") {
      fetchOrders();
    }
  }, [activeTab]);

  const addToCart = (product: Product) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.product._id === product._id);
      if (existing) {
        if (existing.quantity >= product.stock) return prev;
        return prev.map((item) =>
          item.product._id === product._id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    setIsCartOpen(true);
  };

  const updateQuantity = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product._id === productId) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: Math.min(newQty, item.product.stock) } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const totalCents = cart.reduce((sum, item) => sum + item.product.priceCents * item.quantity, 0);

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    try {
      setCheckingOut(true);
      setCheckoutNotice(null);
      const token = localStorage.getItem("token");

      const items = cart.map((c) => ({
        productId: c.product._id,
        quantity: c.quantity,
      }));

      const res = await axios.post(
        "http://localhost:4000/api/v1/marketplace/orders",
        {
          items,
          shippingAddress: {
            street: "Plot #44, Agro-Corridor",
            city: "Mandya",
            state: "Karnataka",
            postalCode: "571401",
            country: "India",
          },
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data?.success) {
        setCart([]);
        setIsCartOpen(false);
        setCheckoutNotice(`🎉 Order #${res.data.data.order._id.substring(0, 8)} placed successfully! Total: $${(res.data.data.order.totalCents / 100).toFixed(2)}`);
        fetchProducts();
        setActiveTab("orders");
      }
    } catch (err: any) {
      setCheckoutNotice(`❌ Checkout failed: ${err.response?.data?.error?.message || err.message}`);
    } finally {
      setCheckingOut(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <span>🛒</span> Agricultural Inputs & Produce Marketplace
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Verified high-germination seeds, certified bio-fertilizers, and farm inputs.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setActiveTab(activeTab === "catalog" ? "orders" : "catalog")}
              className="px-4 py-2 text-sm font-medium border border-gray-300 rounded-lg bg-white hover:bg-gray-50 text-gray-700 shadow-sm"
            >
              {activeTab === "catalog" ? "📦 View My Orders" : "🛍️ Browse Catalog"}
            </button>

            <button
              onClick={() => setIsCartOpen(true)}
              className="relative px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm flex items-center gap-2"
            >
              <span>🛒 Cart</span>
              {cart.length > 0 && (
                <span className="bg-amber-400 text-gray-900 text-xs px-2 py-0.5 rounded-full font-bold">
                  {cart.reduce((a, b) => a + b.quantity, 0)}
                </span>
              )}
            </button>
          </div>
        </div>

        {checkoutNotice && (
          <div className="mb-6 p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center justify-between">
            <span>{checkoutNotice}</span>
            <button onClick={() => setCheckoutNotice(null)} className="text-emerald-600 font-bold">✕</button>
          </div>
        )}

        {activeTab === "catalog" ? (
          <div>
            {/* Filter Bar */}
            <div className="flex flex-col md:flex-row items-center justify-between gap-4 bg-white p-4 rounded-xl border border-gray-200 shadow-sm mb-6">
              <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-2 md:pb-0">
                {["ALL", "SEEDS", "FERTILIZER", "PESTICIDES", "TOOLS", "IRRIGATION"].map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      categoryFilter === cat
                        ? "bg-emerald-700 text-white shadow-sm"
                        : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="w-full md:w-72 flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Search products..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && fetchProducts()}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  onClick={fetchProducts}
                  className="px-3 py-2 text-xs bg-emerald-600 text-white rounded-lg font-medium hover:bg-emerald-700"
                >
                  Search
                </button>
              </div>
            </div>

            {/* Catalog Grid */}
            {loading ? (
              <div className="text-center py-20 text-gray-400">Loading catalog...</div>
            ) : products.length === 0 ? (
              <div className="text-center py-20 bg-white rounded-xl border border-dashed border-gray-300">
                <span className="text-4xl">🌾</span>
                <p className="mt-3 text-sm text-gray-500">No products found matching criteria.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {products.map((p) => (
                  <div
                    key={p._id}
                    className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col"
                  >
                    <div className="h-44 bg-slate-100 flex items-center justify-center text-4xl">
                      {p.imageUrl ? (
                        <img src={p.imageUrl} alt={p.name} className="w-full h-full object-cover" />
                      ) : (
                        <span>🌱</span>
                      )}
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700 mb-1">
                          <span>{p.categories?.[0] || "GENERAL"}</span>
                          <span className={p.stock > 0 ? "text-emerald-600" : "text-rose-500"}>
                            {p.stock > 0 ? `${p.stock} in stock` : "Out of stock"}
                          </span>
                        </div>
                        <h3 className="font-bold text-gray-900 text-sm">{p.name}</h3>
                        <p className="text-xs text-gray-500 mt-1 line-clamp-2">{p.description}</p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between">
                        <div>
                          <span className="text-lg font-extrabold text-gray-900">
                            ${(p.priceCents / 100).toFixed(2)}
                          </span>
                          <span className="text-xs text-gray-400"> / {p.unit || "unit"}</span>
                        </div>

                        <button
                          onClick={() => addToCart(p)}
                          disabled={p.stock <= 0}
                          className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:bg-gray-200 disabled:text-gray-400 transition-colors"
                        >
                          Add to Cart
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* Orders Tab */
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 bg-gray-50">
              <h2 className="font-bold text-gray-800 text-sm">Your Order History</h2>
            </div>
            {orders.length === 0 ? (
              <div className="p-12 text-center text-gray-400 text-sm">No orders placed yet.</div>
            ) : (
              <div className="divide-y divide-gray-100">
                {orders.map((ord) => (
                  <div key={ord._id} className="p-6 flex flex-col md:flex-row justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs font-bold text-emerald-800">
                          #{ord._id.substring(0, 8)}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          {ord.status}
                        </span>
                        <span className="text-xs text-gray-400">
                          {new Date(ord.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <div className="mt-2 text-xs text-gray-600">
                        {ord.items?.map((item: any, idx: number) => (
                          <span key={idx} className="mr-3">
                            {item.quantity}x {item.productName || item.productId?.name || "Item"}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-base font-bold text-gray-900">
                        ${(ord.totalCents / 100).toFixed(2)}
                      </span>
                      <div className="text-[11px] text-gray-400 mt-1">Payment: {ord.paymentStatus || "PENDING"}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Cart Drawer */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 flex justify-end">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
            <div className="p-4 border-b border-gray-200 flex items-center justify-between bg-emerald-900 text-white">
              <h2 className="font-bold text-sm flex items-center gap-2">
                <span>🛒</span> Your Shopping Cart ({cart.length})
              </h2>
              <button onClick={() => setIsCartOpen(false)} className="text-emerald-200 hover:text-white font-bold">
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {cart.length === 0 ? (
                <div className="text-center py-16 text-gray-400 text-sm">Your cart is empty.</div>
              ) : (
                cart.map((item) => (
                  <div key={item.product._id} className="p-3 bg-gray-50 rounded-lg border border-gray-200 flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-gray-900">{item.product.name}</h4>
                      <span className="text-[11px] text-gray-500">
                        ${(item.product.priceCents / 100).toFixed(2)} each
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => updateQuantity(item.product._id, -1)}
                        className="w-6 h-6 rounded bg-gray-200 text-xs font-bold flex items-center justify-center hover:bg-gray-300"
                      >
                        -
                      </button>
                      <span className="text-xs font-bold w-4 text-center">{item.quantity}</span>
                      <button
                        onClick={() => updateQuantity(item.product._id, 1)}
                        className="w-6 h-6 rounded bg-gray-200 text-xs font-bold flex items-center justify-center hover:bg-gray-300"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-4 border-t border-gray-200 bg-gray-50 space-y-3">
                <div className="flex items-center justify-between text-sm font-bold text-gray-900">
                  <span>Total Due:</span>
                  <span>${(totalCents / 100).toFixed(2)}</span>
                </div>
                <button
                  onClick={handleCheckout}
                  disabled={checkingOut}
                  className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow disabled:bg-gray-300"
                >
                  {checkingOut ? "Processing Order..." : "Proceed to Checkout"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Marketplace;
