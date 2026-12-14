import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  Boxes,
  Building2,
  CreditCard,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { auth, logOutUser, signInWithGoogle } from './lib/firebase';
import {
  BUSINESS_DOC_ID,
  defaultBusinessSettings,
  ensureUserAndWorkspaceBootstrap,
  fetchAllWorkspaceData,
} from './services/jpTradersService';
import type {
  AppSection,
  AppUser,
  AuditLog,
  BusinessSettings,
  Category,
  CreditNote,
  Customer,
  DebitNote,
  Expense,
  PaymentRecord,
  Product,
  Purchase,
  PurchaseItem,
  ReturnRecord,
  Sale,
  SaleItem,
  StockMovement,
  Supplier,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DashboardModule } from './components/DashboardModule';
import { ProductsModule } from './components/ProductsModule';
import { InventoryModule } from './components/InventoryModule';
import { PurchasesModule } from './components/PurchasesModule';
import { SalesModule } from './components/SalesModule';
import { BillingHistoryModule } from './components/BillingHistoryModule';
import { PartiesModule } from './components/PartiesModule';
import { ReportsModule } from './components/ReportsModule';
import { ExpensesModule, SettingsModule } from './components/ExpensesAndSettingsModule';
import { InvoiceViewerModal } from './components/InvoiceViewerModal';
import { formatINR } from './lib/gst';

