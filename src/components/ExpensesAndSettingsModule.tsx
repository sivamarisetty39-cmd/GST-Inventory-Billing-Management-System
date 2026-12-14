import { useRef, useState } from 'react';
import { Download, Plus, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import type {
  AppUser,
  AuditLog,
  BusinessSettings,
  Expense,
  LedgerPaymentMethod,
  UserRole,
} from '../types';
import { INDIAN_STATES, getStateByCode } from '../lib/indianStates';
import {
  extractStateCodeFromGstin,
  formatINR,
  isValidGstin,
  todayISO,
} from '../lib/gst';
import {
  deleteExpenseRecord,
  restoreWorkspaceBackup,
  saveBusinessSettings,
  saveExpense,
  updateUserRoleAndStatus,
} from '../services/jpTradersService';
import { StatusText } from './StatusText';

interface ExpensesModuleProps {
  expenses: Expense[];
  currentUser: AppUser;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function ExpensesModule({
  expenses,
  currentUser,
  onRefresh,
  onNotify,
}: ExpensesModuleProps) {
  const isAdmin = currentUser.role === 'admin';
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Rent & Utilities');
  const [amount, setAmount] = useState('');
  const [gstAmount, setGstAmount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<LedgerPaymentMethod>('upi');
  const [expenseDate, setExpenseDate] = useState(todayISO());
  const [vendorName, setVendorName] = useState('');
  const [notes, setNotes] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveExpense(
        {
          title,
          category,
          amount: Number(amount) || 0,
          gstAmount: Number(gstAmount) || 0,
          paymentMethod,
          expenseDate,
          vendorName,
          notes,
        },
        currentUser.uid,
        currentUser.email,
      );
      await onRefresh();
      setModalOpen(false);
      setTitle('');
      setAmount('');
      setGstAmount('0');
      setVendorName('');
      setNotes('');
      onNotify('success', 'Expense recorded.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Operating Expenses</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track rent, freight, electricity, salaries, and overhead deducted in net profit reports
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Expense
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 text-left font-medium">Date</th>
                <th className="py-2.5 px-3 text-left font-medium">Title</th>
                <th className="py-2.5 px-3 text-left font-medium">Category</th>
                <th className="py-2.5 px-3 text-left font-medium">Vendor / Payee</th>
                <th className="py-2.5 px-3 text-left font-medium">Mode</th>
                <th className="py-2.5 px-3 text-right font-medium">Amount</th>
                <th className="py-2.5 px-3 text-right font-medium">GST</th>
                {isAdmin && <th className="py-2.5 px-3 text-right font-medium">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {expenses.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 8 : 7} className="py-8 text-center text-slate-500">
                    No operating expenses recorded yet.
                  </td>
                </tr>
              ) : (
                expenses.map((ex) => (
                  <tr key={ex.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono-num">{ex.expenseDate}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">{ex.title}</td>
                    <td className="py-2.5 px-3 text-slate-700">{ex.category}</td>
                    <td className="py-2.5 px-3 text-slate-700">{ex.vendorName || '—'}</td>
                    <td className="py-2.5 px-3 uppercase text-slate-600">{ex.paymentMethod}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                      {formatINR(ex.amount)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num">
                      {formatINR(ex.gstAmount)}
                    </td>
                    {isAdmin && (
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteExpenseRecord(ex, currentUser.uid, currentUser.email);
                            await onRefresh();
                            onNotify('success', 'Expense deleted.');
                          }}
                          className="p-1.5 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">Record Expense</h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Expense Title *</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Shop Electricity Bill"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option>Rent & Utilities</option>
                  <option>Freight & Transport</option>
                  <option>Salaries & Wages</option>
                  <option>Packaging & Supplies</option>
                  <option>Maintenance</option>
                  <option>Other Overhead</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Amount (INR) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">GST Portion (INR)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={gstAmount}
                  onChange={(e) => setGstAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Payment Mode</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as LedgerPaymentMethod)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="card">Card</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Vendor / Payee</label>
                <input
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Notes</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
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
                {saving ? 'Saving...' : 'Save Expense'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

interface SettingsModuleProps {
  business: BusinessSettings;
  currentUser: AppUser;
  users: AppUser[];
  auditLogs: AuditLog[];
  fullBackupPayload: Record<string, unknown>;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function SettingsModule({
  business,
  currentUser,
  users,
  auditLogs,
  fullBackupPayload,
  onRefresh,
  onNotify,
}: SettingsModuleProps) {
  const isAdmin = currentUser.role === 'admin';
  const [tab, setTab] = useState<'business' | 'team' | 'backup' | 'audit'>('business');
  const [saving, setSaving] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  // Business form state
  const [gstin, setGstin] = useState(business.gstin);
  const [stateCode, setStateCode] = useState(business.stateCode);
  const [address, setAddress] = useState(business.address);
  const [phone, setPhone] = useState(business.phone);
  const [email, setEmail] = useState(business.email);
  const [logoDataUrl, setLogoDataUrl] = useState(business.logoDataUrl);
  const [bankName, setBankName] = useState(business.bankName);
  const [bankAccountNumber, setBankAccountNumber] = useState(business.bankAccountNumber);
  const [bankIfsc, setBankIfsc] = useState(business.bankIfsc);
  const [bankBranch, setBankBranch] = useState(business.bankBranch);
  const [signatureName, setSignatureName] = useState(business.signatureName);
  const [signatureDataUrl, setSignatureDataUrl] = useState(business.signatureDataUrl);
  const [financialYear, setFinancialYear] = useState(business.financialYear);
  const [invoicePrefix, setInvoicePrefix] = useState(business.invoicePrefix);
  const [nextInvoiceNumber, setNextInvoiceNumber] = useState(String(business.nextInvoiceNumber));
  const [allowNeg, setAllowNeg] = useState(business.allowNegativeStockException);

  const handleImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 120000) {
      onNotify('error', 'Please upload an image under 120 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setter(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (gstin && !isValidGstin(gstin)) {
      onNotify('error', 'Invalid 15-character GSTIN format.');
      return;
    }
    setSaving(true);
    try {
      const stateName = getStateByCode(stateCode)?.name || 'Andhra Pradesh';
      await saveBusinessSettings(
        {
          gstin: gstin.trim().toUpperCase(),
          state: stateName,
          stateCode,
          address: address.trim(),
          phone: phone.trim(),
          email: email.trim(),
          logoDataUrl,
          bankName: bankName.trim(),
          bankAccountNumber: bankAccountNumber.trim(),
          bankIfsc: bankIfsc.trim().toUpperCase(),
          bankBranch: bankBranch.trim(),
          signatureName: signatureName.trim(),
          signatureDataUrl,
          financialYear: financialYear.trim(),
          invoicePrefix: invoicePrefix.trim(),
          nextInvoiceNumber: Math.max(1, Number(nextInvoiceNumber) || 1),
          allowNegativeStockException: allowNeg,
        },
        currentUser.uid,
        currentUser.email,
      );
      await onRefresh();
      onNotify('success', 'JP Traders business & GST settings saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadBackup = () => {
    const blob = new Blob([JSON.stringify(fullBackupPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `JP_Traders_Backup_${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('success', 'Full database JSON backup downloaded.');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, Array<Record<string, unknown>>>;
      const count = await restoreWorkspaceBackup(parsed, currentUser.uid, currentUser.email);
      await onRefresh();
      onNotify('success', `Restored ${count} records from backup.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Invalid backup JSON file.');
    } finally {
      setSaving(false);
      if (restoreInputRef.current) restoreInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Settings, Security & Backups</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Manage JP Traders GSTIN, bank & signature details, invoice numbering, RBAC team roles, and
          database backups
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-2 flex flex-wrap gap-1">
        {[
          { id: 'business', label: 'Business & GST Settings' },
          ...(isAdmin
            ? [
                { id: 'team', label: `Users & Roles (${users.length})` },
                { id: 'backup', label: 'Backup & Recovery' },
                { id: 'audit', label: `Audit Logs (${auditLogs.length})` },
              ]
            : []),
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
              tab === t.id
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'business' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-5 text-xs"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Business Name</label>
              <input
                disabled
                value={business.businessName}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 font-semibold"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">GSTIN</label>
              <input
                disabled={!isAdmin}
                value={gstin}
                maxLength={15}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  setGstin(val);
                  const code = extractStateCodeFromGstin(val);
                  if (code && getStateByCode(code)) setStateCode(code);
                }}
                placeholder="Enter your 15-digit GSTIN"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num uppercase"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Registration State & Code
              </label>
              <select
                disabled={!isAdmin}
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

            <div className="md:col-span-3">
              <label className="block font-medium text-slate-700 mb-1">Shop Address</label>
              <textarea
                disabled={!isAdmin}
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Enter registered JP Traders shop address"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Phone Number</label>
              <input
                disabled={!isAdmin}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Business Email</label>
              <input
                disabled={!isAdmin}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Financial Year</label>
              <input
                disabled={!isAdmin}
                value={financialYear}
                onChange={(e) => setFinancialYear(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Invoice Prefix</label>
              <input
                disabled={!isAdmin}
                value={invoicePrefix}
                onChange={(e) => setInvoicePrefix(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Next Invoice Number
              </label>
              <input
                disabled={!isAdmin}
                type="number"
                min="1"
                value={nextInvoiceNumber}
                onChange={(e) => setNextInvoiceNumber(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
              />
            </div>
            <div className="flex items-center pt-5">
              <label className="inline-flex items-center gap-2 font-medium text-slate-700">
                <input
                  disabled={!isAdmin}
                  type="checkbox"
                  checked={allowNeg}
                  onChange={(e) => setAllowNeg(e.target.checked)}
                />
                Allow Admin negative-stock override on sales
              </label>
            </div>
          </div>

          {/* Bank Details */}
          <div className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-4 font-semibold text-slate-900">
              Bank Details (Printed on Tax Invoices)
            </div>
            <input
              disabled={!isAdmin}
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              placeholder="Bank Name"
              className="px-3 py-2 border border-slate-200 rounded-lg"
            />
            <input
              disabled={!isAdmin}
              value={bankAccountNumber}
              onChange={(e) => setBankAccountNumber(e.target.value)}
              placeholder="Account Number"
              className="px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
            />
            <input
              disabled={!isAdmin}
              value={bankIfsc}
              onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
              placeholder="IFSC Code"
              className="px-3 py-2 border border-slate-200 rounded-lg font-mono-num uppercase"
            />
            <input
              disabled={!isAdmin}
              value={bankBranch}
              onChange={(e) => setBankBranch(e.target.value)}
              placeholder="Branch Name"
              className="px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>

          {/* Logo & Signature */}
          <div className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Business Logo</label>
              <input
                disabled={!isAdmin}
                type="file"
                accept="image/*"
                onChange={(e) => handleImageUpload(e, setLogoDataUrl)}
                className="block w-full text-xs text-slate-600"
              />
              {logoDataUrl && (
                <img src={logoDataUrl} alt="Logo preview" className="h-12 mt-2 border rounded p-1" />
              )}
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Authorized Signatory Name
              </label>
              <input
                disabled={!isAdmin}
                value={signatureName}
                onChange={(e) => setSignatureName(e.target.value)}
                placeholder="e.g. Proprietor / Manager"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Invoice Signature Image
              </label>
              <input
                disabled={!isAdmin}
                type="file"
                accept="image/*"
                onChange={(e) => handleImageUpload(e, setSignatureDataUrl)}
                className="block w-full text-xs text-slate-600"
              />
              {signatureDataUrl && (
                <img
                  src={signatureDataUrl}
                  alt="Signature preview"
                  className="h-10 mt-2 border rounded p-1"
                />
              )}
            </div>
          </div>

          {isAdmin && (
            <div className="flex justify-end pt-3 border-t border-slate-200">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Business Settings'}
              </button>
            </div>
          )}
        </form>
      )}

      {tab === 'team' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 text-xs text-slate-600 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              New team members who sign in with Google appear here as inactive Staff until an
              Administrator activates their account.
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 text-left font-medium">User</th>
                  <th className="py-2.5 px-3 text-left font-medium">Email</th>
                  <th className="py-2.5 px-3 text-left font-medium">Role</th>
                  <th className="py-2.5 px-3 text-left font-medium">Status</th>
                  <th className="py-2.5 px-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 px-3 font-medium text-slate-900">{u.displayName}</td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">{u.email}</td>
                    <td className="py-2.5 px-3">
                      <select
                        disabled={u.uid === currentUser.uid}
                        value={u.role}
                        onChange={async (e) => {
                          await updateUserRoleAndStatus(
                            u,
                            e.target.value as UserRole,
                            u.active,
                            currentUser.uid,
                            currentUser.email,
                          );
                          await onRefresh();
                          onNotify('success', `Updated role for ${u.email}.`);
                        }}
                        className="px-2 py-1 border border-slate-200 rounded bg-white text-xs"
                      >
                        <option value="admin">Admin</option>
                        <option value="staff">Staff</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusText
                        tone={u.active ? 'success' : 'warning'}
                        label={u.active ? 'Active' : 'Pending Approval'}
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {u.uid !== currentUser.uid && (
                        <button
                          type="button"
                          onClick={async () => {
                            await updateUserRoleAndStatus(
                              u,
                              u.role,
                              !u.active,
                              currentUser.uid,
                              currentUser.email,
                            );
                            await onRefresh();
                            onNotify(
                              'success',
                              `${u.email} ${u.active ? 'suspended' : 'activated'}.`,
                            );
                          }}
                          className="px-3 py-1 text-xs border border-slate-200 rounded-md hover:bg-slate-50"
                        >
                          {u.active ? 'Suspend' : 'Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'backup' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
          <h3 className="text-sm font-semibold text-slate-900">
            Database Backup & Point-in-Time Recovery
          </h3>
          <p className="text-slate-600">
            Download a complete JSON snapshot of products, categories, customers, suppliers,
            purchases, invoices, stock movements, payments, returns, notes, and expenses, or restore
            from a verified snapshot.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
            >
              <Download className="w-3.5 h-3.5" />
              Download Full JSON Backup
            </button>
            <input
              ref={restoreInputRef}
              type="file"
              accept=".json"
              onChange={handleRestoreFile}
              className="hidden"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => restoreInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              <Upload className="w-3.5 h-3.5" />
              {saving ? 'Restoring...' : 'Restore from JSON Backup'}
            </button>
          </div>
        </div>
      )}

      {tab === 'audit' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 text-left font-medium">Actor</th>
                  <th className="py-2.5 px-3 text-left font-medium">Action</th>
                  <th className="py-2.5 px-3 text-left font-medium">Entity</th>
                  <th className="py-2.5 px-3 text-left font-medium">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      No audit events logged yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-num text-slate-700">
                        {log.actorEmail}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num font-medium text-slate-900">
                        {log.action}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {log.entityType} ({log.entityId})
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{log.summary}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
