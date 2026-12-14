import { useMemo, useState } from 'react';
import { ClipboardCheck, SlidersHorizontal, X } from 'lucide-react';
import type { AppUser, Product, StockMovement } from '../types';
import { formatINR, round2, todayISO } from '../lib/gst';
import { adjustStockTransaction } from '../services/jpTradersService';
import { StatusText } from './StatusText';

interface InventoryModuleProps {
  products: Product[];
  stockMovements: StockMovement[];
  currentUser: AppUser;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function InventoryModule({
  products,
  stockMovements,
  currentUser,
  onRefresh,
  onNotify,
}: InventoryModuleProps) {
  const isAdmin = currentUser.role === 'admin';
  const [tab, setTab] = useState<'balances' | 'low' | 'out' | 'ledger'>('balances');
  const [search, setSearch] = useState('');
  const [adjustModal, setAdjustModal] = useState<{
    product: Product;
    mode: 'adjustment' | 'verification';
  } | null>(null);
  const [qtyInput, setQtyInput] = useState('0');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const valuation = useMemo(() => {
    let costValue = 0;
    let retailValue = 0;
    let lowCount = 0;
    let outCount = 0;
    for (const p of products) {
      if (!p.active) continue;
      if (p.currentStock > 0) {
        costValue = round2(costValue + p.currentStock * p.purchasePrice);
        retailValue = round2(retailValue + p.currentStock * p.sellingPrice);
      }
      if (p.currentStock <= 0) outCount++;
      else if (p.currentStock <= p.minStockLevel) lowCount++;
    }
    return { costValue, retailValue, lowCount, outCount };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (tab === 'low' && !(p.active && p.currentStock > 0 && p.currentStock <= p.minStockLevel)) {
        return false;
      }
      if (tab === 'out' && !(p.active && p.currentStock <= 0)) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.productCode.toLowerCase().includes(q) ||
        p.hsnCode.toLowerCase().includes(q)
      );
    });
  }, [products, tab, search]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockMovements.filter((m) => {
      if (!q) return true;
      return (
        m.productName.toLowerCase().includes(q) ||
        m.productCode.toLowerCase().includes(q) ||
        m.referenceNumber.toLowerCase().includes(q) ||
        m.reason.toLowerCase().includes(q)
      );
    });
  }, [stockMovements, search]);

  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustModal) return;
    setSaving(true);
    try {
      await adjustStockTransaction(
        {
          productId: adjustModal.product.id,
          mode: adjustModal.mode,
          quantityDeltaOrPhysicalCount: Number(qtyInput) || 0,
          reason,
          movementDate: todayISO(),
        },
        currentUser.uid,
        currentUser.email,
      );
      await onRefresh();
      setAdjustModal(null);
      onNotify(
        'success',
        adjustModal.mode === 'verification'
          ? 'Physical stock verification recorded.'
          : 'Stock adjustment recorded in ledger.',
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Stock adjustment failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Inventory & Stock Ledger</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Available Stock = Opening + Purchases + Sales Returns − Sales − Purchase Returns ± Adjustments
          </p>
        </div>
      </div>

      {/* Valuation & Alert Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">Inventory Valuation (Cost)</div>
          <div className="mt-1 text-xl font-semibold text-slate-900 font-mono-num">
            {formatINR(valuation.costValue)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">Inventory Valuation (Retail)</div>
          <div className="mt-1 text-xl font-semibold text-slate-900 font-mono-num">
            {formatINR(valuation.retailValue)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">Low-Stock Alerts</div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-xl font-semibold text-slate-900 font-mono-num">
              {valuation.lowCount}
            </span>
            <StatusText
              tone={valuation.lowCount > 0 ? 'warning' : 'success'}
              label={valuation.lowCount > 0 ? 'Reorder needed' : 'Healthy'}
            />
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">Out-of-Stock Items</div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-xl font-semibold text-slate-900 font-mono-num">
              {valuation.outCount}
            </span>
            <StatusText
              tone={valuation.outCount > 0 ? 'danger' : 'success'}
              label={valuation.outCount > 0 ? 'Blocked for sale' : 'All stocked'}
            />
          </div>
        </div>
      </div>

      {/* Tabs & Search */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[
            { id: 'balances', label: 'All Stock' },
            { id: 'low', label: `Low Stock (${valuation.lowCount})` },
            { id: 'out', label: `Out of Stock (${valuation.outCount})` },
            { id: 'ledger', label: `Movement Ledger (${stockMovements.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by product, code, or reference..."
          className="w-full sm:w-72 px-3 py-2 text-xs border border-slate-200 rounded-lg"
        />
      </div>

      {/* Table */}
      {tab !== 'ledger' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 text-left font-medium">Product</th>
                  <th className="py-2.5 px-3 text-right font-medium">Opening</th>
                  <th className="py-2.5 px-3 text-right font-medium">Purchased</th>
                  <th className="py-2.5 px-3 text-right font-medium">Sold</th>
                  <th className="py-2.5 px-3 text-right font-medium">Returns (Net)</th>
                  <th className="py-2.5 px-3 text-right font-medium">Adj</th>
                  <th className="py-2.5 px-3 text-right font-medium">Available</th>
                  <th className="py-2.5 px-3 text-right font-medium">Min</th>
                  <th className="py-2.5 px-3 text-left font-medium">Alert</th>
                  {isAdmin && <th className="py-2.5 px-3 text-right font-medium">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={isAdmin ? 10 : 9} className="py-8 text-center text-slate-500">
                      No products match this inventory filter.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => {
                    const netReturns = round2(p.salesReturnedQty - p.purchaseReturnedQty);
                    const tone =
                      p.currentStock <= 0
                        ? 'danger'
                        : p.currentStock <= p.minStockLevel
                          ? 'warning'
                          : 'success';
                    const label =
                      p.currentStock <= 0
                        ? 'Out of stock'
                        : p.currentStock <= p.minStockLevel
                          ? 'Low stock'
                          : 'OK';

                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">{p.name}</div>
                          <div className="text-[11px] text-slate-500 font-mono-num">
                            {p.productCode} · {p.unit}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num">{p.openingStock}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">
                          +{p.purchasedQty}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-red-700">
                          -{p.soldQty}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num">
                          {netReturns >= 0 ? `+${netReturns}` : netReturns}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num">
                          {p.adjustedQty >= 0 ? `+${p.adjustedQty}` : p.adjustedQty}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900">
                          {p.currentStock}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-slate-500">
                          {p.minStockLevel}
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusText tone={tone} label={label} />
                        </td>
                        {isAdmin && (
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustModal({ product: p, mode: 'adjustment' });
                                  setQtyInput('0');
                                  setReason('');
                                }}
                                title="Stock adjustment"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-200 rounded hover:bg-slate-50"
                              >
                                <SlidersHorizontal className="w-3 h-3" />
                                Adjust
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustModal({ product: p, mode: 'verification' });
                                  setQtyInput(String(p.currentStock));
                                  setReason('Physical count verification');
                                }}
                                title="Physical stock verification"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-200 rounded hover:bg-slate-50"
                              >
                                <ClipboardCheck className="w-3 h-3" />
                                Verify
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
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 text-left font-medium">Date</th>
                  <th className="py-2.5 px-3 text-left font-medium">Product</th>
                  <th className="py-2.5 px-3 text-left font-medium">Type</th>
                  <th className="py-2.5 px-3 text-left font-medium">Reference</th>
                  <th className="py-2.5 px-3 text-right font-medium">Delta</th>
                  <th className="py-2.5 px-3 text-right font-medium">Prev → New</th>
                  <th className="py-2.5 px-3 text-left font-medium">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMovements.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No stock movements recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredMovements.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-num text-slate-600">{m.movementDate}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{m.productName}</div>
                        <div className="text-[11px] text-slate-500 font-mono-num">
                          {m.productCode}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 capitalize text-slate-700">
                        {m.movementType.replace(/_/g, ' ')}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-700">
                        {m.referenceNumber}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono-num font-semibold ${
                          m.quantityDelta >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-slate-700">
                        {m.previousStock} → {m.newStock}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{m.reason}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Adjustment / Physical Verification Modal */}
      {adjustModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveAdjustment}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {adjustModal.mode === 'verification'
                  ? 'Physical Stock Verification'
                  : 'Manual Stock Adjustment'}
              </h3>
              <button
                type="button"
                onClick={() => setAdjustModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs space-y-3">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-semibold text-slate-900">{adjustModal.product.name}</div>
                <div className="text-slate-600 mt-0.5 font-mono-num">
                  Current System Stock: {adjustModal.product.currentStock}{' '}
                  {adjustModal.product.unit}
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {adjustModal.mode === 'verification'
                    ? 'Counted Physical Stock'
                    : 'Adjustment Quantity (use negative for shrinkage/damage)'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={qtyInput}
                  onChange={(e) => setQtyInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Reason / Audit Note *</label>
                <input
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Damaged units write-off or shelf count reconciliation"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustModal(null)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? 'Recording...' : 'Record to Ledger'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
