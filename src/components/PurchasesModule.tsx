import { useMemo, useState } from 'react';
import { Plus, RotateCcw, Trash2, Wallet, X } from 'lucide-react';
import type {
  AppUser,
  BusinessSettings,
  LedgerPaymentMethod,
  Product,
  Purchase,
  PurchaseItem,
  Supplier,
} from '../types';
import {
  aggregateInvoiceTotals,
  calculateGstLine,
  determineSupplyType,
  formatINR,
  todayISO,
} from '../lib/gst';
import {
  createPurchaseReturnTransaction,
  createPurchaseTransaction,
  recordPartyPaymentTransaction,
  type PurchaseLineDraft,
} from '../services/jpTradersService';
import { StatusText } from './StatusText';

interface PurchasesModuleProps {
  business: BusinessSettings;
  products: Product[];
  suppliers: Supplier[];
  purchases: Purchase[];
  purchaseItems: PurchaseItem[];
  currentUser: AppUser;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onNavigateToSuppliers: () => void;
}

export function PurchasesModule({
  business,
  products,
  suppliers,
  purchases,
  purchaseItems,
  currentUser,
  onRefresh,
  onNotify,
  onNavigateToSuppliers,
}: PurchasesModuleProps) {
  const isAdmin = currentUser.role === 'admin';
  const [view, setView] = useState<'list' | 'new'>('list');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  // New Purchase Draft
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id || '');
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayISO());
  const [paymentMethod, setPaymentMethod] = useState<LedgerPaymentMethod>('bank_transfer');
  const [paidAmount, setPaidAmount] = useState('0');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<PurchaseLineDraft[]>([]);

  // Return modal
  const [returnTarget, setReturnTarget] = useState<Purchase | null>(null);
  const [returnItemId, setReturnItemId] = useState('');
  const [returnQty, setReturnQty] = useState('1');
  const [returnReason, setReturnReason] = useState('');

  // Payment modal
  const [payTarget, setPayTarget] = useState<Purchase | null>(null);
  const [payAmt, setPayAmt] = useState('');
  const [payMethod, setPayMethod] = useState<LedgerPaymentMethod>('bank_transfer');

  const selectedSupplier = suppliers.find((s) => s.id === supplierId) || suppliers[0];
  const supplyType = determineSupplyType(
    business.stateCode,
    selectedSupplier?.stateCode || business.stateCode,
  );

  const computedLines = useMemo(
    () =>
      lines.map((l) =>
        calculateGstLine({
          quantity: l.quantity,
          rate: l.rate,
          discount: l.discount,
          gstRate: l.gstRate,
          taxInclusive: false,
          supplyType,
        }),
      ),
    [lines, supplyType],
  );
  const totals = useMemo(() => aggregateInvoiceTotals(computedLines), [computedLines]);

  const addLineProduct = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    setLines((prev) => [
      ...prev,
      {
        productId: prod.id,
        quantity: 1,
        rate: prod.purchasePrice,
        discount: 0,
        gstRate: prod.gstRate,
      },
    ]);
  };

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupplier) {
      onNotify('error', 'Please add and select a supplier first.');
      return;
    }
    if (!supplierInvoiceNumber.trim()) {
      onNotify('error', 'Supplier invoice number is required.');
      return;
    }
    if (lines.length === 0) {
      onNotify('error', 'Add at least one product line.');
      return;
    }
    setSaving(true);
    try {
      await createPurchaseTransaction(
        {
          supplierId: selectedSupplier.id,
          supplierInvoiceNumber,
          purchaseDate,
          paidAmount: Number(paidAmount) || 0,
          paymentMethod,
          notes,
          items: lines,
        },
        currentUser.uid,
        currentUser.email,
      );
      await onRefresh();
      setLines([]);
      setSupplierInvoiceNumber('');
      setPaidAmount('0');
      setNotes('');
      setView('list');
      onNotify('success', 'Purchase saved and product stock increased.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save purchase.');
    } finally {
      setSaving(false);
    }
  };

  const handlePurchaseReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    const item = purchaseItems.find((i) => i.id === returnItemId);
    if (!item) return;
    setSaving(true);
    try {
      await createPurchaseReturnTransaction(
        {
          purchase: returnTarget,
          purchaseItem: item,
          quantity: Number(returnQty) || 0,
          reason: returnReason,
          returnDate: todayISO(),
        },
        currentUser.uid,
        currentUser.email,
      );
      await onRefresh();
      setReturnTarget(null);
      onNotify('success', 'Purchase return recorded, stock reduced, and Debit Note generated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to record purchase return.');
    } finally {
      setSaving(false);
    }
  };

  const handleSupplierPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setSaving(true);
    try {
      await recordPartyPaymentTransaction(
        {
          partyType: 'supplier',
          partyId: payTarget.supplierId,
          referenceType: 'purchase',
          referenceId: payTarget.id,
          referenceNumber: payTarget.supplierInvoiceNumber,
          amount: Number(payAmt) || 0,
          paymentMethod: payMethod,
          paymentDate: todayISO(),
          notes: `Settlement for ${payTarget.purchaseNumber}`,
        },
        currentUser.uid,
        currentUser.email,
      );
      await onRefresh();
      setPayTarget(null);
      onNotify('success', 'Supplier payment recorded.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setSaving(false);
    }
  };

  const filteredPurchases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((p) => {
      if (!q) return true;
      return (
        p.purchaseNumber.toLowerCase().includes(q) ||
        p.supplierInvoiceNumber.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q)
      );
    });
  }, [purchases, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Purchase Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Record inward supplier bills, input GST credits, supplier payments, and purchase returns
          </p>
        </div>
        <div className="flex items-center gap-2">
          {view === 'list' && isAdmin && (
            <button
              type="button"
              onClick={() => {
                if (suppliers.length === 0) {
                  onNavigateToSuppliers();
                  onNotify('error', 'Add a supplier first before recording a purchase.');
                  return;
                }
                setSupplierId(suppliers[0]?.id || '');
                setView('new');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
            >
              <Plus className="w-3.5 h-3.5" />
              Record Purchase
            </button>
          )}
          {view === 'new' && (
            <button
              type="button"
              onClick={() => setView('list')}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Back to Purchases
            </button>
          )}
        </div>
      </div>

      {view === 'new' ? (
        <form
          onSubmit={handleSavePurchase}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-5"
        >
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Supplier *</label>
              <select
                value={selectedSupplier?.id || ''}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.state} - {s.stateCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Supplier Invoice Number *
              </label>
              <input
                required
                value={supplierInvoiceNumber}
                onChange={(e) => setSupplierInvoiceNumber(e.target.value)}
                placeholder="e.g. SUP/26-27/084"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Purchase Date *</label>
              <input
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Input GST Regime</label>
              <div className="px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 font-medium text-slate-800">
                {supplyType === 'intra'
                  ? 'Intra-State (Input CGST + SGST)'
                  : 'Inter-State (Input IGST)'}
              </div>
            </div>
          </div>

          {/* Product Picker */}
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200">
            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  addLineProduct(e.target.value);
                  e.target.value = '';
                }
              }}
              className="flex-1 min-w-[260px] px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">+ Add product to purchase bill...</option>
              {products
                .filter((p) => p.active)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.productCode}) · Current Stock: {p.currentStock} · Rate:{' '}
                    {formatINR(p.purchasePrice)}
                  </option>
                ))}
            </select>
          </div>

          {/* Line Items */}
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3 text-left font-medium">Product</th>
                  <th className="py-2 px-3 text-right font-medium">Qty</th>
                  <th className="py-2 px-3 text-right font-medium">Rate</th>
                  <th className="py-2 px-3 text-right font-medium">Discount</th>
                  <th className="py-2 px-3 text-right font-medium">GST %</th>
                  <th className="py-2 px-3 text-right font-medium">Taxable</th>
                  <th className="py-2 px-3 text-right font-medium">Input GST</th>
                  <th className="py-2 px-3 text-right font-medium">Line Total</th>
                  <th className="py-2 px-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-6 text-center text-slate-500">
                      Select products above to populate this purchase invoice.
                    </td>
                  </tr>
                ) : (
                  lines.map((line, idx) => {
                    const prod = products.find((p) => p.id === line.productId);
                    const tax = computedLines[idx];
                    return (
                      <tr key={`${line.productId}-${idx}`}>
                        <td className="py-2 px-3 font-medium text-slate-900">
                          {prod?.name}
                          <div className="text-[11px] text-slate-500 font-mono-num">
                            HSN {prod?.hsnCode}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={line.quantity}
                            onChange={(e) => {
                              const v = Number(e.target.value) || 0;
                              setLines((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, quantity: v } : it)),
                              );
                            }}
                            className="w-20 px-2 py-1 text-right border border-slate-200 rounded font-mono-num"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={line.rate}
                            onChange={(e) => {
                              const v = Number(e.target.value) || 0;
                              setLines((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, rate: v } : it)),
                              );
                            }}
                            className="w-24 px-2 py-1 text-right border border-slate-200 rounded font-mono-num"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={line.discount}
                            onChange={(e) => {
                              const v = Number(e.target.value) || 0;
                              setLines((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, discount: v } : it)),
                              );
                            }}
                            className="w-20 px-2 py-1 text-right border border-slate-200 rounded font-mono-num"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="28"
                            value={line.gstRate}
                            onChange={(e) => {
                              const v = Number(e.target.value) || 0;
                              setLines((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, gstRate: v } : it)),
                              );
                            }}
                            className="w-16 px-2 py-1 text-right border border-slate-200 rounded font-mono-num"
                          />
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num">
                          {formatINR(tax.taxableValue)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num">
                          {formatINR(tax.gstAmount)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num font-semibold">
                          {formatINR(tax.lineTotal)}
                        </td>
                        <td className="py-2 px-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setLines((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Totals & Payment */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Payment Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as LedgerPaymentMethod)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="bank_transfer">Bank Transfer / NEFT</option>
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Amount Paid Now (INR)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                    />
                    <button
                      type="button"
                      onClick={() => setPaidAmount(String(totals.grandTotal))}
                      className="px-2.5 py-2 text-[11px] font-medium border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                    >
                      Full
                    </button>
                  </div>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Notes</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional remarks..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-1.5 text-xs font-mono-num">
              <div className="flex justify-between">
                <span className="font-sans text-slate-600">Taxable Value</span>
                <span>{formatINR(totals.taxableValue)}</span>
              </div>
              {supplyType === 'intra' ? (
                <>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-600">Input CGST</span>
                    <span>{formatINR(totals.cgstTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-600">Input SGST</span>
                    <span>{formatINR(totals.sgstTotal)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between">
                  <span className="font-sans text-slate-600">Input IGST</span>
                  <span>{formatINR(totals.igstTotal)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="font-sans text-slate-600">Round Off</span>
                <span>{totals.roundOff.toFixed(2)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-300 text-sm font-bold text-slate-900">
                <span className="font-sans">Grand Total</span>
                <span>{formatINR(totals.grandTotal)}</span>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setView('list')}
              className="px-4 py-2 text-xs border border-slate-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || lines.length === 0}
              className="px-5 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Saving Purchase...' : 'Save Purchase & Increase Stock'}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="bg-white border border-slate-200 rounded-xl p-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by purchase #, supplier invoice #, or supplier name..."
              className="w-full sm:w-80 px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 text-left font-medium">Purchase #</th>
                    <th className="py-2.5 px-3 text-left font-medium">Supplier Invoice</th>
                    <th className="py-2.5 px-3 text-left font-medium">Date</th>
                    <th className="py-2.5 px-3 text-left font-medium">Supplier</th>
                    <th className="py-2.5 px-3 text-right font-medium">Taxable</th>
                    <th className="py-2.5 px-3 text-right font-medium">Input GST</th>
                    <th className="py-2.5 px-3 text-right font-medium">Total</th>
                    <th className="py-2.5 px-3 text-right font-medium">Balance</th>
                    <th className="py-2.5 px-3 text-left font-medium">Status</th>
                    {isAdmin && <th className="py-2.5 px-3 text-right font-medium">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPurchases.length === 0 ? (
                    <tr>
                      <td colSpan={isAdmin ? 10 : 9} className="py-8 text-center text-slate-500">
                        No purchases recorded yet.
                      </td>
                    </tr>
                  ) : (
                    filteredPurchases.map((p) => {
                      const gstSum = p.cgstTotal + p.sgstTotal + p.igstTotal;
                      return (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-mono-num font-medium text-slate-900">
                            {p.purchaseNumber}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-slate-700">
                            {p.supplierInvoiceNumber}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-slate-600">
                            {p.purchaseDate}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800">{p.supplierName}</td>
                          <td className="py-2.5 px-3 text-right font-mono-num">
                            {formatINR(p.taxableValue)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num">
                            {formatINR(gstSum)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900">
                            {formatINR(p.grandTotal)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-red-700">
                            {formatINR(p.balanceAmount)}
                          </td>
                          <td className="py-2.5 px-3">
                            <StatusText
                              tone={
                                p.paymentStatus === 'paid'
                                  ? 'success'
                                  : p.paymentStatus === 'partial'
                                    ? 'warning'
                                    : 'danger'
                              }
                              label={p.paymentStatus}
                            />
                          </td>
                          {isAdmin && (
                            <td className="py-2.5 px-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                {p.balanceAmount > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPayTarget(p);
                                      setPayAmt(String(p.balanceAmount));
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-200 rounded hover:bg-slate-50"
                                  >
                                    <Wallet className="w-3 h-3" />
                                    Pay
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    const items = purchaseItems.filter(
                                      (pi) => pi.purchaseId === p.id,
                                    );
                                    setReturnTarget(p);
                                    setReturnItemId(items[0]?.id || '');
                                    setReturnQty('1');
                                    setReturnReason('');
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-200 rounded hover:bg-slate-50"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Return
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
        </>
      )}

      {/* Supplier Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSupplierPayment}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">Record Supplier Payment</h3>
              <button type="button" onClick={() => setPayTarget(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="text-xs space-y-3">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-medium text-slate-900">{payTarget.supplierName}</div>
                <div className="text-slate-600 font-mono-num mt-0.5">
                  Bill {payTarget.supplierInvoiceNumber} · Due:{' '}
                  {formatINR(payTarget.balanceAmount)}
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Amount (INR) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={payTarget.balanceAmount}
                  required
                  value={payAmt}
                  onChange={(e) => setPayAmt(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Payment Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as LedgerPaymentMethod)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg"
              >
                {saving ? 'Recording...' : 'Record Payment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Purchase Return Modal */}
      {returnTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handlePurchaseReturn}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Purchase Return & Debit Note
              </h3>
              <button type="button" onClick={() => setReturnTarget(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="text-xs space-y-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Select Item</label>
                <select
                  value={returnItemId}
                  onChange={(e) => setReturnItemId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {purchaseItems
                    .filter((pi) => pi.purchaseId === returnTarget.id)
                    .map((pi) => (
                      <option key={pi.id} value={pi.id}>
                        {pi.productName} (Purchased: {pi.quantity} {pi.unit})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Return Quantity *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={returnQty}
                  onChange={(e) => setReturnQty(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Return Reason *</label>
                <input
                  required
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  placeholder="e.g. Damaged batch returned to supplier"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReturnTarget(null)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg"
              >
                {saving ? 'Processing...' : 'Issue Debit Note'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
