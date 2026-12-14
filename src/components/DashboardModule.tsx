import { useMemo } from 'react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { ArrowRight, Plus } from 'lucide-react';
import type {
  AppSection,
  Customer,
  Product,
  Purchase,
  Sale,
  StockMovement,
  Supplier,
} from '../types';
import { formatINR, round2, todayISO } from '../lib/gst';
import { StatusText } from './StatusText';

interface DashboardModuleProps {
  products: Product[];
  sales: Sale[];
  purchases: Purchase[];
  customers: Customer[];
  suppliers: Supplier[];
  stockMovements: StockMovement[];
  onNavigate: (section: AppSection) => void;
  onViewSale: (sale: Sale) => void;
}

export function DashboardModule({
  products,
  sales,
  purchases,
  customers,
  suppliers,
  stockMovements,
  onNavigate,
  onViewSale,
}: DashboardModuleProps) {
  const today = todayISO();
  const currentMonth = today.slice(0, 7);

  const metrics = useMemo(() => {
    const activeProducts = products.filter((p) => p.active);
    const totalAvailableStock = round2(
      activeProducts.reduce((acc, p) => acc + (p.currentStock || 0), 0),
    );
    const lowStockProducts = activeProducts.filter(
      (p) => p.currentStock > 0 && p.currentStock <= p.minStockLevel,
    );
    const outOfStockProducts = activeProducts.filter((p) => p.currentStock <= 0);

    const activeSales = sales.filter((s) => s.status === 'active');
    const activePurchases = purchases.filter((p) => p.status === 'active');

    const todaysSales = round2(
      activeSales
        .filter((s) => s.invoiceDate === today)
        .reduce((acc, s) => acc + s.grandTotal, 0),
    );
    const todaysPurchases = round2(
      activePurchases
        .filter((p) => p.purchaseDate === today)
        .reduce((acc, p) => acc + p.grandTotal, 0),
    );
    const monthlyRevenue = round2(
      activeSales
        .filter((s) => s.invoiceDate.startsWith(currentMonth))
        .reduce((acc, s) => acc + s.grandTotal, 0),
    );

    const customerReceivable = round2(
      customers.reduce((acc, c) => acc + (c.pendingBalance || 0), 0),
    );
    const supplierPayable = round2(
      suppliers.reduce((acc, s) => acc + (s.outstandingBalance || 0), 0),
    );

    return {
      totalProducts: activeProducts.length,
      totalAvailableStock,
      todaysSales,
      todaysPurchases,
      monthlyRevenue,
      lowStockCount: lowStockProducts.length,
      outOfStockCount: outOfStockProducts.length,
      customerReceivable,
      supplierPayable,
      pendingPayments: round2(customerReceivable + supplierPayable),
      lowStockProducts,
      outOfStockProducts,
    };
  }, [products, sales, purchases, customers, suppliers, today, currentMonth]);

  // Daily Sales & Purchases chart (last 14 days)
  const dailyChartData = useMemo(() => {
    const days: Array<{ date: string; label: string; sales: number; purchases: number }> = [];
    const now = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate(),
      ).padStart(2, '0')}`;
      const label = `${d.getDate()} ${d.toLocaleString('en-IN', { month: 'short' })}`;
      const daySales = sales
        .filter((s) => s.status === 'active' && s.invoiceDate === iso)
        .reduce((sum, s) => sum + s.grandTotal, 0);
      const dayPurchases = purchases
        .filter((p) => p.status === 'active' && p.purchaseDate === iso)
        .reduce((sum, p) => sum + p.grandTotal, 0);
      days.push({
        date: iso,
        label,
        sales: round2(daySales),
        purchases: round2(dayPurchases),
      });
    }
    return days;
  }, [sales, purchases]);

  // Monthly Revenue vs Purchases chart (last 6 months)
  const monthlyChartData = useMemo(() => {
    const months: Array<{ key: string; label: string; revenue: number; purchases: number }> = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString('en-IN', { month: 'short', year: '2-digit' });
      const rev = sales
        .filter((s) => s.status === 'active' && s.invoiceDate.startsWith(key))
        .reduce((sum, s) => sum + s.grandTotal, 0);
      const pur = purchases
        .filter((p) => p.status === 'active' && p.purchaseDate.startsWith(key))
        .reduce((sum, p) => sum + p.grandTotal, 0);
      months.push({ key, label, revenue: round2(rev), purchases: round2(pur) });
    }
    return months;
  }, [sales, purchases]);

  // Stock Movement chart (Inward vs Outward last 10 days)
  const stockMovementChart = useMemo(() => {
    const map = new Map<string, { label: string; inward: number; outward: number }>();
    const now = new Date();
    for (let i = 9; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate(),
      ).padStart(2, '0')}`;
      const label = `${d.getDate()} ${d.toLocaleString('en-IN', { month: 'short' })}`;
      map.set(iso, { label, inward: 0, outward: 0 });
    }
    for (const m of stockMovements) {
      const slot = map.get(m.movementDate);
      if (!slot) continue;
      if (m.quantityDelta >= 0) slot.inward = round2(slot.inward + m.quantityDelta);
      else slot.outward = round2(slot.outward + Math.abs(m.quantityDelta));
    }
    return Array.from(map.values());
  }, [stockMovements]);

  const recentSales = sales.slice(0, 6);
  const recentPurchases = purchases.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Quick Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Business Overview</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            JP Traders · Andhra Pradesh (Code 37) · Live ledger totals
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New GST Invoice
          </button>
          <button
            type="button"
            onClick={() => onNavigate('purchases')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Record Purchase
          </button>
        </div>
      </div>

      {/* 8 KPI Cards (flat 1px border, tabular-nums, no nested cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">Today&apos;s Sales</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono-num">
            {formatINR(metrics.todaysSales)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Monthly revenue:{' '}
            <span className="font-mono-num text-slate-700 font-medium">
              {formatINR(metrics.monthlyRevenue)}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">Today&apos;s Purchases</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono-num">
            {formatINR(metrics.todaysPurchases)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Active invoices:{' '}
            <span className="font-mono-num text-slate-700 font-medium">
              {sales.filter((s) => s.status === 'active').length}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">Catalog & Available Stock</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono-num">
            {metrics.totalAvailableStock.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Active SKUs:{' '}
            <span className="font-mono-num text-slate-700 font-medium">
              {metrics.totalProducts}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">Pending Payments</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono-num">
            {formatINR(metrics.customerReceivable)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Supplier payable:{' '}
            <span className="font-mono-num text-slate-700 font-medium">
              {formatINR(metrics.supplierPayable)}
            </span>
          </div>
        </div>
      </div>

      {/* Stock Health Alert Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition-colors flex items-center justify-between gap-4"
        >
          <div>
            <StatusText
              tone={metrics.lowStockCount > 0 ? 'warning' : 'success'}
              label={
                metrics.lowStockCount > 0
                  ? `${metrics.lowStockCount} Low-Stock Products`
                  : 'Low-Stock Alerts Clear'
              }
            />
            <p className="text-xs text-slate-500 mt-1">
              {metrics.lowStockCount > 0
                ? metrics.lowStockProducts
                    .slice(0, 3)
                    .map((p) => `${p.name} (${p.currentStock})`)
                    .join(' · ')
                : 'All active products are above minimum stock levels.'}
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition-colors flex items-center justify-between gap-4"
        >
          <div>
            <StatusText
              tone={metrics.outOfStockCount > 0 ? 'danger' : 'success'}
              label={
                metrics.outOfStockCount > 0
                  ? `${metrics.outOfStockCount} Out-of-Stock Products`
                  : 'Zero Out-of-Stock Items'
              }
            />
            <p className="text-xs text-slate-500 mt-1">
              {metrics.outOfStockCount > 0
                ? metrics.outOfStockProducts
                    .slice(0, 3)
                    .map((p) => p.name)
                    .join(' · ')
                : 'Every active product has stock available for sale.'}
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Daily Sales & Purchases</h2>
              <p className="text-xs text-slate-500">Last 14 days (INR)</p>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dailyChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  formatter={(value) => formatINR(Number(value ?? 0))}
                  contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#cbd5e1' }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line
                  type="monotone"
                  dataKey="sales"
                  name="Sales"
                  stroke="#2563eb"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="purchases"
                  name="Purchases"
                  stroke="#0f172a"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-slate-900">Stock Movement</h2>
            <p className="text-xs text-slate-500">Inward vs Outward units (10 days)</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stockMovementChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="inward" name="Inward Qty" fill="#16a34a" radius={[3, 3, 0, 0]} />
                <Bar dataKey="outward" name="Outward Qty" fill="#dc2626" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Monthly Revenue Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-slate-900">Monthly Sales vs Purchases</h2>
          <p className="text-xs text-slate-500">6-month billing comparison</p>
        </div>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthlyChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip
                formatter={(value) => formatINR(Number(value ?? 0))}
                contentStyle={{ fontSize: 12, borderRadius: 8 }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="revenue" name="Monthly Sales" fill="#2563eb" radius={[4, 4, 0, 0]} />
              <Bar
                dataKey="purchases"
                name="Monthly Purchases"
                fill="#64748b"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Recent Sales & Recent Purchases */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Recent Sales</h2>
            <button
              type="button"
              onClick={() => onNavigate('billing')}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              View all
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 text-left font-medium">Invoice</th>
                  <th className="py-2.5 px-3 text-left font-medium">Customer</th>
                  <th className="py-2.5 px-3 text-left font-medium">Status</th>
                  <th className="py-2.5 px-3 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentSales.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500">
                      No sales recorded yet. Create your first GST invoice to see activity here.
                    </td>
                  </tr>
                ) : (
                  recentSales.map((s) => (
                    <tr
                      key={s.id}
                      onClick={() => onViewSale(s)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-2.5 px-3 font-mono-num font-medium text-blue-700">
                        {s.invoiceNumber}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800">{s.customerName}</td>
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
                      <td className="py-2.5 px-3 text-right font-mono-num font-medium text-slate-900">
                        {formatINR(s.grandTotal)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Recent Purchases</h2>
            <button
              type="button"
              onClick={() => onNavigate('purchases')}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              View all
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 text-left font-medium">Supplier Bill</th>
                  <th className="py-2.5 px-3 text-left font-medium">Supplier</th>
                  <th className="py-2.5 px-3 text-left font-medium">Payment</th>
                  <th className="py-2.5 px-3 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentPurchases.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500">
                      No purchases recorded yet. Add a supplier and record inward stock.
                    </td>
                  </tr>
                ) : (
                  recentPurchases.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-num font-medium text-slate-900">
                        {p.supplierInvoiceNumber}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800">{p.supplierName}</td>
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
                      <td className="py-2.5 px-3 text-right font-mono-num font-medium text-slate-900">
                        {formatINR(p.grandTotal)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
