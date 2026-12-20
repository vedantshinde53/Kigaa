import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Info,
  Loader2,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  X,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { getSocket } from '../lib/socket.js';
import { formatINR } from '../lib/format.js';
import { VegDot } from '../components/StatusBadge.jsx';
import { ThemeToggle } from '../components/ThemeToggle.jsx';
import { useToast } from '../components/Toast.jsx';

export function CustomerOrderApp({ tableNumber }) {
  const toast = useToast();
  const tbl = parseInt(tableNumber, 10);
  const validTable = !Number.isNaN(tbl) && tbl >= 1 && tbl <= 7;

  const [menuData, setMenuData] = useState({ categories: [], global_icecream_note: '' });
  const [loading, setLoading] = useState(true);
  const [activeCatId, setActiveCatId] = useState(null);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState({}); // { [menuItemId]: { item, qty, note } }
  const [customerNote, setCustomerNote] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState(null);

  const sectionRefs = useRef({});

  const loadMenu = async () => {
    try {
      const res = await api.getMenu(true);
      setMenuData(res);
      if (res.categories?.length && !activeCatId) {
        setActiveCatId(res.categories[0].id);
      }
    } catch (err) {
      toast.error('Could not load menu', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMenu();
    const socket = getSocket();
    const onMenuUpdated = () => loadMenu();
    socket.on('menu_updated', onMenuUpdated);
    return () => {
      socket.off('menu_updated', onMenuUpdated);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addToCart = (item) => {
    setCart((prev) => {
      const existing = prev[item.id];
      return {
        ...prev,
        [item.id]: {
          item,
          qty: existing ? existing.qty + 1 : 1,
          note: existing?.note || '',
        },
      };
    });
  };

  const updateCartQty = (itemId, delta) => {
    setCart((prev) => {
      const existing = prev[itemId];
      if (!existing) return prev;
      const nextQty = existing.qty + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return {
        ...prev,
        [itemId]: { ...existing, qty: nextQty },
      };
    });
  };

  const updateCartNote = (itemId, note) => {
    setCart((prev) => {
      const existing = prev[itemId];
      if (!existing) return prev;
      return { ...prev, [itemId]: { ...existing, note } };
    });
  };

  const cartEntries = Object.values(cart);
  const cartCount = cartEntries.reduce((s, e) => s + e.qty, 0);
  const cartTotal = cartEntries.reduce((s, e) => s + Number(e.item.price) * e.qty, 0);

  const visibleCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (menuData.categories || [])
      .map((cat) => {
        const items = (cat.items || []).filter((item) => {
          if (!q) return true;
          return (
            item.name.toLowerCase().includes(q) ||
            (item.description || '').toLowerCase().includes(q) ||
            cat.name.toLowerCase().includes(q)
          );
        });
        return { ...cat, items };
      })
      .filter((cat) => cat.items.length > 0);
  }, [menuData.categories, search]);

  const scrollToCategory = (catId) => {
    setActiveCatId(catId);
    setSearch('');
    const el = sectionRefs.current[catId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handlePlaceOrder = async () => {
    if (!cartEntries.length) return;
    setSubmitting(true);
    try {
      const res = await api.placeQrOrder({
        table_number: tbl,
        customer_note: customerNote,
        items: cartEntries.map((e) => ({
          menu_item_id: e.item.id,
          name: e.item.name,
          quantity: e.qty,
          note: e.note,
        })),
      });
      setConfirmation(res);
      setCart({});
      setCustomerNote('');
      setDrawerOpen(false);
    } catch (err) {
      toast.error('Order could not be placed', err.message);
      await loadMenu();
    } finally {
      setSubmitting(false);
    }
  };

  if (!validTable) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white rounded-3xl border border-slate-200 p-7 text-center shadow-lg">
          <div className="h-14 w-14 rounded-2xl bg-amber-50 text-amber-500 flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">Invalid Table QR</h1>
          <p className="text-sm text-slate-500 mt-2">
            Self-ordering is available for <strong>Table 1 to Table 7</strong>. Please scan the QR code placed on your indoor table.
          </p>
        </div>
      </div>
    );
  }

  // Live confirmation screen after Place Order
  if (confirmation) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-teal-50 via-[#F8FAFC] to-white flex items-center justify-center p-5">
        <div className="max-w-md w-full bg-white rounded-3xl border border-teal-200 shadow-xl overflow-hidden">
          <div className="bg-gradient-to-r from-[#0F9D9A] to-[#0B7E7B] px-6 py-8 text-center text-white">
            <div className="h-16 w-16 rounded-full bg-white/20 backdrop-blur-xs flex items-center justify-center mx-auto mb-3 ring-4 ring-white/25">
              <CheckCircle2 className="h-9 w-9 text-white" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">Order Sent!</h1>
            <p className="text-teal-100 text-sm mt-1">
              Our counter received your order instantly.
            </p>
          </div>

          <div className="p-6 space-y-5">
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Order Number
                </p>
                <p className="text-lg font-extrabold text-slate-900 mt-0.5">
                  {confirmation.order_number}
                </p>
              </div>
              <span className="rounded-full bg-amber-100 text-amber-950 border border-amber-300 px-3.5 py-1 text-xs font-extrabold">
                {confirmation.table_label}
              </span>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Items Ordered
              </p>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-white">
                {confirmation.added_items.map((item, idx) => (
                  <div key={idx} className="px-3.5 py-2.5 flex items-center justify-between text-sm">
                    <div>
                      <span className="font-bold text-slate-800">
                        {item.quantity}x {item.item_name}
                      </span>
                      {item.note && (
                        <p className="text-[11px] text-amber-700 mt-0.5">Note: {item.note}</p>
                      )}
                    </div>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {formatINR(item.unit_price * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200">
              <span className="text-sm font-bold text-slate-600">
                {confirmation.is_append ? 'Added Items Total' : 'Order Total'}
              </span>
              <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                {formatINR(confirmation.added_total)}
              </span>
            </div>

            <div className="rounded-xl bg-teal-50/70 border border-teal-200/70 p-3 text-xs text-teal-900 text-center leading-relaxed">
              Sit back &amp; relax! Your freshly prepared order will be served to{' '}
              <strong>{confirmation.table_label}</strong>. Pay at the counter after enjoying your treat.
            </div>

            <button
              onClick={() => setConfirmation(null)}
              className="w-full min-h-[48px] rounded-2xl bg-[#0F9D9A] hover:bg-[#0B7E7B] text-white text-sm font-extrabold shadow-sm transition-colors"
            >
              Order More Items
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-28 max-w-2xl mx-auto shadow-sm bg-white/40">
      {/* Top App Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/90">
        <div className="px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/kiga-logo.png"
              alt={menuData.cafe_name || 'Kiga Ice-cream'}
              className="h-10 w-auto object-contain shrink-0"
              draggable={false}
            />
            <div className="leading-tight min-w-0 hidden xs:block">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                100% Pure Veg
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 border border-amber-300 text-amber-950 px-3 py-1.5 text-xs font-extrabold shadow-xs">
              <Sparkles className="h-3.5 w-3.5 text-amber-600" />
              Ordering for Table {tbl}
            </span>
            <ThemeToggle />
          </div>
        </div>

        {/* Search Bar */}
        <div className="px-4 pb-2.5">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search scoops, shakes, pizza, fries..."
              className="w-full min-h-[42px] rounded-xl bg-slate-100 border border-transparent focus:border-[#0F9D9A] focus:bg-white pl-10 pr-9 text-sm font-medium focus:outline-none"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Sticky Horizontal Category Pills */}
        {!search && (
          <div className="flex gap-2 overflow-x-auto px-4 pb-3 no-scrollbar">
            {(menuData.categories || []).map((cat) => {
              const active = activeCatId === cat.id;
              return (
                <button
                  key={cat.id}
                  onClick={() => scrollToCategory(cat.id)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all border ${
                    active
                      ? 'bg-[#0F9D9A] text-white border-[#0F9D9A] shadow-xs'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {cat.name}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* Global Quality Promise Banner */}
      <div className="px-4 pt-4">
        <div className="rounded-2xl bg-gradient-to-r from-teal-50 to-amber-50/70 border border-teal-200/70 p-3.5 flex items-start gap-2.5">
          <Info className="h-4 w-4 text-[#0F9D9A] shrink-0 mt-0.5" />
          <p className="text-xs text-slate-700 leading-relaxed font-medium">
            {menuData.global_icecream_note ||
              'We proudly serve ice cream, not frozen desserts.'}
          </p>
        </div>
      </div>

      {/* Menu Sections */}
      <div className="px-4 pt-5 space-y-6">
        {loading ? (
          <div className="py-16 text-center text-sm text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin mx-auto text-[#0F9D9A] mb-2" />
            Loading fresh menu...
          </div>
        ) : visibleCategories.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-base font-bold text-slate-700">No items matched your search</p>
            <button
              onClick={() => setSearch('')}
              className="mt-2 text-xs font-bold text-[#0F9D9A]"
            >
              Clear search
            </button>
          </div>
        ) : (
          visibleCategories.map((cat) => (
            <section
              key={cat.id}
              ref={(el) => {
                sectionRefs.current[cat.id] = el;
              }}
              className="scroll-mt-[175px] space-y-3"
            >
              <div className="border-b border-slate-200 pb-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
                    {cat.name}
                  </h2>
                  <span className="text-[11px] font-semibold text-slate-400">
                    {cat.items.length}
                  </span>
                </div>
                {cat.note && (
                  <p className="mt-1 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-1 inline-flex items-center gap-1.5">
                    <Sparkles className="h-3 w-3 text-amber-500 shrink-0" />
                    {cat.note}
                  </p>
                )}
              </div>

              <div className="space-y-2.5">
                {cat.items.map((item) => {
                  const qty = cart[item.id]?.qty || 0;
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-white border border-slate-200/90 p-3.5 flex items-center justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <VegDot />
                          {item.is_addon === 1 && (
                            <span className="text-[9px] font-extrabold uppercase bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
                              Add-on
                            </span>
                          )}
                        </div>
                        <h3 className="text-[15px] font-bold text-slate-900 mt-1 leading-snug">
                          {item.name}
                        </h3>
                        {item.description && (
                          <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                            {item.description}
                          </p>
                        )}
                        <p className="text-sm font-extrabold text-[#0B7E7B] tabular-nums mt-1.5">
                          {formatINR(item.price)}
                        </p>
                      </div>

                      <div className="shrink-0">
                        {qty === 0 ? (
                          <button
                            onClick={() => addToCart(item)}
                            className="min-h-[40px] px-5 rounded-xl bg-teal-50 hover:bg-[#0F9D9A] text-[#0B7E7B] hover:text-white border border-teal-200 text-xs font-extrabold tracking-wide uppercase transition-all active:scale-95"
                          >
                            + Add
                          </button>
                        ) : (
                          <div className="inline-flex items-center rounded-xl bg-[#0F9D9A] text-white shadow-sm overflow-hidden">
                            <button
                              onClick={() => updateCartQty(item.id, -1)}
                              className="h-10 w-10 flex items-center justify-center active:bg-[#0B7E7B]"
                              aria-label="Remove one"
                            >
                              <Minus className="h-4 w-4" />
                            </button>
                            <span className="min-w-[26px] text-center text-sm font-extrabold tabular-nums">
                              {qty}
                            </span>
                            <button
                              onClick={() => updateCartQty(item.id, 1)}
                              className="h-10 w-10 flex items-center justify-center active:bg-[#0B7E7B]"
                              aria-label="Add one"
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>

      {/* Floating Bottom Cart Bar */}
      {cartCount > 0 && !drawerOpen && (
        <div className="fixed bottom-4 left-0 right-0 z-40 px-4 max-w-2xl mx-auto">
          <button
            onClick={() => setDrawerOpen(true)}
            className="w-full min-h-[58px] rounded-2xl bg-[#1E293B] hover:bg-slate-800 text-white px-5 flex items-center justify-between shadow-xl shadow-slate-900/25 active:scale-[0.99] transition-transform"
          >
            <div className="flex items-center gap-3">
              <span className="h-9 w-9 rounded-xl bg-[#0F9D9A] flex items-center justify-center">
                <ShoppingBag className="h-4 w-4" />
              </span>
              <div className="text-left leading-tight">
                <p className="text-xs font-semibold text-slate-300">
                  {cartCount} item{cartCount === 1 ? '' : 's'} in order
                </p>
                <p className="text-base font-extrabold tabular-nums">
                  {formatINR(cartTotal)}
                </p>
              </div>
            </div>
            <span className="text-sm font-extrabold text-amber-300 inline-flex items-center gap-1">
              View Order <ArrowRight className="h-4 w-4" />
            </span>
          </button>
        </div>
      )}

      {/* Slide-Up Cart Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-[2px]">
          <div className="absolute inset-0" onClick={() => setDrawerOpen(false)} />
          <div className="relative w-full max-w-2xl bg-white rounded-t-3xl shadow-2xl max-h-[88vh] flex flex-col animate-slide-up">
            <div className="w-12 h-1.5 rounded-full bg-slate-200 mx-auto mt-3 mb-1" />
            <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Your Order</h2>
                <p className="text-xs font-semibold text-[#0F9D9A]">
                  Table {tbl} · Kiga Ice-cream
                </p>
              </div>
              <button
                onClick={() => setDrawerOpen(false)}
                className="h-9 w-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
              {cartEntries.map(({ item, qty, note }) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-slate-200 p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900">{item.name}</h3>
                      <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                        {formatINR(item.price)} × {qty} ={' '}
                        <span className="font-bold text-slate-800">
                          {formatINR(item.price * qty)}
                        </span>
                      </p>
                    </div>
                    <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 overflow-hidden shrink-0">
                      <button
                        onClick={() => updateCartQty(item.id, -1)}
                        className="h-9 w-9 flex items-center justify-center text-slate-700"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="min-w-[24px] text-center text-sm font-extrabold tabular-nums">
                        {qty}
                      </span>
                      <button
                        onClick={() => updateCartQty(item.id, 1)}
                        className="h-9 w-9 flex items-center justify-center text-slate-700"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => updateCartNote(item.id, e.target.value)}
                    placeholder="Optional note (e.g. less sugar, extra spicy)"
                    className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs focus:bg-white focus:border-[#0F9D9A] focus:outline-none"
                  />
                </div>
              ))}

              <div className="pt-1">
                <label className="block text-xs font-bold text-slate-500 mb-1.5">
                  Special Instructions for Table {tbl} (Optional)
                </label>
                <input
                  type="text"
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="e.g. Please serve scoops after pizza"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:bg-white focus:border-[#0F9D9A] focus:outline-none"
                />
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-200 bg-white space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-600">
                  Total ({cartCount} item{cartCount === 1 ? '' : 's'})
                </span>
                <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                  {formatINR(cartTotal)}
                </span>
              </div>

              <button
                onClick={handlePlaceOrder}
                disabled={submitting || !cartCount}
                className="w-full min-h-[52px] rounded-2xl bg-[#0F9D9A] hover:bg-[#0B7E7B] disabled:bg-slate-300 text-white text-base font-extrabold shadow-lg shadow-teal-900/20 inline-flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" /> Sending to Kitchen...
                  </>
                ) : (
                  <>
                    Place Order · {formatINR(cartTotal)}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
