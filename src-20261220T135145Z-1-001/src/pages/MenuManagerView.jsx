import React, { useMemo, useState } from 'react';
import {
  Edit3,
  Plus,
  Search,
  Trash2,
  X,
  Check,
  Utensils,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { formatINR } from '../lib/format.js';
import { VegDot } from '../components/StatusBadge.jsx';
import { useToast } from '../components/Toast.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';

export function MenuManagerView({ menu, onMenuChange }) {
  const toast = useToast();
  const categories = menu || [];

  const [selectedCat, setSelectedCat] = useState('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    category_id: '',
    new_category_name: '',
    use_new_category: false,
    price: '',
    description: '',
    is_veg: true,
    is_addon: false,
    in_stock: true,
  });

  const allItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out = [];
    for (const cat of categories) {
      if (selectedCat !== 'all' && cat.id !== selectedCat) continue;
      for (const item of cat.items || []) {
        if (q) {
          const hit =
            item.name.toLowerCase().includes(q) ||
            cat.name.toLowerCase().includes(q) ||
            (item.description || '').toLowerCase().includes(q);
          if (!hit) continue;
        }
        out.push({ ...item, category_name: cat.name });
      }
    }
    return out;
  }, [categories, selectedCat, search]);

  const totalCount = useMemo(
    () => categories.reduce((s, c) => s + (c.items?.length || 0), 0),
    [categories]
  );
  const outOfStockCount = useMemo(
    () =>
      categories.reduce(
        (s, c) => s + (c.items || []).filter((i) => !i.in_stock).length,
        0
      ),
    [categories]
  );

  const openAddModal = () => {
    setEditingItem(null);
    setForm({
      name: '',
      category_id:
        selectedCat !== 'all' ? String(selectedCat) : categories[0] ? String(categories[0].id) : '',
      new_category_name: '',
      use_new_category: false,
      price: '',
      description: '',
      is_veg: true,
      is_addon: false,
      in_stock: true,
    });
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setForm({
      name: item.name,
      category_id: String(item.category_id),
      new_category_name: '',
      use_new_category: false,
      price: String(item.price),
      description: item.description || '',
      is_veg: Boolean(item.is_veg),
      is_addon: Boolean(item.is_addon),
      in_stock: Boolean(item.in_stock),
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.warning('Name required', 'Enter an item name.');
      return;
    }
    if (form.price === '' || Number(form.price) < 0 || Number.isNaN(Number(form.price))) {
      toast.warning('Valid price required', 'Enter a valid price in ₹.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        price: Number(form.price),
        description: form.description.trim(),
        is_veg: form.is_veg ? 1 : 0,
        is_addon: form.is_addon ? 1 : 0,
        in_stock: form.in_stock ? 1 : 0,
      };
      if (form.use_new_category && form.new_category_name.trim()) {
        payload.new_category_name = form.new_category_name.trim();
      } else {
        payload.category_id = Number(form.category_id);
      }

      if (editingItem) {
        if (payload.new_category_name) {
          const newCat = await api.createCategory({ name: payload.new_category_name });
          payload.category_id = newCat.id;
          delete payload.new_category_name;
        }
        await api.updateMenuItem(editingItem.id, payload);
        toast.success('Item updated', `${payload.name} saved to local menu.`);
      } else {
        await api.createMenuItem(payload);
        toast.success('Item added', `${payload.name} added to menu & live QR app.`);
      }
      setModalOpen(false);
      await onMenuChange();
    } catch (err) {
      toast.error('Save failed', err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStock = async (item) => {
    const next = item.in_stock ? 0 : 1;
    try {
      await api.updateMenuItem(item.id, { in_stock: next });
      toast.success(
        next ? 'Marked In Stock' : 'Marked Out of Stock',
        `${item.name} updated on POS & Customer QR menu instantly.`
      );
      await onMenuChange();
    } catch (err) {
      toast.error('Toggle failed', err.message);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteMenuItem(deleteTarget.id);
      toast.info('Item deleted', `${deleteTarget.name} removed from menu.`);
      setDeleteTarget(null);
      await onMenuChange();
    } catch (err) {
      toast.error('Delete failed', err.message);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Menu Manager
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {categories.length} categories · {totalCount} items ·{' '}
            <span className={outOfStockCount > 0 ? 'text-rose-600 font-semibold' : ''}>
              {outOfStockCount} out of stock
            </span>{' '}
            — Menu data is kept permanently (never auto-deleted).
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="min-h-[44px] px-5 rounded-xl bg-[#0F9D9A] hover:bg-[#0B7E7B] text-white text-sm font-bold shadow-sm inline-flex items-center justify-center gap-2"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" /> Add Menu Item
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search menu items or categories..."
            className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-200 pl-10 pr-4 text-sm focus:bg-white focus:border-[#0F9D9A] focus:outline-none"
          />
        </div>

        <select
          value={selectedCat}
          onChange={(e) =>
            setSelectedCat(e.target.value === 'all' ? 'all' : Number(e.target.value))
          }
          className="min-h-[42px] rounded-xl bg-slate-50 border border-slate-200 px-3.5 text-sm font-semibold text-slate-700 focus:bg-white focus:border-[#0F9D9A] focus:outline-none md:min-w-[260px]"
        >
          <option value="all">All Categories ({categories.length})</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name} ({cat.items?.length || 0})
            </option>
          ))}
        </select>
      </div>

      {/* Items Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Item</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4 text-right">Price (₹)</th>
                <th className="py-3 px-4 text-center">Availability</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {allItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-sm text-slate-500">
                    No items found matching your filter.
                  </td>
                </tr>
              ) : (
                allItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-start gap-2.5">
                        <div className="mt-1">
                          <VegDot />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`text-sm font-bold ${
                                item.in_stock ? 'text-slate-900' : 'text-slate-400 line-through'
                              }`}
                            >
                              {item.name}
                            </span>
                            {item.is_addon === 1 && (
                              <span className="text-[10px] font-bold uppercase bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
                                Add-on
                              </span>
                            )}
                          </div>
                          {item.description && (
                            <p className="text-xs text-slate-500 mt-0.5">{item.description}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg whitespace-nowrap">
                        {item.category_name}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right text-sm font-extrabold text-slate-900 tabular-nums">
                      {formatINR(item.price)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        onClick={() => handleToggleStock(item)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-all ${
                          item.in_stock
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                            : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            item.in_stock ? 'bg-emerald-500' : 'bg-rose-500'
                          }`}
                        />
                        {item.in_stock ? 'In Stock' : 'Out of Stock'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => openEditModal(item)}
                          className="h-9 w-9 rounded-lg text-slate-500 hover:text-[#0F9D9A] hover:bg-teal-50 inline-flex items-center justify-center transition-colors"
                          title="Edit item"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(item)}
                          className="h-9 w-9 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center transition-colors"
                          title="Delete item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Item Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-teal-50 text-[#0F9D9A] flex items-center justify-center">
                  <Utensils className="h-4 w-4" />
                </div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {editingItem ? 'Edit Menu Item' : 'Add New Menu Item'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Item Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Mango Mastani"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3.5 text-sm font-medium focus:border-[#0F9D9A] focus:outline-none focus:ring-2 focus:ring-[#0F9D9A]/15"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Category *
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setForm({ ...form, use_new_category: !form.use_new_category })
                      }
                      className="text-[11px] font-bold text-[#0F9D9A] hover:underline"
                    >
                      {form.use_new_category ? 'Pick existing' : '+ New category'}
                    </button>
                  </div>
                  {form.use_new_category ? (
                    <input
                      type="text"
                      required
                      value={form.new_category_name}
                      onChange={(e) => setForm({ ...form, new_category_name: e.target.value })}
                      placeholder="e.g. SEASONAL SPECIALS"
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3.5 text-sm font-medium focus:border-[#0F9D9A] focus:outline-none"
                    />
                  ) : (
                    <select
                      value={form.category_id}
                      onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-medium bg-white focus:border-[#0F9D9A] focus:outline-none"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Price (₹) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    placeholder="e.g. 120"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3.5 text-sm font-bold tabular-nums focus:border-[#0F9D9A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Description (Optional)
                </label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Short description shown on POS & QR menu"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3.5 text-sm focus:border-[#0F9D9A] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_veg}
                    onChange={(e) => setForm({ ...form, is_veg: e.target.checked })}
                    className="h-4 w-4 accent-[#0F9D9A] rounded"
                  />
                  Veg Item
                </label>
                <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_addon}
                    onChange={(e) => setForm({ ...form, is_addon: e.target.checked })}
                    className="h-4 w-4 accent-[#F59E0B] rounded"
                  />
                  Mark as Add-on
                </label>
                <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.in_stock}
                    onChange={(e) => setForm({ ...form, in_stock: e.target.checked })}
                    className="h-4 w-4 accent-emerald-600 rounded"
                  />
                  In Stock
                </label>
              </div>
            </div>

            <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] px-5 rounded-xl bg-[#0F9D9A] hover:bg-[#0B7E7B] text-white text-sm font-extrabold inline-flex items-center gap-1.5"
              >
                <Check className="h-4 w-4" />
                {saving ? 'Saving...' : editingItem ? 'Save Changes' : 'Add Item'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name}"?`}
        message="This permanently removes the item from both the Staff POS and Customer QR menu. Existing historical bills are unaffected."
        confirmLabel="Delete Item"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