const NAV_ITEMS: Array<{ id: AppSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'purchases', label: 'Purchases', icon: ShoppingBag },
  { id: 'sales', label: 'Sales', icon: ShoppingCart },
  { id: 'billing', label: 'GST Billing', icon: Receipt },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'suppliers', label: 'Suppliers', icon: Truck },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'expenses', label: 'Expenses', icon: CreditCard },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function JPTradersShell() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [authError, setAuthError] = useState('');

  const [section, setSection] = useState<AppSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [globalSearch, setGlobalSearch] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);

  // Data collections
  const [business, setBusiness] = useState<BusinessSettings>(() => ({
    id: BUSINESS_DOC_ID,
    ...defaultBusinessSettings('system'),
  }));
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [purchaseItems, setPurchaseItems] = useState<PurchaseItem[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [creditNotes, setCreditNotes] = useState<CreditNote[]>([]);
  const [debitNotes, setDebitNotes] = useState<DebitNote[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [viewerModal, setViewerModal] = useState<{
    sale: Sale;
    duplicate: boolean;
  } | null>(null);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
  }, []);

  useEffect(() => {
    if (!banner) return;
    const t = window.setTimeout(() => setBanner(null), 5000);
    return () => window.clearTimeout(t);
  }, [banner]);

  const loadWorkspace = useCallback(async (userProfile: AppUser) => {
    if (!userProfile.active) return;
    setLoadingData(true);
    try {
      const data = await fetchAllWorkspaceData(userProfile.role === 'admin');
      if (data.business) setBusiness(data.business);
      setCategories(data.categories);
      setProducts(data.products);
      setCustomers(data.customers);
      setSuppliers(data.suppliers);
      setPurchases(data.purchases);
      setPurchaseItems(data.purchaseItems);
      setSales(data.sales);
      setSaleItems(data.saleItems);
      setStockMovements(data.stockMovements);
      setPayments(data.payments);
      setReturns(data.returns);
      setExpenses(data.expenses);
      setCreditNotes(data.creditNotes);
      setDebitNotes(data.debitNotes);
      setUsers(data.users);
      setAuditLogs(data.auditLogs);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load workspace data.');
    } finally {
      setLoadingData(false);
    }
  }, [notify]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      setAuthError('');
      if (!user) {
        setAppUser(null);
        setAuthReady(true);
        return;
      }
      try {
        const profile = await ensureUserAndWorkspaceBootstrap({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
        });
        setAppUser(profile);
        setAuthReady(true);
        if (profile.active) {
          await loadWorkspace(profile);
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to verify user profile.');
        setAuthReady(true);
      }
    });
    return unsub;
  }, [loadWorkspace]);

  const refreshAll = useCallback(async () => {
    if (appUser) await loadWorkspace(appUser);
  }, [appUser, loadWorkspace]);

  const handleSaleCompleted = async (saleId: string) => {
    if (!appUser) return;
    const data = await fetchAllWorkspaceData(appUser.role === 'admin');
    if (data.business) setBusiness(data.business);
    setCategories(data.categories);
    setProducts(data.products);
    setCustomers(data.customers);
    setSuppliers(data.suppliers);
    setPurchases(data.purchases);
    setPurchaseItems(data.purchaseItems);
    setSales(data.sales);
    setSaleItems(data.saleItems);
    setStockMovements(data.stockMovements);
    setPayments(data.payments);
    setReturns(data.returns);
    setExpenses(data.expenses);
    setCreditNotes(data.creditNotes);
    setDebitNotes(data.debitNotes);
    setUsers(data.users);
    setAuditLogs(data.auditLogs);

    const createdSale = data.sales.find((s) => s.id === saleId);
    if (createdSale) {
      setViewerModal({ sale: createdSale, duplicate: false });
    }
  };

  // Real-time notifications (low stock, out of stock, pending customer/supplier balances)
  const notifications = useMemo(() => {
    const alerts: Array<{ id: string; title: string; detail: string; target: AppSection }> = [];
    const outItems = products.filter((p) => p.active && p.currentStock <= 0);
    const lowItems = products.filter(
      (p) => p.active && p.currentStock > 0 && p.currentStock <= p.minStockLevel,
    );
    if (outItems.length > 0) {
      alerts.push({
        id: 'out_stock',
        title: `${outItems.length} Out-of-Stock Products`,
        detail: outItems.slice(0, 3).map((p) => p.name).join(', '),
        target: 'inventory',
      });
    }
    if (lowItems.length > 0) {
      alerts.push({
        id: 'low_stock',
        title: `${lowItems.length} Low-Stock Products`,
        detail: lowItems.slice(0, 3).map((p) => `${p.name} (${p.currentStock})`).join(', '),
        target: 'inventory',
      });
    }
    const unpaidSales = sales.filter((s) => s.status === 'active' && s.balanceAmount > 0);
    if (unpaidSales.length > 0) {
      const totalDue = unpaidSales.reduce((a, s) => a + s.balanceAmount, 0);
      alerts.push({
        id: 'receivables',
        title: `${unpaidSales.length} Pending Customer Invoices`,
        detail: `Total receivable: ${formatINR(totalDue)}`,
        target: 'billing',
      });
    }
    if (!business.gstin || !business.address) {
      alerts.push({
        id: 'biz_profile',
        title: 'Complete GSTIN & Shop Address',
        detail: 'Add your GSTIN and address in Settings before printing tax invoices.',
        target: 'settings',
      });
    }
    return alerts;
  }, [products, sales, business]);

  // Global search results dropdown
  const globalMatches = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: Array<{
      id: string;
      kind: string;
      title: string;
      subtitle: string;
      onSelect: () => void;
    }> = [];

    for (const p of products) {
      if (
        p.name.toLowerCase().includes(q) ||
        p.productCode.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      ) {
        results.push({
          id: `p_${p.id}`,
          kind: 'Product',
          title: p.name,
          subtitle: `${p.productCode} · Stock: ${p.currentStock} ${p.unit}`,
          onSelect: () => {
            setSection('products');
            setGlobalSearch('');
          },
        });
      }
      if (results.length >= 6) break;
    }

    for (const s of sales) {
      if (
        s.invoiceNumber.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q)
      ) {
        results.push({
          id: `s_${s.id}`,
          kind: 'Invoice',
          title: s.invoiceNumber,
          subtitle: `${s.customerName} · ${formatINR(s.grandTotal)}`,
          onSelect: () => {
            setViewerModal({ sale: s, duplicate: false });
            setGlobalSearch('');
          },
        });
      }
      if (results.length >= 10) break;
    }

    for (const c of customers) {
      if (c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)) {
        results.push({
          id: `c_${c.id}`,
          kind: 'Customer',
          title: c.name,
          subtitle: `${c.state} · Bal: ${formatINR(c.pendingBalance)}`,
          onSelect: () => {
            setSection('customers');
            setGlobalSearch('');
          },
        });
      }
      if (results.length >= 12) break;
    }

    return results;
  }, [globalSearch, products, sales, customers]);

  const fullBackupPayload = useMemo(
    () => ({
      exportedAt: new Date().toISOString(),
      business,
      categories,
      products,
      customers,
      suppliers,
      purchases,
      purchase_items: purchaseItems,
      sales,
      sale_items: saleItems,
      stock_movements: stockMovements,
      payments,
      returns,
      expenses,
      credit_notes: creditNotes,
      debit_notes: debitNotes,
    }),
    [
      business,
      categories,
      products,
      customers,
      suppliers,
      purchases,
      purchaseItems,
      sales,
      saleItems,
      stockMovements,
      payments,
      returns,
      expenses,
      creditNotes,
      debitNotes,
    ],
  );

  // Auth loading state
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="text-sm text-slate-300">Initializing JP Traders workspace...</div>
      </div>
    );
  }

  // Sign-in screen
  if (!fbUser || !appUser) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-7 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">JP Traders</h1>
              <p className="text-xs text-slate-500">
                GST Inventory, Billing & Business Management · Andhra Pradesh (Code 37)
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Sign in with your verified Google account to access inventory ledgers, GST tax
            invoicing, purchase registers, and financial reports.
          </p>

          {authError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={async () => {
              setAuthError('');
              try {
                await signInWithGoogle();
              } catch (err) {
                setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
              }
            }}
            className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
          >
            Sign in with Google
          </button>
        </div>
      </div>
    );
  }

  // Pending approval screen for newly registered non-admin staff
  if (!appUser.active) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Account Pending Approval</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Signed in as <span className="font-mono-num font-medium">{appUser.email}</span>. Ask a
            JP Traders Administrator to activate your staff account under Settings → Users & Roles.
          </p>
          <button
            type="button"
            onClick={() => logOutUser()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Dark Navy Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 w-60 bg-slate-950 text-slate-100 flex flex-col border-r border-slate-800 transition-transform lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-md bg-blue-600 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4 text-white" />
            </div>
            <span className="font-semibold text-sm tracking-tight text-white truncate">
              {business.businessName}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
          <div className="text-slate-200 font-medium truncate">{appUser.displayName}</div>
          <div className="truncate font-mono-num">{appUser.email}</div>
          <div className="flex items-center justify-between pt-1">
            <span className="uppercase text-blue-400 font-medium">{appUser.role}</span>
            <button
              type="button"
              onClick={() => logOutUser()}
              className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
            >
              <LogOut className="w-3 h-3" />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="no-print h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Global Search */}
            <div className="relative w-full max-w-md">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search products, invoices, or customers..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
              />
              {globalMatches.length > 0 && (
                <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg divide-y divide-slate-100 max-h-72 overflow-y-auto z-50">
                  {globalMatches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={m.onSelect}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 truncate">
                          {m.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{m.subtitle}</div>
                      </div>
                      <span className="text-[10px] font-medium text-blue-700 shrink-0">
                        {m.kind}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={refreshAll}
              disabled={loadingData}
              title="Refresh ledger data"
              className="p-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            >
              <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                title="Alerts & notifications"
                className="relative p-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-600" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-1.5 w-80 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-50">
                  <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">
                      Workspace Alerts ({notifications.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 text-center">
                        No pending alerts.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setSection(n.target);
                            setNotifOpen(false);
                          }}
                          className="w-full text-left p-3 hover:bg-slate-50"
                        >
                          <div className="text-xs font-medium text-slate-900">{n.title}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{n.detail}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSection('sales')}
              className="hidden sm:inline-flex items-center px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap"
            >
              New Bill
            </button>
          </div>
        </header>

        {/* Feedback Banner */}
        {banner && (
          <div className="no-print px-4 lg:px-6 pt-3">
            <div
              className={`px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between ${
                banner.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <span>{banner.text}</span>
              <button type="button" onClick={() => setBanner(null)}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Active Module Viewport */}
        <main className="no-print flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {section === 'dashboard' && (
            <DashboardModule
              products={products}
              sales={sales}
              purchases={purchases}
              customers={customers}
              suppliers={suppliers}
              stockMovements={stockMovements}
              onNavigate={setSection}
              onViewSale={(sale) => setViewerModal({ sale, duplicate: false })}
            />
          )}

          {section === 'products' && (
            <ProductsModule
              products={products}
              categories={categories}
              currentUser={appUser}
              onRefresh={refreshAll}
              onNotify={notify}
            />
          )}

          {section === 'inventory' && (
            <InventoryModule
              products={products}
              stockMovements={stockMovements}
              currentUser={appUser}
              onRefresh={refreshAll}
              onNotify={notify}
            />
          )}

          {section === 'purchases' && (
            <PurchasesModule
              business={business}
              products={products}
              suppliers={suppliers}
              purchases={purchases}
              purchaseItems={purchaseItems}
              currentUser={appUser}
              onRefresh={refreshAll}
              onNotify={notify}
              onNavigateToSuppliers={() => setSection('suppliers')}
            />
          )}

          {section === 'sales' && (
            <SalesModule
              business={business}
              products={products}
              customers={customers}
              currentUser={appUser}
              onSaleCompleted={handleSaleCompleted}
              onNotify={notify}
            />
          )}

          {section === 'billing' && (
            <BillingHistoryModule
              sales={sales}
              saleItems={saleItems}
              creditNotes={creditNotes}
              debitNotes={debitNotes}
              currentUser={appUser}
              onViewSale={(sale, duplicate = false) => setViewerModal({ sale, duplicate })}
              onRefresh={refreshAll}
              onNotify={notify}
            />
          )}

          {(section === 'customers' || section === 'suppliers') && (
            <PartiesModule
              mode={section}
              customers={customers}
              suppliers={suppliers}
              currentUser={appUser}
              onRefresh={refreshAll}
              onNotify={notify}
            />
          )}

          {section === 'reports' && (
            <ReportsModule
              products={products}
              sales={sales}
              saleItems={saleItems}
              purchases={purchases}
              customers={customers}
              suppliers={suppliers}
              expenses={expenses}
              payments={payments}
              creditNotes={creditNotes}
              debitNotes={debitNotes}
            />
          )}

          {section === 'expenses' && (
            <ExpensesModule
              expenses={expenses}
              currentUser={appUser}
              onRefresh={refreshAll}
              onNotify={notify}
            />
          )}

          {section === 'settings' && (
            <SettingsModule
              business={business}
              currentUser={appUser}
              users={users}
              auditLogs={auditLogs}
              fullBackupPayload={fullBackupPayload}
              onRefresh={refreshAll}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Printable Invoice Modal (A4 + 80mm Thermal + PDF) */}
      {viewerModal && (
        <InvoiceViewerModal
          sale={viewerModal.sale}
          items={saleItems.filter((i) => i.saleId === viewerModal.sale.id)}
          business={business}
          defaultDuplicate={viewerModal.duplicate}
          onClose={() => setViewerModal(null)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <JPTradersShell />
    </ErrorBoundary>
  );
}
