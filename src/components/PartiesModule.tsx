import { useMemo, useState } from 'react';
import { Edit2, Plus, Wallet, X } from 'lucide-react';
import type {
  AppUser,
  Customer,
  LedgerPaymentMethod,
  Supplier,
} from '../types';
import { INDIAN_STATES, getStateByCode } from '../lib/indianStates';
import {
  extractStateCodeFromGstin,
  formatINR,
  isValidGstin,
  todayISO,
} from '../lib/gst';
import {
  recordPartyPaymentTransaction,
  saveCustomer,
  saveSupplier,
} from '../services/jpTradersService';
import { StatusText } from './StatusText';

interface PartiesModuleProps {
  mode: 'customers' | 'suppliers';
  customers: Customer[];
  suppliers: Supplier[];
  currentUser: AppUser;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function PartiesModule({
  mode,
  customers,
  suppliers,
  currentUser,
  onRefresh,
  onNotify,
}: PartiesModuleProps) {
  const isAdmin = currentUser.role === 'admin';
  const isCust = mode === 'customers';
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');
  const [stateCode, setStateCode] = useState('37');
  const [regType, setRegType] = useState<'registered' | 'unregistered'>('unregistered');
  const [active, setActive] = useState(true);

  const [payParty, setPayParty] = useState<{ id: string; name: string; due: number } | null>(null);
  const [payAmt, setPayAmt] = useState('');
  const [payMethod, setPayMethod] = useState<LedgerPaymentMethod>('upi');

  const openNew = () => {
    setEditingId(undefined);
    setName('');
    setPhone('');
    setAddress('');
    setGstin('');
    setStateCode('37');
    setRegType(isCust ? 'unregistered' : 'registered');
    setActive(true);
    setModalOpen(true);
  };

  const openEditCust = (c: Customer) => {
    setEditingId(c.id);
    setName(c.name);
    setPhone(c.phone);
    setAddress(c.address);
    setGstin(c.gstin);
    setStateCode(c.stateCode);
    setRegType(c.registrationType);
    setActive(c.active);
    setModalOpen(true);
  };

  const openEditSupp = (s: Supplier) => {
    setEditingId(s.id);
    setName(s.name);
    setPhone(s.phone);
    setAddress(s.address);
    setGstin(s.gstin);
    setStateCode(s.stateCode);
    setRegType(s.gstin ? 'registered' : 'unregistered');
    setActive(s.active);
    setModalOpen(true);
  };

  const handleGstinChange = (val: string) => {
    const upper = val.toUpperCase();
    setGstin(upper);
    const extracted = extractStateCodeFromGstin(upper);
    if (extracted && getStateByCode(extracted)) {
      setStateCode(extracted);
    }
    if (upper.trim().length > 0) setRegType('registered');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (gstin && !isValidGstin(gstin)) {
      onNotify('error', 'Invalid 15-character GSTIN format.');
      return;
    }
    setSaving(true);
    try {
      const stateName = getStateByCode(stateCode)?.name || 'Andhra Pradesh';
      if (isCust) {
        await saveCustomer(
          {
            id: editingId,
            name,
            phone,
            address,
            gstin,
            state: stateName,
            stateCode,
            registrationType: gstin.trim() ? 'registered' : regType,
            active,
          },
          currentUser.uid,
          currentUser.email,
        );
      } else {
        await saveSupplier(
          {
            id: editingId,
            name,
            phone,
            address,
            gstin,
            state: stateName,
            stateCode,
            active,
          },
          currentUser.uid,
          currentUser.email,
        );
      }
      await onRefresh();
      setModalOpen(false);
      onNotify('success', `${isCust ? 'Customer' : 'Supplier'} saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save record.');
    } finally {
      setSaving(false);
    }
  };

  const handlePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payParty) return;
    setSaving(true);
    try {
      await recordPartyPaymentTransaction(
        {
          partyType: isCust ? 'customer' : 'supplier',
          partyId: payParty.id,
          referenceType: 'account',
          referenceId: payParty.id,
          referenceNumber: `ON-ACC-${todayISO()}`,
          amount: Number(payAmt) || 0,
          paymentMethod: payMethod,
          paymentDate: todayISO(),
          notes: `On-account ${isCust ? 'receipt' : 'payment'} for ${payParty.name}`,
        },
        currentUser.uid,
        currentUser.email,
      );
      await onRefresh();
      setPayParty(null);
      onNotify('success', 'Account balance updated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setSaving(false);
    }
  };

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.gstin.toLowerCase().includes(q),
    );
  }, [customers, search]);

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.gstin.toLowerCase().includes(q),
    );
  }, [suppliers, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            {isCust ? 'Customer Management' : 'Supplier Management'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isCust
              ? 'Registered B2B & unregistered B2C customers, state codes, and pending receivables'
              : 'Suppliers, GSTINs, inward purchase volumes, and outstanding payables'}
          </p>
        </div>
        {(isCust || isAdmin) && (
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
          >
            <Plus className="w-3.5 h-3.5" />
            Add {isCust ? 'Customer' : 'Supplier'}
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Search ${mode} by name, phone, or GSTIN...`}
          className="w-full sm:w-80 px-3 py-2 text-xs border border-slate-200 rounded-lg"
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 text-left font-medium">Name</th>
                <th className="py-2.5 px-3 text-left font-medium">Phone</th>
                <th className="py-2.5 px-3 text-left font-medium">State</th>
                <th className="py-2.5 px-3 text-left font-medium">GSTIN / Type</th>
                <th className="py-2.5 px-3 text-right font-medium">
                  {isCust ? 'Total Purchases' : 'Total Supplied'}
                </th>
                <th className="py-2.5 px-3 text-right font-medium">
                  {isCust ? 'Pending Balance' : 'Outstanding Payable'}
                </th>
                <th className="py-2.5 px-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isCust ? (
                filteredCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No customers added yet.
                    </td>
                  </tr>
                ) : (
                  filteredCustomers.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{c.name}</div>
                        {c.address && (
                          <div className="text-[11px] text-slate-500 truncate max-w-xs">
                            {c.address}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-700">{c.phone || '—'}</td>
                      <td className="py-2.5 px-3 text-slate-700">
                        {c.state} ({c.stateCode})
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-700">
                        {c.gstin || (
                          <span className="font-sans text-slate-500 capitalize">
                            {c.registrationType}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {formatINR(c.totalPurchases)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {c.pendingBalance > 0 ? (
                          <span className="font-semibold text-red-700">
                            {formatINR(c.pendingBalance)}
                          </span>
                        ) : (
                          <StatusText tone="success" label="Settled" />
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {c.pendingBalance > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayParty({ id: c.id, name: c.name, due: c.pendingBalance });
                                setPayAmt(String(c.pendingBalance));
                              }}
                              className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded"
                              title="Record receipt"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => openEditCust(c)}
                              className="p-1.5 text-slate-500 hover:text-blue-600 rounded hover:bg-blue-50"
                              title="Edit"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )
              ) : filteredSuppliers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No suppliers added yet.
                  </td>
                </tr>
              ) : (
                filteredSuppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{s.name}</div>
                      {s.address && (
                        <div className="text-[11px] text-slate-500 truncate max-w-xs">
                          {s.address}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-700">{s.phone || '—'}</td>
                    <td className="py-2.5 px-3 text-slate-700">
                      {s.state} ({s.stateCode})
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-700">
                      {s.gstin || 'Unregistered'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num">
                      {formatINR(s.totalSupplied)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num">
                      {s.outstandingBalance > 0 ? (
                        <span className="font-semibold text-red-700">
                          {formatINR(s.outstandingBalance)}
                        </span>
                      ) : (
                        <StatusText tone="success" label="Settled" />
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {isAdmin && (
                        <div className="inline-flex items-center gap-1">
                          {s.outstandingBalance > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayParty({
                                  id: s.id,
                                  name: s.name,
                                  due: s.outstandingBalance,
                                });
                                setPayAmt(String(s.outstandingBalance));
                              }}
                              className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded"
                              title="Record payment"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditSupp(s)}
                            className="p-1.5 text-slate-500 hover:text-blue-600 rounded hover:bg-blue-50"
                            title="Edit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingId ? 'Edit' : 'Add'} {isCust ? 'Customer' : 'Supplier'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  {isCust ? 'Customer / Firm Name *' : 'Supplier / Firm Name *'}
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Phone Number</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  GSTIN (auto-sets State)
                </label>
                <input
                  value={gstin}
                  maxLength={15}
                  onChange={(e) => handleGstinChange(e.target.value)}
                  placeholder="Optional for unregistered"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num uppercase"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">State & Code *</label>
                <select
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {INDIAN_STATES.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} - {s.name}
                    </option>
                  ))}
                </select>
              </div>
              {isCust && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Registration</label>
                  <select
                    value={regType}
                    onChange={(e) =>
                      setRegType(e.target.value as 'registered' | 'unregistered')
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="unregistered">Unregistered (B2C)</option>
                    <option value="registered">Registered (B2B)</option>
                  </select>
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Address</label>
                <textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* On-Account Payment Modal */}
      {payParty && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handlePayment}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {isCust ? 'Record Customer Receipt' : 'Record Supplier Payment'}
              </h3>
              <button type="button" onClick={() => setPayParty(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="text-xs space-y-3">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-medium text-slate-900">{payParty.name}</div>
                <div className="font-mono-num text-slate-600 mt-0.5">
                  Current Balance: {formatINR(payParty.due)}
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Amount (INR) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={payAmt}
                  onChange={(e) => setPayAmt(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as LedgerPaymentMethod)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="card">Card</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayParty(null)}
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
    </div>
  );
}
