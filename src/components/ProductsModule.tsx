import { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Download,
  Edit2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
  Power,
} from 'lucide-react';
import type { AppUser, Category, Product } from '../types';
import { formatINR } from '../lib/gst';
import { exportSheetExcel } from '../lib/pdfExport';
import {
  bulkImportProducts,
  removeProduct,
  saveProduct,
  toggleProductActive,
  upsertCategory,
  type ProductInput,
} from '../services/jpTradersService';
import { StatusText } from './StatusText';

interface ProductsModuleProps {
  products: Product[];
  categories: Category[];
  currentUser: AppUser;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const COMMON_GST_RATES = [0, 5, 12, 18, 28];
const COMMON_UNITS = ['Pcs', 'Kg', 'Gm', 'Ltr', 'Ml', 'Box', 'Bag', 'Pack', 'Set', 'Mtr', 'Nos'];

export function ProductsModule({
  products,
  categories,
  currentUser,
  onRefresh,
  onNotify,
}: ProductsModuleProps) {
  const isAdmin = currentUser.role === 'admin';
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('active');
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [modalOpen, setModalOpen] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Product | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Category modal state
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // Product form state
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [productCode, setProductCode] = useState('');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [barcode, setBarcode] = useState('');
  const [hsnCode, setHsnCode] = useState('');
  const [unit, setUnit] = useState('Pcs');
  const [purchasePrice, setPurchasePrice] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [gstRate, setGstRate] = useState('18');
  const [taxInclusive, setTaxInclusive] = useState(false);
  const [openingStock, setOpeningStock] = useState('0');
  const [minStockLevel, setMinStockLevel] = useState('5');
  const [active, setActive] = useState(true);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter === 'active' && !p.active) return false;
      if (statusFilter === 'inactive' && p.active) return false;
      if (categoryFilter !== 'all' && p.categoryId !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.productCode.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.hsnCode.toLowerCase().includes(q)
      );
    });
  }, [products, search, categoryFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const openAddModal = () => {
    setEditingId(undefined);
    setProductCode(`JPT-${String(products.length + 101)}`);
    setName('');
    setCategoryId(categories[0]?.id || 'general');
    setBarcode('');
    setHsnCode('');
    setUnit('Pcs');
    setPurchasePrice('0');
    setSellingPrice('0');
    setGstRate('18');
    setTaxInclusive(false);
    setOpeningStock('0');
    setMinStockLevel('5');
    setActive(true);
    setModalOpen(true);
  };

  const openEditModal = (p: Product) => {
    setEditingId(p.id);
    setProductCode(p.productCode);
    setName(p.name);
    setCategoryId(p.categoryId);
    setBarcode(p.barcode);
    setHsnCode(p.hsnCode);
    setUnit(p.unit);
    setPurchasePrice(String(p.purchasePrice));
    setSellingPrice(String(p.sellingPrice));
    setGstRate(String(p.gstRate));
    setTaxInclusive(p.taxInclusive);
    setOpeningStock(String(p.openingStock));
    setMinStockLevel(String(p.minStockLevel));
    setActive(p.active);
    setModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !hsnCode.trim() || !productCode.trim()) {
      onNotify('error', 'Product code, name, and HSN code are required.');
      return;
    }
    setSaving(true);
    try {
      const cat = categories.find((c) => c.id === categoryId);
      await saveProduct(
        {
          id: editingId,
          productCode,
          name,
          categoryId: categoryId || 'general',
          categoryName: cat?.name || 'General',
          barcode,
          hsnCode,
          unit,
          purchasePrice: Number(purchasePrice) || 0,
          sellingPrice: Number(sellingPrice) || 0,
          gstRate: Number(gstRate) || 0,
          taxInclusive,
          openingStock: Number(openingStock) || 0,
          minStockLevel: Number(minStockLevel) || 0,
          active,
        },
        currentUser.uid,
        currentUser.email,
      );
      await onRefresh();
      setModalOpen(false);
      onNotify('success', editingId ? 'Product updated successfully.' : 'Product added to catalog.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setSaving(true);
    try {
      const id = await upsertCategory(
        { name: catName, description: catDesc, active: true },
        currentUser.uid,
        currentUser.email,
      );
      await onRefresh();
      setCategoryId(id);
      setCatName('');
      setCatDesc('');
      setCatModalOpen(false);
      onNotify('success', 'Category added.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create category.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    const rows = filtered.map((p) => ({
      'Product Code': p.productCode,
      'Product Name': p.name,
      Category: p.categoryName,
      Barcode: p.barcode,
      'HSN Code': p.hsnCode,
      Unit: p.unit,
      'Purchase Price': p.purchasePrice,
      'Selling Price': p.sellingPrice,
      'GST %': p.gstRate,
      'Tax Inclusive': p.taxInclusive ? 'Yes' : 'No',
      'Opening Stock': p.openingStock,
      'Current Stock': p.currentStock,
      'Min Stock Level': p.minStockLevel,
      Status: p.active ? 'Active' : 'Inactive',
    }));
    exportSheetExcel('Products', rows, `JP_Traders_Products_${new Date().toISOString().slice(0, 10)}`);
    onNotify('success', `Exported ${rows.length} products to Excel.`);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      const mapped: ProductInput[] = rawRows.map((r) => ({
        productCode: String(r['Product Code'] || r['productCode'] || r['Code'] || ''),
        name: String(r['Product Name'] || r['name'] || r['Name'] || ''),
        categoryId: 'general',
        categoryName: String(r['Category'] || r['category'] || 'General'),
        barcode: String(r['Barcode'] || r['barcode'] || ''),
        hsnCode: String(r['HSN Code'] || r['HSN'] || r['hsnCode'] || ''),
        unit: String(r['Unit'] || r['unit'] || 'Pcs'),
        purchasePrice: Number(r['Purchase Price'] || r['purchasePrice'] || 0),
        sellingPrice: Number(r['Selling Price'] || r['sellingPrice'] || 0),
        gstRate: Number(r['GST %'] || r['gstRate'] || r['GST'] || 18),
        taxInclusive: String(r['Tax Inclusive'] || '').toLowerCase() === 'yes',
        openingStock: Number(r['Opening Stock'] || r['openingStock'] || 0),
        minStockLevel: Number(r['Min Stock Level'] || r['minStockLevel'] || 5),
        active: true,
      }));
      const count = await bulkImportProducts(mapped, currentUser.uid, currentUser.email);
      await onRefresh();
      onNotify('success', `Imported ${count} products from ${file.name}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to parse import file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Product Catalog</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {products.length} total SKUs · Configure HSN codes, barcodes, and per-product GST rates
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {isAdmin && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleImportFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Import CSV/Excel
              </button>
              <button
                type="button"
                onClick={() => setCatModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Category
              </button>
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Product
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by product name, code, barcode, or HSN..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['active', 'inactive', 'all'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatusFilter(st);
                setPage(1);
              }}
              className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Product Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 text-left font-medium">Code / Barcode</th>
                <th className="py-2.5 px-3 text-left font-medium">Product Name</th>
                <th className="py-2.5 px-3 text-left font-medium">Category</th>
                <th className="py-2.5 px-3 text-left font-medium">HSN</th>
                <th className="py-2.5 px-3 text-right font-medium">Purchase</th>
                <th className="py-2.5 px-3 text-right font-medium">Selling</th>
                <th className="py-2.5 px-3 text-right font-medium">GST %</th>
                <th className="py-2.5 px-3 text-right font-medium">Available</th>
                <th className="py-2.5 px-3 text-left font-medium">Status</th>
                {isAdmin && <th className="py-2.5 px-3 text-right font-medium">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 10 : 9} className="py-8 text-center text-slate-500">
                    No matching products found. {isAdmin ? 'Click "Add Product" to create one.' : ''}
                  </td>
                </tr>
              ) : (
                paginated.map((p) => {
                  const stockTone =
                    p.currentStock <= 0
                      ? 'danger'
                      : p.currentStock <= p.minStockLevel
                        ? 'warning'
                        : 'success';
                  const stockLabel =
                    !p.active
                      ? 'Inactive'
                      : p.currentStock <= 0
                        ? 'Out of stock'
                        : p.currentStock <= p.minStockLevel
                          ? 'Low stock'
                          : 'In stock';

                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-num">
                        <div className="font-medium text-slate-900">{p.productCode}</div>
                        {p.barcode && <div className="text-[11px] text-slate-500">{p.barcode}</div>}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{p.name}</div>
                        <div className="text-[11px] text-slate-500">
                          Unit: {p.unit} · {p.taxInclusive ? 'Tax-Inclusive' : 'Tax-Exclusive'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{p.categoryName}</td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-700">{p.hsnCode}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-slate-700">
                        {formatINR(p.purchasePrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-medium text-slate-900">
                        {formatINR(p.sellingPrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-slate-700">
                        {p.gstRate}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900">
                        {p.currentStock} {p.unit}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusText tone={!p.active ? 'neutral' : stockTone} label={stockLabel} />
                      </td>
                      {isAdmin && (
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              title="Edit product"
                              className="p-1.5 text-slate-500 hover:text-blue-600 rounded hover:bg-blue-50"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await toggleProductActive(p, currentUser.uid, currentUser.email);
                                await onRefresh();
                                onNotify(
                                  'success',
                                  `${p.name} ${p.active ? 'deactivated' : 'activated'}.`,
                                );
                              }}
                              title={p.active ? 'Deactivate' : 'Activate'}
                              className="p-1.5 text-slate-500 hover:text-amber-600 rounded hover:bg-amber-50"
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(p)}
                              title="Delete product"
                              className="p-1.5 text-slate-500 hover:text-red-600 rounded hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 text-xs text-slate-600">
            <span>
              Page {page} of {totalPages} · {filtered.length} products
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1 border border-slate-200 rounded-md disabled:opacity-40 hover:bg-slate-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 border border-slate-200 rounded-md disabled:opacity-40 hover:bg-slate-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add/Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveProduct}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-semibold text-slate-900">
                {editingId ? 'Edit Product' : 'Add New Product'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Product ID / Code *</label>
                <input
                  required
                  value={productCode}
                  onChange={(e) => setProductCode(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Barcode</label>
                <input
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="EAN / UPC / Custom barcode"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Product Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Finolex 1.5 sqmm FR PVC Wire (90m)"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="general">General</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">HSN Code *</label>
                  <input
                    required
                    value={hsnCode}
                    onChange={(e) => setHsnCode(e.target.value)}
                    placeholder="e.g. 8544"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Unit</label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {COMMON_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Purchase Price (INR) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Selling Price (INR) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">GST Rate (%) *</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="28"
                    required
                    value={gstRate}
                    onChange={(e) => setGstRate(e.target.value)}
                    className="w-24 px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                  <div className="flex flex-wrap gap-1">
                    {COMMON_GST_RATES.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setGstRate(String(r))}
                        className={`px-2 py-1 rounded border text-[11px] font-mono-num ${
                          Number(gstRate) === r
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {r}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-5">
                <input
                  id="tax-incl"
                  type="checkbox"
                  checked={taxInclusive}
                  onChange={(e) => setTaxInclusive(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <label htmlFor="tax-incl" className="text-slate-700 font-medium">
                  Selling price is GST-inclusive
                </label>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Opening Stock</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={openingStock}
                  onChange={(e) => setOpeningStock(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Minimum Stock Alert Level
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={minStockLevel}
                  onChange={(e) => setMinStockLevel(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Product'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Category Modal */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCategory}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">New Category</h3>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Category Name *</label>
                <input
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="e.g. Electricals, Hardware, FMCG"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Description</label>
                <input
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg"
              >
                Save Category
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Delete Product</h3>
            <p className="text-xs text-slate-600">
              Permanently remove <strong>{confirmDelete.name}</strong> ({confirmDelete.productCode})?
              If this item appears on historical invoices, consider deactivating it instead.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await removeProduct(confirmDelete, currentUser.uid, currentUser.email);
                    await onRefresh();
                    onNotify('success', `Deleted ${confirmDelete.name}.`);
                  } catch (err) {
                    onNotify('error', err instanceof Error ? err.message : 'Failed to delete product.');
                  } finally {
                    setConfirmDelete(null);
                  }
                }}
                className="px-4 py-1.5 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
