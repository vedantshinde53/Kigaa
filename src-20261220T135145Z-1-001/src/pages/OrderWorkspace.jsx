import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChefHat,
  CreditCard,
  Info,
  Loader2,
  MessageSquarePlus,
  Minus,
  Plus,
  PlusCircle,
  Printer,
  Receipt,
  Search,
  Smartphone,
  Banknote,
  Trash2,
  X,
  CheckCircle2,
  Layers,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { formatElapsed, formatINR } from '../lib/format.js';
import { SourceBadge, TableStatusBadge, VegDot } from '../components/StatusBadge.jsx';
import { useToast } from '../components/Toast.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';

export function OrderWorkspace({ order, menu, globalNote, onOrderChange, onBack, onSettled }) {
  const toast = useToast();
  const [selectedCatId, setSelectedCatId] = useState('all');
  const [search, setSearch] = useState('');
  const [busyAction, setBusyAction] = useState(null);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [showPayModal, setShowPayModal] = useState(false);
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  // Open Item (custom item & custom price) state
  const [openItemName, setOpenItemName] = useState('');
  const [openItemPrice, setOpenItemPrice] = useState('');
  const [openItemQty, setOpenItemQty] = useState(1);
  const [openItemNote, setOpenItemNote] = useState('');
  const [addingOpenItem, setAddingOpenItem] = useState(false);
  const openNameRef = useRef(null);

  const categories = menu || [];

  useEffect(() => {
    setEditingNoteId(null);
    setShowPayModal(false);
  }, [order?.id]);

  const activeCategory = useMemo(
    () => categories.find((c) => c.id === selectedCatId) || null,
    [categories, selectedCatId]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = [];
    for (const cat of categories) {
      if (!q && selectedCatId !== 'all' && cat.id !== selectedCatId) continue;
      for (const item of cat.items || []) {
        if (q) {
          const hit =
            item.name.toLowerCase().includes(q) ||
            (item.description || '').toLowerCase().includes(q) ||
            cat.name.toLowerCase().includes(q);
          if (!hit) continue;
        }
        list.push({ ...item, category_name: cat.name });
      }
    }
    return list;
  }, [categories, selectedCatId, search]);

  const unsentItems = (order?.items || []).filter((i) => i.kot_printed === 0);
  const sentItems = (order?.items || []).filter((i) => i.kot_printed === 1);
  const itemQtyMap = useMemo(() => {
    const map = new Map();
    for (const i of order?.items || []) {
      if (i.menu_item_id) {
        map.set(i.menu_item_id, (map.get(i.menu_item_id) || 0) + i.quantity);
      }
    }
    return map;
  }, [order?.items]);

  const handleAddOpenItem = async (e) => {
    e.preventDefault();
    const cleanName = openItemName.trim();
    const numPrice = Number(openItemPrice);
    if (!cleanName) {
      toast.warning('Item name required', 'Enter a name for the open item.');
      openNameRef.current?.focus();
      return;
    }
    if (openItemPrice === '' || Number.isNaN(numPrice) || numPrice < 0) {
      toast.warning('Valid price required', 'Enter a valid price in ₹.');
      return;
    }
    setAddingOpenItem(true);
    try {
      const updated = await api.addOrderItem(order.id, {
        menu_item_id: null,
        item_name: cleanName,
        unit_price: numPrice,
        quantity: Math.max(1, parseInt(openItemQty, 10) || 1),
        note: openItemNote.trim(),
      });
      onOrderChange(updated);
      toast.success(
        'Open Item Added',
        `${openItemQty}x ${cleanName} (${formatINR(numPrice * openItemQty)}) added to ${order.table_label}.`
      );
      setOpenItemName('');
      setOpenItemPrice('');
      setOpenItemQty(1);
      setOpenItemNote('');
      openNameRef.current?.focus();
    } catch (err) {
      toast.error('Could not add open item', err.message);
    } finally {
      setAddingOpenItem(false);
    }
  };

  const handleAddItem = async (item) => {
    if (!item.in_stock) {
      toast.warning('Out of Stock', `${item.name} is currently marked out of stock.`);
      return;
    }
    try {
      const updated = await api.addOrderItem(order.id, {
        menu_item_id: item.id,
        item_name: item.name,
        unit_price: item.price,
        quantity: 1,
      });
      onOrderChange(updated);
    } catch (err) {
      toast.error('Could not add item', err.message);
    }
  };

  const handleQty = async (orderItem, delta) => {
    const nextQty = orderItem.quantity + delta;
    try {
      if (nextQty <= 0) {
        const updated = await api.deleteOrderItem(order.id, orderItem.id);
        onOrderChange(updated);
      } else {
        const updated = await api.updateOrderItem(order.id, orderItem.id, { quantity: nextQty });
        onOrderChange(updated);
      }
    } catch (err) {
      toast.error('Update failed', err.message);
    }
  };

  const handleRemove = async (orderItem) => {
    try {
      const updated = await api.deleteOrderItem(order.id, orderItem.id);
      onOrderChange(updated);
    } catch (err) {
      toast.error('Remove failed', err.message);
    }
  };

  const handleSaveNote = async (orderItemId) => {
    try {
      const updated = await api.updateOrderItem(order.id, orderItemId, { note: noteDraft });
      onOrderChange(updated);
      setEditingNoteId(null);
    } catch (err) {
      toast.error('Note update failed', err.message);
    }
  };

  const handlePrintResultToast = (res, successTitle) => {
    if (res.print?.printed) {
      toast.success(successTitle, res.print.message);
    } else {
      toast.warning(
        `${successTitle} (Saved — Printer Offline)`,
        `${res.print?.message || 'Could not reach printer.'} Preview saved in Settings → Printer.`
      );
    }
  };

  // Action 1: Print KOT
  const handlePrintKot = async () => {
    if (unsentItems.length === 0) {
      toast.info('Nothing new to send', 'All current items already have a KOT printed.');
      return;
    }
    setBusyAction('kot');
    try {
      const res = await api.printKot(order.id);
      onOrderChange(res.order);
      handlePrintResultToast(res, `KOT #${res.kot_number} Ready`);
    } catch (err) {
      toast.error('KOT Print Error', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  // Action 2: Print Bill
  const handlePrintBill = async () => {
    if (!order.items.length) {
      toast.warning('Order is empty', 'Add at least one item before printing a bill.');
      return;
    }
    setBusyAction('bill');
    try {
      const res = await api.printBill(order.id);
      onOrderChange(res.order);
      handlePrintResultToast(res, `Bill ${res.bill_number} Printed`);
    } catch (err) {
      toast.error('Bill Print Error', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  // Action 3: Print KOT & Bill (1-click)
  const handlePrintKotBill = async () => {
    if (!order.items.length) {
      toast.warning('Order is empty', 'Add at least one item before printing.');
      return;
    }
    setBusyAction('kotbill');
    try {
      const res = await api.printKotBill(order.id);
      onOrderChange(res.order);
      handlePrintResultToast(res, `KOT #${res.kot_number} & Bill ${res.bill_number}`);
    } catch (err) {
      toast.error('Print KOT & Bill Error', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  // Action 4: Mark Paid
  const handleConfirmPaid = async (mode) => {
    setBusyAction('pay');
    try {
      const res = await api.payOrder(order.id, mode);
      setShowPayModal(false);
      toast.success(
        `${order.table_label} Settled (${mode})`,
        `Bill ${res.bill_number} saved · ${formatINR(res.order.total)}. Table is now Available.`
      );
      onSettled();
    } catch (err) {
      toast.error('Payment failed', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDiscard = async () => {
    try {
      await api.deleteOrder(order.id);
      setShowDiscardConfirm(false);
      toast.info(`${order.table_label} cleared`, 'Empty/cancelled order removed.');
      onSettled();
    } catch (err) {
      toast.error('Could not clear order', err.message);
    }
  };

  const handleAcceptQr = async () => {
    try {
      const updated = await api.acceptQrOrder(order.id);
      onOrderChange(updated);
      toast.success('QR Order Accepted', `${order.table_label} is now active.`);
    } catch (err) {
      toast.error('Error', err.message);
    }
  };

  const statusForBadge =
    order.status === 'pending_qr'
      ? 'pending_qr'
      : order.status === 'bill_printed'
      ? 'bill_printed'
      : 'occupied';

  return (
    <div className="flex flex-row h-[calc(100vh-64px)] bg-[#F8FAFC] overflow-hidden">
      {/* LEFT WRAPPER: Categories + Menu Grid (keeps Selected Items ALWAYS on the right) */}
      <div className="flex-1 flex flex-col lg:flex-row min-w-0 overflow-hidden">
      {/* Category Sidebar (21 sections) */}
      <aside className="lg:w-52 xl:w-60 shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex lg:flex-col overflow-x-auto lg:overflow-y-auto no-scrollbar">
        <div className="hidden lg:flex items-center justify-between px-4 py-3 border-b border-slate-100 sticky top-0 bg-white z-10">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-700 hover:text-[#0F9D9A] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            All Tables
          </button>
          <span className="text-[11px] font-semibold text-slate-400">
            {categories.length} Sections
          </span>
        </div>

        <div className="flex lg:flex-col gap-1.5 p-2.5 lg:p-2">
          <button
            onClick={() => {
              setSelectedCatId('all');
              setSearch('');
            }}
            className={`shrink-0 text-left rounded-xl px-3.5 py-2.5 text-xs font-bold transition-all ${
              selectedCatId === 'all'
                ? 'bg-[#1E293B] text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            ALL MENU ITEMS
          </button>
          <button
            onClick={() => {
              setSelectedCatId('open_item');
              setSearch('');
            }}
            className={`shrink-0 text-left rounded-xl px-3.5 py-2.5 text-xs font-extrabold transition-all flex items-center justify-between gap-2 border ${
              selectedCatId === 'open_item'
                ? 'bg-[#F59E0B] text-white border-[#D97706] shadow-xs'
                : 'bg-amber-50/80 text-amber-900 border-amber-200 hover:bg-amber-100'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <PlusCircle className="h-3.5 w-3.5" />
              OPEN ITEM
            </span>
            <span
              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                selectedCatId === 'open_item' ? 'bg-white/25 text-white' : 'bg-amber-200/70 text-amber-900'
              }`}
            >
              ₹
            </span>
          </button>
          {categories.map((cat) => {
            const active = selectedCatId === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => {
                  setSelectedCatId(cat.id);
                  setSearch('');
                }}
                className={`shrink-0 text-left rounded-xl px-3.5 py-2.5 text-xs font-bold transition-all flex items-center justify-between gap-2 ${
                  active
                    ? 'bg-[#0F9D9A] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-teal-50/70 hover:text-[#0B7E7B]'
                }`}
              >
                <span className="truncate">{cat.name}</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                    active ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {cat.items?.length || 0}
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* CENTER: Search & Touch-Friendly Menu Item Grid */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Search & Header */}
        <div className="bg-white border-b border-slate-200 px-4 py-3 flex flex-wrap items-center gap-3">
          <button
            onClick={onBack}
            className="lg:hidden min-h-[40px] px-3 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </button>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ice cream, pizza, sandwich, shakes..."
              className="w-full min-h-[44px] rounded-xl bg-slate-50 border border-slate-200 pl-10 pr-9 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0F9D9A] focus:outline-none focus:ring-2 focus:ring-[#0F9D9A]/15"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedCatId('open_item');
                setSearch('');
              }}
              className={`min-h-[40px] px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 border transition-colors ${
                selectedCatId === 'open_item'
                  ? 'bg-[#F59E0B] text-white border-[#D97706]'
                  : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200'
              }`}
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Open Item
            </button>
            <span className="text-xs font-semibold text-slate-500 pl-1">
              <span className="tabular-nums font-bold text-slate-800">{filteredItems.length}</span>{' '}
              items
            </span>
          </div>
        </div>

        {/* Category / Quality Note Banner */}
        {selectedCatId !== 'open_item' && (activeCategory?.note || selectedCatId === 'all') && (
          <div className="px-4 pt-3">
            <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 px-3.5 py-2 flex items-center gap-2 text-xs text-amber-900 font-medium">
              <Info className="h-4 w-4 text-amber-500 shrink-0" />
              <span className="truncate">
                {activeCategory?.note || globalNote}
              </span>
            </div>
          </div>
        )}

        {/* Item Grid OR Open Item Custom Form */}
        <div className="flex-1 overflow-y-auto p-4">
          {selectedCatId === 'open_item' && !search.trim() ? (
            <div className="max-w-xl mx-auto py-2">
              <form
                onSubmit={handleAddOpenItem}
                className="rounded-3xl bg-white border border-amber-200 shadow-sm overflow-hidden"
              >
                <div className="bg-gradient-to-r from-amber-50 to-orange-50/60 border-b border-amber-200/80 px-5 py-4 flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-[#F59E0B] text-white flex items-center justify-center shadow-xs shrink-0">
                    <PlusCircle className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 leading-tight">
                      Add Open Item (Custom)
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Add any item not on the menu with a custom name and price in ₹.
                    </p>
                  </div>
                </div>

                <div className="p-5 space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Item Name *
                    </label>
                    <input
                      ref={openNameRef}
                      type="text"
                      autoFocus
                      required
                      value={openItemName}
                      onChange={(e) => setOpenItemName(e.target.value)}
                      placeholder="e.g. Custom Party Tub, Extra Choco Chips, Special Shake"
                      className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50 focus:bg-white px-4 text-sm font-semibold text-slate-900 focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-amber-200/60"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                        Price (₹) *
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={openItemPrice}
                        onChange={(e) => setOpenItemPrice(e.target.value)}
                        placeholder="e.g. 120"
                        className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50 focus:bg-white px-4 text-base font-extrabold text-slate-900 tabular-nums focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-amber-200/60"
                      />
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {[20, 50, 80, 100, 150, 200].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setOpenItemPrice(String(amt))}
                            className="rounded-lg bg-slate-100 hover:bg-amber-100 hover:text-amber-900 text-slate-700 px-2.5 py-1 text-xs font-bold tabular-nums transition-colors"
                          >
                            ₹{amt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                        Quantity
                      </label>
                      <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 overflow-hidden h-[46px]">
                        <button
                          type="button"
                          onClick={() => setOpenItemQty((q) => Math.max(1, q - 1))}
                          className="h-full w-12 flex items-center justify-center text-slate-700 hover:bg-slate-200/70"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="min-w-[44px] text-center text-base font-extrabold text-slate-900 tabular-nums">
                          {openItemQty}
                        </span>
                        <button
                          type="button"
                          onClick={() => setOpenItemQty((q) => q + 1)}
                          className="h-full w-12 flex items-center justify-center text-slate-700 hover:bg-slate-200/70"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                      <p className="text-xs font-semibold text-slate-500 mt-2 tabular-nums">
                        Line Total:{' '}
                        <span className="font-extrabold text-slate-900">
                          {formatINR((Number(openItemPrice) || 0) * openItemQty)}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Kitchen Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={openItemNote}
                      onChange={(e) => setOpenItemNote(e.target.value)}
                      placeholder="e.g. Less sugar, pack parcel, serve with spoon"
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 focus:bg-white px-4 text-sm focus:border-[#F59E0B] focus:outline-none"
                    />
                  </div>

                  <div className="pt-2 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSelectedCatId('all')}
                      className="min-h-[48px] px-4 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-700 hover:bg-slate-50"
                    >
                      Back to Menu
                    </button>
                    <button
                      type="submit"
                      disabled={addingOpenItem}
                      className="flex-1 min-h-[48px] px-5 rounded-xl bg-[#0F9D9A] hover:bg-[#0B7E7B] disabled:bg-slate-300 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.98]"
                    >
                      {addingOpenItem ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Plus className="h-4 w-4 stroke-[2.5]" />
                      )}
                      Add Open Item to {order.table_label}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <p className="text-base font-bold text-slate-700">No menu items matched</p>
              <p className="text-xs text-slate-500 mt-1">Try a different keyword or select another category.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
              {filteredItems.map((item) => {
                const inCartQty = itemQtyMap.get(item.id) || 0;
                const outOfStock = !item.in_stock;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleAddItem(item)}
                    disabled={outOfStock}
                    className={`group relative text-left rounded-2xl border p-3.5 min-h-[108px] flex flex-col justify-between transition-all duration-150 ${
                      outOfStock
                        ? 'bg-slate-50 border-slate-200 opacity-55 cursor-not-allowed'
                        : inCartQty > 0
                        ? 'bg-teal-50/50 border-[#0F9D9A] shadow-sm active:scale-[0.97]'
                        : 'bg-white border-slate-200 hover:border-[#0F9D9A]/60 hover:shadow-md active:scale-[0.97]'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <VegDot />
                          {item.is_addon === 1 && (
                            <span className="text-[10px] font-bold uppercase tracking-wide text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                              Add-on
                            </span>
                          )}
                        </div>
                        {inCartQty > 0 && (
                          <span className="h-6 min-w-[24px] px-1.5 rounded-full bg-[#0F9D9A] text-white text-xs font-extrabold flex items-center justify-center tabular-nums shadow-xs">
                            {inCartQty}
                          </span>
                        )}
                      </div>
                      <h3 className="text-[13px] font-bold text-slate-900 leading-snug line-clamp-2 pt-0.5">
                        {item.name}
                      </h3>
                      {item.description && (
                        <p className="text-[11px] text-slate-500 leading-tight line-clamp-1">
                          {item.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2.5 mt-1 border-t border-slate-100">
                      <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                        {formatINR(item.price)}
                      </span>
                      {outOfStock ? (
                        <span className="text-[10px] font-bold uppercase text-rose-600">
                          Out of Stock
                        </span>
                      ) : (
                        <span className="h-7 w-7 rounded-lg bg-slate-100 group-hover:bg-[#0F9D9A] text-slate-600 group-hover:text-white flex items-center justify-center transition-colors">
                          <Plus className="h-4 w-4" />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </main>
      </div>

      {/* RIGHT: Active Order Ticket / Selected Items Panel (ALWAYS on the right side) */}
      <aside className="w-[270px] sm:w-[310px] md:w-[340px] lg:w-[385px] xl:w-[420px] shrink-0 bg-white border-l border-slate-200 flex flex-col h-full shadow-[-8px_0_24px_-16px_rgba(15,23,42,0.12)]">
        {/* Ticket Header */}
        <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-extrabold text-slate-900 leading-tight">
                  {order.table_label}
                </h2>
                <SourceBadge source={order.source} />
              </div>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                {order.order_number} · {formatElapsed(order.created_at)}
                {order.bill?.bill_number ? ` · ${order.bill.bill_number}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <TableStatusBadge status={statusForBadge} />
              {order.items.length === 0 && (
                <button
                  onClick={() => setShowDiscardConfirm(true)}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                  title="Close / remove empty order"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {order.status === 'pending_qr' && (
            <div className="mt-2.5 rounded-xl bg-amber-100/90 border border-amber-300 px-3 py-2 flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-amber-950">
                New QR order waiting for kitchen KOT!
              </p>
              <button
                onClick={handleAcceptQr}
                className="text-[11px] font-bold bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1 rounded-lg transition-colors shrink-0"
              >
                Acknowledge
              </button>
            </div>
          )}

          {order.customer_note && (
            <div className="mt-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
              <span className="font-bold">Customer Note:</span> {order.customer_note}
            </div>
          )}
        </div>

        {/* Cart Items List */}
        <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-4">
          {order.items.length === 0 ? (
            <div className="h-full min-h-[160px] flex flex-col items-center justify-center text-center px-6">
              <div className="h-12 w-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
                <Receipt className="h-6 w-6" />
              </div>
              <p className="text-sm font-bold text-slate-700">No items in this order yet</p>
              <p className="text-xs text-slate-400 mt-1">
                Tap any menu card on the left to add items instantly.
              </p>
            </div>
          ) : (
            <>
              {/* NEW / UNSENT ITEMS */}
              {unsentItems.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-700">
                      <span className="h-2 w-2 rounded-full bg-amber-500" />
                      New / Unsent ({unsentItems.reduce((s, i) => s + i.quantity, 0)})
                    </span>
                    <span className="text-[10px] font-semibold text-amber-600">
                      Needs KOT
                    </span>
                  </div>
                  {unsentItems.map((item) => (
                    <TicketItemRow
                      key={item.id}
                      item={item}
                      unsent
                      editingNoteId={editingNoteId}
                      noteDraft={noteDraft}
                      setEditingNoteId={setEditingNoteId}
                      setNoteDraft={setNoteDraft}
                      onSaveNote={handleSaveNote}
                      onQty={handleQty}
                      onRemove={handleRemove}
                    />
                  ))}
                </div>
              )}

              {/* SENT TO KITCHEN (KOT PRINTED) */}
              {sentItems.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Sent to Kitchen / KOT Printed ({sentItems.reduce((s, i) => s + i.quantity, 0)})
                    </span>
                  </div>
                  {sentItems.map((item) => (
                    <TicketItemRow
                      key={item.id}
                      item={item}
                      unsent={false}
                      editingNoteId={editingNoteId}
                      noteDraft={noteDraft}
                      setEditingNoteId={setEditingNoteId}
                      setNoteDraft={setNoteDraft}
                      onSaveNote={handleSaveNote}
                      onQty={handleQty}
                      onRemove={handleRemove}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Totals & 4 Required Action Buttons */}
        <div className="border-t border-slate-200 bg-white px-4 pt-3 pb-4 space-y-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Items ({order.item_count || 0})</span>
              <span className="tabular-nums font-medium">{formatINR(order.subtotal)}</span>
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-sm font-extrabold text-slate-900">Grand Total</span>
              <span className="text-2xl font-extrabold text-[#1E293B] tabular-nums leading-none">
                {formatINR(order.total)}
              </span>
            </div>
          </div>

          {/* The 4 Required Action Buttons */}
          <div className="grid grid-cols-2 gap-2">
            {/* 1. Print KOT */}
            <button
              onClick={handlePrintKot}
              disabled={busyAction !== null || unsentItems.length === 0}
              className="min-h-[46px] px-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] shadow-xs"
            >
              {busyAction === 'kot' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ChefHat className="h-4 w-4" />
              )}
              Print KOT
            </button>

            {/* 2. Print Bill */}
            <button
              onClick={handlePrintBill}
              disabled={busyAction !== null || order.items.length === 0}
              className="min-h-[46px] px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] shadow-xs"
            >
              {busyAction === 'bill' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Printer className="h-4 w-4" />
              )}
              Print Bill
            </button>

            {/* 3. Print KOT & Bill */}
            <button
              onClick={handlePrintKotBill}
              disabled={busyAction !== null || order.items.length === 0}
              className="min-h-[48px] px-3 rounded-xl bg-[#0F9D9A] hover:bg-[#0B7E7B] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] shadow-sm"
            >
              {busyAction === 'kotbill' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Layers className="h-4 w-4" />
              )}
              Print KOT &amp; Bill
            </button>

            {/* 4. Paid */}
            <button
              onClick={() => {
                if (!order.items.length) {
                  toast.warning('Order is empty', 'Add items before marking paid.');
                  return;
                }
                setShowPayModal(true);
              }}
              disabled={busyAction !== null || order.items.length === 0}
              className="min-h-[48px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] shadow-sm"
            >
              <Check className="h-4 w-4 stroke-[2.8]" />
              Paid
            </button>
          </div>
        </div>
      </aside>

      {/* Quick Payment Mode Modal */}
      {showPayModal && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 pt-5 pb-3 flex items-start justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Settle {order.table_label}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Select payment mode to save bill &amp; free the table immediately.
                </p>
              </div>
              <button
                onClick={() => setShowPayModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="px-5 py-3">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-center mb-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Amount Payable
                </p>
                <p className="text-3xl font-extrabold text-slate-900 tabular-nums mt-1">
                  {formatINR(order.total)}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { id: 'UPI', label: 'UPI', icon: Smartphone },
                  { id: 'Cash', label: 'Cash', icon: Banknote },
                  { id: 'Card', label: 'Card', icon: CreditCard },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = paymentMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => setPaymentMode(opt.id)}
                      className={`min-h-[68px] rounded-xl border flex flex-col items-center justify-center gap-1.5 text-xs font-bold transition-all ${
                        active
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-900 ring-2 ring-emerald-200'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex items-center gap-2.5">
              <button
                onClick={() => setShowPayModal(false)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={() => handleConfirmPaid(paymentMode)}
                disabled={busyAction === 'pay'}
                className="flex-[1.6] min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm"
              >
                {busyAction === 'pay' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Confirm Paid ({paymentMode})
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={showDiscardConfirm}
        title={`Clear ${order.table_label}?`}
        message="This empty order will be removed and the table will return to Available."
        confirmLabel="Clear Table"
        onConfirm={handleDiscard}
        onCancel={() => setShowDiscardConfirm(false)}
      />
    </div>
  );
}

function TicketItemRow({
  item,
  unsent,
  editingNoteId,
  noteDraft,
  setEditingNoteId,
  setNoteDraft,
  onSaveNote,
  onQty,
  onRemove,
}) {
  const isEditingNote = editingNoteId === item.id;

  return (
    <div
      className={`rounded-xl border p-2.5 transition-colors ${
        unsent
          ? 'bg-amber-50/45 border-amber-200/90'
          : 'bg-slate-50/80 border-slate-200/80'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[13px] font-bold text-slate-900 leading-snug">
              {item.item_name}
            </span>
            {item.menu_item_id == null && (
              <span className="rounded bg-indigo-100 text-indigo-800 px-1.5 py-0.5 text-[9px] font-extrabold uppercase">
                Open
              </span>
            )}
            {item.source === 'qr' && (
              <span className="rounded bg-amber-200/70 text-amber-900 px-1 py-0.2 text-[9px] font-extrabold uppercase">
                QR
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
            {formatINR(item.unit_price)} each
          </p>
        </div>

        <span className="text-sm font-extrabold text-slate-900 tabular-nums shrink-0">
          {formatINR(item.unit_price * item.quantity)}
        </span>
      </div>

      {/* Note preview or inline editor */}
      {isEditingNote ? (
        <div className="mt-2 flex items-center gap-1.5">
          <input
            type="text"
            autoFocus
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onSaveNote(item.id)}
            placeholder="e.g. less sugar, extra spicy..."
            className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-[#0F9D9A] focus:outline-none"
          />
          <button
            onClick={() => onSaveNote(item.id)}
            className="rounded-lg bg-[#0F9D9A] text-white px-2.5 py-1.5 text-xs font-bold"
          >
            Save
          </button>
          <button
            onClick={() => setEditingNoteId(null)}
            className="rounded-lg bg-slate-200 text-slate-600 p-1.5"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        item.note && (
          <p className="mt-1 text-[11px] font-medium text-amber-800 bg-amber-100/70 rounded px-2 py-0.5 inline-block">
            Note: {item.note}
          </p>
        )
      )}

      {/* Controls */}
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              setEditingNoteId(item.id);
              setNoteDraft(item.note || '');
            }}
            className="text-[11px] font-semibold text-slate-500 hover:text-[#0F9D9A] inline-flex items-center gap-1 px-1.5 py-1 rounded-lg hover:bg-white transition-colors"
            title="Add kitchen note"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            {item.note ? 'Edit note' : 'Note'}
          </button>
          <button
            onClick={() => onRemove(item)}
            className="text-[11px] font-semibold text-slate-400 hover:text-rose-600 inline-flex items-center gap-1 px-1.5 py-1 rounded-lg hover:bg-rose-50 transition-colors"
            title="Remove item"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
          <button
            onClick={() => onQty(item, -1)}
            className="h-7 w-7 flex items-center justify-center text-slate-600 hover:bg-slate-100 active:bg-slate-200"
            aria-label="Decrease quantity"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[28px] text-center text-xs font-extrabold text-slate-900 tabular-nums">
            {item.quantity}
          </span>
          <button
            onClick={() => onQty(item, 1)}
            className="h-7 w-7 flex items-center justify-center text-slate-600 hover:bg-slate-100 active:bg-slate-200"
            aria-label="Increase quantity"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
