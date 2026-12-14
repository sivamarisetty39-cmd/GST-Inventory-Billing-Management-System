import { useMemo, useState } from 'react';
import { Copy, Eye, RotateCcw, Wallet, X, Ban } from 'lucide-react';
import type {
  AppUser,
  CreditNote,
  DebitNote,
  LedgerPaymentMethod,
  Sale,
  SaleItem,
} from '../types';
import { formatINR, todayISO } from '../lib/gst';
import {
  cancelSaleTransaction,
  createSalesReturnTransaction,
  recordPartyPaymentTransaction,
} from '../services/jpTradersService';
import { StatusText } from './StatusText';

interface BillingHistoryModuleProps {
  sales: Sale[];
  saleItems: SaleItem[];
  creditNotes: CreditNote[];
  debitNotes: DebitNote[];
  currentUser: AppUser;
  onViewSale: (sale: Sale, duplicate?: boolean) => void;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function BillingHistoryModule({
  sales,
  saleItems,
  creditNotes,
  debitNotes,
  currentUser,
  onViewSale,
  onRefresh,
  onNotify,
}: BillingHistoryModuleProps) {
  const isAdmin = currentUser.role === 'admin';
  const [tab, setTab] = useState<'invoices' | 'credit_notes' | 'debit_notes'>('invoices');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'partial' | 'unpaid' | 'cancelled'>('all');
  const [saving, setSaving] = useState(false);

  // Payment collection modal
  const [payTarget, setPayTarget] = useState<Sale | null>(null);
  const [payAmt, setPayAmt] = useState('');
  const [payMethod, setPayMethod] = useState<LedgerPaymentMethod>('upi');

  // Sales Return modal
  const [returnTarget, setReturnTarget] = useState<Sale | null>(null);
  const [returnItemId, setReturnItemId] = useState('');
  const [returnQty, setReturnQty] = useState('1');
  const [returnReason, setReturnReason] = useState('');

  // Cancel Invoice modal (Admin)
  const [cancelTarget, setCancelTarget] = useState<Sale | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      if (statusFilter === 'cancelled' && s.status !== 'cancelled') return false;
      if (
        statusFilter !== 'all' &&
        statusFilter !== 'cancelled' &&
        (s.status === 'cancelled' || s.paymentStatus !== statusFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        s.invoiceNumber.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        s.customerGstin.toLowerCase().includes(q)
      );
    });
  }, [sales, search, statusFilter]);

  const handleCollectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setSaving(true);
    try {
      await recordPartyPaymentTransaction(
        {
          partyType: 'customer',
          partyId: payTarget.customerId,
          referenceType: 'sale',
          referenceId: payTarget.id,
          referenceNumber: payTarget.invoiceNumber,
          amount: Number(payAmt) || 0,
          paymentMethod: payMethod,
          paymentDate: todayISO(),
          notes: `Invoice payment for ${payTarget.invoiceNumber}`,
        },
        currentUser.uid,
        currentUser.email,
      );
      await onRefresh();
      setPayTarget(null);
      onNotify('success', 'Customer payment recorded.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleSalesReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    const item = saleItems.find((i) => i.id === returnItemId);
    if (!item) return;
    setSaving(true);
    try {
      await createSalesReturnTransaction(
        {
          sale: returnTarget,
          saleItem: item,
          quantity: Number(returnQty) || 0,
          reason: returnReason,
          returnDate: todayISO(),
        },
        currentUser.uid,
        currentUser.email,
      );
      await onRefresh();
      setReturnTarget(null);
      onNotify('success', 'Sales return recorded, stock restored, and Credit Note issued.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to record sales return.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setSaving(true);
    try {
      const items = saleItems.filter((i) => i.saleId === cancelTarget.id);
      await cancelSaleTransaction(
        cancelTarget,
        items,
        cancelReason,
        currentUser.uid,
        currentUser.email,
      );
      await onRefresh();
      setCancelTarget(null);
      onNotify('success', `Invoice ${cancelTarget.invoiceNumber} cancelled and stock restored.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to cancel invoice.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">GST Billing & Tax Invoices</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Search invoice history, print A4/Thermal originals & duplicates, issue Credit/Debit notes,
          and manage invoice cancellations
        </p>
      </div>

      {/* Tabs & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('invoices')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'invoices' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Tax Invoices ({sales.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('credit_notes')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'credit_notes' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Credit Notes ({creditNotes.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('debit_notes')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'debit_notes' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Debit Notes ({debitNotes.length})
          </button>
        </div>

        {tab === 'invoices' && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice #, customer, GSTIN..."
              className="w-64 px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">All Statuses</option>
              <option value="paid">Paid</option>
              <option value="partial">Partial</option>
              <option value="unpaid">Unpaid</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        )}
      </div>

      {tab === 'invoices' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 text-left font-medium">Invoice #</th>
                  <th className="py-2.5 px-3 text-left font-medium">Date</th>
                  <th className="py-2.5 px-3 text-left font-medium">Customer & POS</th>
                  <th className="py-2.5 px-3 text-left font-medium">Regime</th>
                  <th className="py-2.5 px-3 text-right font-medium">Taxable</th>
                  <th className="py-2.5 px-3 text-right font-medium">GST</th>
                  <th className="py-2.5 px-3 text-right font-medium">Total</th>
                  <th className="py-2.5 px-3 text-right font-medium">Balance</th>
                  <th className="py-2.5 px-3 text-left font-medium">Status</th>
                  <th className="py-2.5 px-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSales.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-500">
                      No invoices match your search criteria.
                    </td>
                  </tr>
                ) : (
                  filteredSales.map((s) => {
                    const gst = s.cgstTotal + s.sgstTotal + s.igstTotal;
                    return (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono-num font-medium text-blue-700">
                          {s.invoiceNumber}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-slate-600">
                          {s.invoiceDate}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">{s.customerName}</div>
                          <div className="text-[11px] text-slate-500">
                            {s.placeOfSupply} ({s.placeOfSupplyCode})
                            {s.customerGstin ? ` · ${s.customerGstin}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {s.supplyType === 'intra' ? 'CGST+SGST' : 'IGST'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num">
                          {formatINR(s.taxableValue)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num">
                          {formatINR(gst)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900">
                          {formatINR(s.grandTotal)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-red-700">
                          {formatINR(s.balanceAmount)}
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusText
                            tone={
                              s.status === 'cancelled'
                                ? 'danger'
                                : s.paymentStatus === 'paid'
                                  ? 'success'
                                  : s.paymentStatus === 'partial'
                                    ? 'warning'
                                    : 'danger'
                            }
                            label={s.status === 'cancelled' ? 'Cancelled' : s.paymentStatus}
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onViewSale(s, false)}
                              title="View / Print / PDF"
                              className="p-1.5 text-slate-600 hover:text-blue-700 rounded hover:bg-blue-50"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onViewSale(s, true)}
                              title="Print Duplicate Copy"
                              className="p-1.5 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-100"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            {s.status === 'active' && s.balanceAmount > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayTarget(s);
                                  setPayAmt(String(s.balanceAmount));
                                }}
                                title="Collect payment"
                                className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded"
                              >
                                <Wallet className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {s.status === 'active' && (
                              <button
                                type="button"
                                onClick={() => {
                                  const items = saleItems.filter((i) => i.saleId === s.id);
                                  setReturnTarget(s);
                                  setReturnItemId(items[0]?.id || '');
                                  setReturnQty('1');
                                  setReturnReason('');
                                }}
                                title="Sales Return / Credit Note"
                                className="p-1.5 text-amber-700 hover:bg-amber-50 rounded"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && s.status === 'active' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelTarget(s);
                                  setCancelReason('');
                                }}
                                title="Cancel Invoice (Admin)"
                                className="p-1.5 text-red-700 hover:bg-red-50 rounded"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'credit_notes' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 text-left font-medium">Credit Note #</th>
                  <th className="py-2.5 px-3 text-left font-medium">Date</th>
                  <th className="py-2.5 px-3 text-left font-medium">Ref Invoice</th>
                  <th className="py-2.5 px-3 text-left font-medium">Customer</th>
                  <th className="py-2.5 px-3 text-right font-medium">Taxable</th>
                  <th className="py-2.5 px-3 text-right font-medium">GST Reversed</th>
                  <th className="py-2.5 px-3 text-right font-medium">Total Credit</th>
                  <th className="py-2.5 px-3 text-left font-medium">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {creditNotes.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      No credit notes issued yet.
                    </td>
                  </tr>
                ) : (
                  creditNotes.map((cn) => (
                    <tr key={cn.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-num font-medium text-slate-900">
                        {cn.noteNumber}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num">{cn.noteDate}</td>
                      <td className="py-2.5 px-3 font-mono-num text-blue-700">
                        {cn.invoiceNumber}
                      </td>
                      <td className="py-2.5 px-3">{cn.customerName}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {formatINR(cn.taxableValue)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {formatINR(cn.cgstTotal + cn.sgstTotal + cn.igstTotal)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                        {formatINR(cn.totalAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{cn.reason}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'debit_notes' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 text-left font-medium">Debit Note #</th>
                  <th className="py-2.5 px-3 text-left font-medium">Date</th>
                  <th className="py-2.5 px-3 text-left font-medium">Supplier Bill</th>
                  <th className="py-2.5 px-3 text-left font-medium">Supplier</th>
                  <th className="py-2.5 px-3 text-right font-medium">Taxable</th>
                  <th className="py-2.5 px-3 text-right font-medium">GST Reversed</th>
                  <th className="py-2.5 px-3 text-right font-medium">Total Debit</th>
                  <th className="py-2.5 px-3 text-left font-medium">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {debitNotes.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      No debit notes issued yet.
                    </td>
                  </tr>
                ) : (
                  debitNotes.map((dn) => (
                    <tr key={dn.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-num font-medium text-slate-900">
                        {dn.noteNumber}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num">{dn.noteDate}</td>
                      <td className="py-2.5 px-3 font-mono-num">{dn.supplierInvoiceNumber}</td>
                      <td className="py-2.5 px-3">{dn.supplierName}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {formatINR(dn.taxableValue)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {formatINR(dn.cgstTotal + dn.sgstTotal + dn.igstTotal)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                        {formatINR(dn.totalAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{dn.reason}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Collect Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCollectPayment}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">Collect Invoice Payment</h3>
              <button type="button" onClick={() => setPayTarget(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="text-xs space-y-3">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-medium text-slate-900">{payTarget.customerName}</div>
                <div className="font-mono-num text-slate-600 mt-0.5">
                  {payTarget.invoiceNumber} · Balance Due: {formatINR(payTarget.balanceAmount)}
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
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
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
                {saving ? 'Recording...' : 'Record Receipt'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Sales Return Modal */}
      {returnTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSalesReturn}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Sales Return & Credit Note
              </h3>
              <button type="button" onClick={() => setReturnTarget(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="text-xs space-y-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Returned Product</label>
                <select
                  value={returnItemId}
                  onChange={(e) => setReturnItemId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {saleItems
                    .filter((i) => i.saleId === returnTarget.id)
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.productName} (Billed: {i.quantity} {i.unit})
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
                <label className="block font-medium text-slate-700 mb-1">Reason *</label>
                <input
                  required
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  placeholder="e.g. Defective piece or excess quantity returned"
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
                {saving ? 'Processing...' : 'Restore Stock & Issue Credit Note'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin Cancel Invoice Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCancelInvoice}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-red-700">
                Cancel Invoice {cancelTarget.invoiceNumber}
              </h3>
              <button type="button" onClick={() => setCancelTarget(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Finalized GST invoices are preserved in the ledger for compliance and never silently
              deleted. Cancelling marks the invoice as Cancelled, restores billed stock, and records
              an audit entry.
            </p>
            <div className="text-xs">
              <label className="block font-medium text-slate-700 mb-1">
                Cancellation Reason *
              </label>
              <input
                required
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Incorrect party GSTIN — reissued as new invoice"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              >
                Keep Invoice
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700"
              >
                {saving ? 'Cancelling...' : 'Confirm Cancellation'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
