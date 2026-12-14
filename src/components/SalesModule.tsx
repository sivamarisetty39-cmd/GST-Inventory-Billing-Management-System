import { useMemo, useState } from 'react';
import { Barcode, Plus, Search, Trash2, AlertTriangle } from 'lucide-react';
import type {
  AppUser,
  BusinessSettings,
  Customer,
  PaymentMethod,
  Product,
  Sale,
} from '../types';
import { INDIAN_STATES, getStateByCode } from '../lib/indianStates';
import {
  aggregateInvoiceTotals,
  amountToIndianWords,
  calculateGstLine,
  determineSupplyType,
  formatINR,
  isValidGstin,
  todayISO,
} from '../lib/gst';
import { createSaleTransaction, type SaleLineDraft } from '../services/jpTradersService';

interface SalesModuleProps {
  business: BusinessSettings;
  products: Product[];
  customers: Customer[];
  currentUser: AppUser;
  onSaleCompleted: (saleId: string, invoiceNumber: string) => Promise<void>;
  onOpenInvoiceAfterRefresh?: (sale: Sale) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function SalesModule({
  business,
  products,
  customers,
  currentUser,
  onSaleCompleted,
  onNotify,
}: SalesModuleProps) {
  const isAdmin = currentUser.role === 'admin';
  const [barcodeInput, setBarcodeInput] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [customInvoiceNo, setCustomInvoiceNo] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [walkInName, setWalkInName] = useState('Walk-in Customer');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [walkInAddress, setWalkInAddress] = useState('');
  const [walkInGstin, setWalkInGstin] = useState('');
  const [placeOfSupplyCode, setPlaceOfSupplyCode] = useState(business.stateCode || '37');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [paidAmountInput, setPaidAmountInput] = useState('');
  const [approveStockException, setApproveStockException] = useState(false);
  const [lines, setLines] = useState<SaleLineDraft[]>([]);
  const [saving, setSaving] = useState(false);

  const selectedCustomer = customers.find((c) => c.id === customerId) || null;
  const effectivePosCode = selectedCustomer ? selectedCustomer.stateCode : placeOfSupplyCode;
  const effectivePosState = getStateByCode(effectivePosCode)?.name || business.state;
  const supplyType = determineSupplyType(business.stateCode, effectivePosCode);

  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);

  const searchMatches = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return activeProducts.slice(0, 8);
    return activeProducts
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.productCode.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          p.hsnCode.toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [activeProducts, productSearch]);

  const addProductToCart = (prod: Product) => {
    if (prod.currentStock <= 0 && !(isAdmin && business.allowNegativeStockException)) {
      onNotify('error', `"${prod.name}" is out of stock (0 ${prod.unit}).`);
      return;
    }
    setLines((prev) => {
      const existingIdx = prev.findIndex((l) => l.productId === prod.id);
      if (existingIdx >= 0) {
        return prev.map((l, idx) =>
          idx === existingIdx ? { ...l, quantity: l.quantity + 1 } : l,
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          quantity: 1,
          rate: prod.sellingPrice,
          discount: 0,
          gstRate: prod.gstRate,
          taxInclusive: prod.taxInclusive,
        },
      ];
    });
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = barcodeInput.trim().toLowerCase();
    if (!code) return;
    const matched = activeProducts.find(
      (p) => p.barcode.toLowerCase() === code || p.productCode.toLowerCase() === code,
    );
    if (!matched) {
      onNotify('error', `No active product matches barcode "${barcodeInput.trim()}".`);
      return;
    }
    addProductToCart(matched);
    setBarcodeInput('');
  };

  const lineResults = useMemo(
    () =>
      lines.map((l) =>
        calculateGstLine({
          quantity: l.quantity,
          rate: l.rate,
          discount: l.discount,
          gstRate: l.gstRate,
          taxInclusive: l.taxInclusive,
          supplyType,
        }),
      ),
    [lines, supplyType],
  );

  const totals = useMemo(() => aggregateInvoiceTotals(lineResults), [lineResults]);

  const stockViolations = useMemo(() => {
    const violations: string[] = [];
    for (const l of lines) {
      const prod = products.find((p) => p.id === l.productId);
      if (prod && l.quantity > prod.currentStock) {
        violations.push(`${prod.name} (Avail: ${prod.currentStock}, Req: ${l.quantity})`);
      }
    }
    return violations;
  }, [lines, products]);

  const effectivePaid =
    paymentMethod === 'credit'
      ? 0
      : paidAmountInput === ''
        ? totals.grandTotal
        : Math.min(totals.grandTotal, Math.max(0, Number(paidAmountInput) || 0));

  const nextAutoNo = `${business.invoicePrefix}${String(business.nextInvoiceNumber).padStart(4, '0')}`;

  const handleSubmitSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lines.length === 0) {
      onNotify('error', 'Add at least one product to the invoice.');
      return;
    }
    if (!selectedCustomer && walkInGstin && !isValidGstin(walkInGstin)) {
      onNotify('error', 'Customer GSTIN format is invalid (15 characters expected).');
      return;
    }
    if (
      stockViolations.length > 0 &&
      !(isAdmin && business.allowNegativeStockException && approveStockException)
    ) {
      onNotify(
        'error',
        `Stock insufficient for: ${stockViolations.join(', ')}. Reduce quantity or enable admin stock exception.`,
      );
      return;
    }

    setSaving(true);
    try {
      const res = await createSaleTransaction(
        {
          invoiceDate,
          customInvoiceNumber: customInvoiceNo.trim() || undefined,
          customerId: selectedCustomer ? selectedCustomer.id : '',
          customerName: selectedCustomer ? selectedCustomer.name : walkInName,
          customerPhone: selectedCustomer ? selectedCustomer.phone : walkInPhone,
          customerAddress: selectedCustomer ? selectedCustomer.address : walkInAddress,
          customerGstin: selectedCustomer ? selectedCustomer.gstin : walkInGstin,
          placeOfSupply: effectivePosState,
          placeOfSupplyCode: effectivePosCode,
          paymentMethod,
          paidAmount: effectivePaid,
          approveStockException,
          isAdmin,
          items: lines,
        },
        currentUser.uid,
        currentUser.email,
      );
      setLines([]);
      setCustomInvoiceNo('');
      setPaidAmountInput('');
      setApproveStockException(false);
      await onSaleCompleted(res.saleId, res.invoiceNumber);
      onNotify('success', `GST Invoice ${res.invoiceNumber} generated and stock updated.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to finalize sale.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Sales & GST Billing</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Next Invoice: <span className="font-mono-num font-medium">{nextAutoNo}</span> ·{' '}
            {supplyType === 'intra'
              ? `Intra-State (${business.state} → ${effectivePosState}: CGST + SGST)`
              : `Inter-State (${business.state} → ${effectivePosState}: IGST)`}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Product Scanner & Catalog Picker */}
        <div className="xl:col-span-4 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <form onSubmit={handleBarcodeSubmit} className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                <Barcode className="w-3.5 h-3.5 text-slate-500" />
                Barcode / SKU Scan
              </label>
              <div className="flex gap-2">
                <input
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  placeholder="Scan barcode & press Enter..."
                  className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono-num"
                />
                <button
                  type="submit"
                  className="px-3 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                >
                  Add
                </button>
              </div>
            </form>

            <div className="pt-2 border-t border-slate-200 space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Search products by name, HSN, code..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                {searchMatches.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No active products match your search.
                  </p>
                ) : (
                  searchMatches.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addProductToCart(p)}
                      className="w-full text-left py-2.5 px-2 hover:bg-slate-50 rounded flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 truncate">{p.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono-num">
                          {p.productCode} · HSN {p.hsnCode} · GST {p.gstRate}% · Stock:{' '}
                          <span
                            className={
                              p.currentStock <= 0
                                ? 'text-red-600 font-semibold'
                                : 'text-slate-700'
                            }
                          >
                            {p.currentStock} {p.unit}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-semibold font-mono-num text-slate-900">
                          {formatINR(p.sellingPrice)}
                        </div>
                        <span className="inline-flex items-center gap-0.5 text-[11px] text-blue-600 font-medium">
                          <Plus className="w-3 h-3" /> Add
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Invoice Form & Cart */}
        <form onSubmit={handleSubmitSale} className="xl:col-span-8 space-y-4">
          {/* Customer & Supply Details */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Customer</label>
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Walk-in / Unregistered Customer</option>
                  {customers
                    .filter((c) => c.active)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.state} - {c.stateCode})
                        {c.gstin ? ` · ${c.gstin}` : ''}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Invoice Date *</label>
                <input
                  type="date"
                  required
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Invoice # (auto if blank)
                </label>
                <input
                  value={customInvoiceNo}
                  onChange={(e) => setCustomInvoiceNo(e.target.value)}
                  placeholder={nextAutoNo}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
            </div>

            {!selectedCustomer && (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Customer Name</label>
                  <input
                    value={walkInName}
                    onChange={(e) => setWalkInName(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    value={walkInPhone}
                    onChange={(e) => setWalkInPhone(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Place of Supply *
                  </label>
                  <select
                    value={placeOfSupplyCode}
                    onChange={(e) => setPlaceOfSupplyCode(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
                  >
                    {INDIAN_STATES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} - {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Customer GSTIN (if B2B)
                  </label>
                  <input
                    value={walkInGstin}
                    onChange={(e) => setWalkInGstin(e.target.value.toUpperCase())}
                    maxLength={15}
                    placeholder="Optional"
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-mono-num uppercase"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Line Items Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 text-left font-medium">Product</th>
                    <th className="py-2.5 px-2 text-right font-medium">Qty</th>
                    <th className="py-2.5 px-2 text-right font-medium">Rate</th>
                    <th className="py-2.5 px-2 text-right font-medium">Disc</th>
                    <th className="py-2.5 px-2 text-center font-medium">Incl?</th>
                    <th className="py-2.5 px-2 text-right font-medium">GST%</th>
                    <th className="py-2.5 px-2 text-right font-medium">Taxable</th>
                    <th className="py-2.5 px-2 text-right font-medium">Tax</th>
                    <th className="py-2.5 px-3 text-right font-medium">Total</th>
                    <th className="py-2.5 px-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-slate-500">
                        Scan a barcode or click any product on the left to build this GST invoice.
                      </td>
                    </tr>
                  ) : (
                    lines.map((line, idx) => {
                      const prod = products.find((p) => p.id === line.productId);
                      const tax = lineResults[idx];
                      const overStock = prod ? line.quantity > prod.currentStock : false;
                      return (
                        <tr key={`${line.productId}-${idx}`}>
                          <td className="py-2 px-3">
                            <div className="font-medium text-slate-900">{prod?.name}</div>
                            <div className="text-[11px] font-mono-num text-slate-500">
                              HSN {prod?.hsnCode} · Avail: {prod?.currentStock ?? 0} {prod?.unit}
                              {overStock && (
                                <span className="text-red-600 font-semibold ml-1">
                                  (Exceeds stock)
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-2 text-right">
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
                              className="w-16 px-2 py-1 text-right border border-slate-200 rounded font-mono-num"
                            />
                          </td>
                          <td className="py-2 px-2 text-right">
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
                              className="w-20 px-2 py-1 text-right border border-slate-200 rounded font-mono-num"
                            />
                          </td>
                          <td className="py-2 px-2 text-right">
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
                              className="w-16 px-2 py-1 text-right border border-slate-200 rounded font-mono-num"
                            />
                          </td>
                          <td className="py-2 px-2 text-center">
                            <input
                              type="checkbox"
                              checked={line.taxInclusive}
                              onChange={(e) => {
                                const v = e.target.checked;
                                setLines((prev) =>
                                  prev.map((it, i) =>
                                    i === idx ? { ...it, taxInclusive: v } : it,
                                  ),
                                );
                              }}
                              title="Tax-inclusive pricing"
                            />
                          </td>
                          <td className="py-2 px-2 text-right">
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
                              className="w-14 px-1.5 py-1 text-right border border-slate-200 rounded font-mono-num"
                            />
                          </td>
                          <td className="py-2 px-2 text-right font-mono-num">
                            {tax.taxableValue.toFixed(2)}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-num">
                            {tax.gstAmount.toFixed(2)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono-num font-semibold text-slate-900">
                            {tax.lineTotal.toFixed(2)}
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
          </div>

          {stockViolations.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 space-y-2">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Requested quantity exceeds available stock: {stockViolations.join(' · ')}</span>
              </div>
              {isAdmin && business.allowNegativeStockException ? (
                <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={approveStockException}
                    onChange={(e) => setApproveStockException(e.target.checked)}
                  />
                  Approve Admin Negative-Stock Override for this invoice
                </label>
              ) : (
                <p className="text-[11px] text-amber-800">
                  Sales cannot exceed available stock unless an Administrator enables negative-stock
                  exceptions in Settings.
                </p>
              )}
            </div>
          )}

          {/* Payment & Totals */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
              <div className="font-semibold text-slate-900">Payment Details</div>
              <div className="flex flex-wrap gap-1.5">
                {(['cash', 'upi', 'card', 'credit', 'split'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(m);
                      if (m === 'credit') setPaidAmountInput('0');
                      else setPaidAmountInput('');
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border uppercase transition-colors ${
                      paymentMethod === m
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              {paymentMethod !== 'credit' && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Amount Paid (leave blank for full {formatINR(totals.grandTotal)})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={totals.grandTotal}
                    value={paidAmountInput}
                    onChange={(e) => setPaidAmountInput(e.target.value)}
                    placeholder={String(totals.grandTotal)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
              )}

              <div className="pt-1 text-[11px] text-slate-500">
                <span className="font-medium text-slate-700">In Words: </span>
                {amountToIndianWords(totals.grandTotal)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs font-mono-num">
              <div className="flex justify-between">
                <span className="font-sans text-slate-600">Taxable Value</span>
                <span>{formatINR(totals.taxableValue)}</span>
              </div>
              {supplyType === 'intra' ? (
                <>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-600">CGST</span>
                    <span>{formatINR(totals.cgstTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-600">SGST</span>
                    <span>{formatINR(totals.sgstTotal)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between">
                  <span className="font-sans text-slate-600">IGST</span>
                  <span>{formatINR(totals.igstTotal)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="font-sans text-slate-600">Round Off</span>
                <span>{totals.roundOff.toFixed(2)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 text-base font-bold text-slate-900">
                <span className="font-sans">Grand Total</span>
                <span>{formatINR(totals.grandTotal)}</span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span className="font-sans">Paying Now</span>
                <span>{formatINR(effectivePaid)}</span>
              </div>
              <div className="flex justify-between text-red-700">
                <span className="font-sans">Balance Due</span>
                <span>{formatINR(Math.max(0, totals.grandTotal - effectivePaid))}</span>
              </div>

              <button
                type="submit"
                disabled={saving || lines.length === 0}
                className="w-full mt-3 py-2.5 px-4 text-xs font-semibold font-sans text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                {saving ? 'Generating Invoice...' : 'Generate GST Tax Invoice & Update Stock'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
