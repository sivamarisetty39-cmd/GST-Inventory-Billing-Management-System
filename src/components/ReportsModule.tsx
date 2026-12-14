import { useMemo, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import type {
  CreditNote,
  Customer,
  DebitNote,
  Expense,
  PaymentRecord,
  Product,
  Purchase,
  Sale,
  SaleItem,
  Supplier,
} from '../types';
import { formatINR, round2, todayISO } from '../lib/gst';
import { exportReportPdf, exportSheetExcel } from '../lib/pdfExport';

interface ReportsModuleProps {
  products: Product[];
  sales: Sale[];
  saleItems: SaleItem[];
  purchases: Purchase[];
  customers: Customer[];
  suppliers: Supplier[];
  expenses: Expense[];
  payments: PaymentRecord[];
  creditNotes: CreditNote[];
  debitNotes: DebitNote[];
}

type ReportKey =
  | 'daily_sales'
  | 'weekly_sales'
  | 'monthly_sales'
  | 'annual_sales'
  | 'purchases'
  | 'product_sales'
  | 'available_stock'
  | 'low_stock'
  | 'profit_margin'
  | 'customer_outstanding'
  | 'supplier_outstanding'
  | 'gst_summary'
  | 'output_tax'
  | 'input_tax';

const REPORT_LIST: Array<{ key: ReportKey; label: string }> = [
  { key: 'daily_sales', label: 'Daily Sales' },
  { key: 'weekly_sales', label: 'Weekly Sales' },
  { key: 'monthly_sales', label: 'Monthly Sales' },
  { key: 'annual_sales', label: 'Annual Sales' },
  { key: 'purchases', label: 'Purchase Report' },
  { key: 'product_sales', label: 'Product-Wise Sales' },
  { key: 'available_stock', label: 'Available Stock' },
  { key: 'low_stock', label: 'Low-Stock Report' },
  { key: 'profit_margin', label: 'Profit & Margin' },
  { key: 'customer_outstanding', label: 'Customer Outstanding' },
  { key: 'supplier_outstanding', label: 'Supplier Outstanding' },
  { key: 'gst_summary', label: 'GST Tax Summary' },
  { key: 'output_tax', label: 'Output Tax Summary' },
  { key: 'input_tax', label: 'Input Tax Summary' },
];

export function ReportsModule({
  products,
  sales,
  saleItems,
  purchases,
  customers,
  suppliers,
  expenses,
  payments,
  creditNotes,
  debitNotes,
}: ReportsModuleProps) {
  const today = todayISO();
  const [selectedReport, setSelectedReport] = useState<ReportKey>('daily_sales');
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [toDate, setToDate] = useState(today);

  const activeSales = useMemo(
    () => sales.filter((s) => s.status === 'active'),
    [sales],
  );
  const activePurchases = useMemo(
    () => purchases.filter((p) => p.status === 'active'),
    [purchases],
  );

  const reportData = useMemo(() => {
    const inRange = (d: string) => d >= fromDate && d <= toDate;

    const sevenDaysAgo = (() => {
      const dt = new Date();
      dt.setDate(dt.getDate() - 6);
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate(),
      ).padStart(2, '0')}`;
    })();
    const curMonth = today.slice(0, 7);
    const curYear = today.slice(0, 4);

    if (selectedReport === 'daily_sales') {
      const list = activeSales.filter((s) => s.invoiceDate === today);
      return {
        title: `Daily Sales Report (${today})`,
        headers: ['Invoice #', 'Customer', 'Regime', 'Taxable', 'GST', 'Total', 'Paid', 'Status'],
        rows: list.map((s) => [
          s.invoiceNumber,
          s.customerName,
          s.supplyType.toUpperCase(),
          round2(s.taxableValue),
          round2(s.cgstTotal + s.sgstTotal + s.igstTotal),
          round2(s.grandTotal),
          round2(s.paidAmount),
          s.paymentStatus.toUpperCase(),
        ]),
      };
    }

    if (selectedReport === 'weekly_sales') {
      const list = activeSales.filter((s) => s.invoiceDate >= sevenDaysAgo && s.invoiceDate <= today);
      return {
        title: `Weekly Sales Report (${sevenDaysAgo} to ${today})`,
        headers: ['Date', 'Invoice #', 'Customer', 'Taxable', 'GST', 'Total', 'Balance'],
        rows: list.map((s) => [
          s.invoiceDate,
          s.invoiceNumber,
          s.customerName,
          round2(s.taxableValue),
          round2(s.cgstTotal + s.sgstTotal + s.igstTotal),
          round2(s.grandTotal),
          round2(s.balanceAmount),
        ]),
      };
    }

    if (selectedReport === 'monthly_sales') {
      const list = activeSales.filter((s) => s.invoiceDate.startsWith(curMonth));
      return {
        title: `Monthly Sales Report (${curMonth})`,
        headers: ['Date', 'Invoice #', 'Customer', 'Taxable', 'CGST', 'SGST', 'IGST', 'Grand Total'],
        rows: list.map((s) => [
          s.invoiceDate,
          s.invoiceNumber,
          s.customerName,
          round2(s.taxableValue),
          round2(s.cgstTotal),
          round2(s.sgstTotal),
          round2(s.igstTotal),
          round2(s.grandTotal),
        ]),
      };
    }

    if (selectedReport === 'annual_sales') {
      const byMonth = new Map<string, { count: number; taxable: number; gst: number; total: number }>();
      for (const s of activeSales.filter((x) => x.invoiceDate.startsWith(curYear))) {
        const m = s.invoiceDate.slice(0, 7);
        const cur = byMonth.get(m) ?? { count: 0, taxable: 0, gst: 0, total: 0 };
        cur.count++;
        cur.taxable = round2(cur.taxable + s.taxableValue);
        cur.gst = round2(cur.gst + s.cgstTotal + s.sgstTotal + s.igstTotal);
        cur.total = round2(cur.total + s.grandTotal);
        byMonth.set(m, cur);
      }
      return {
        title: `Annual Sales Report (${curYear})`,
        headers: ['Month', 'Invoices', 'Taxable Value', 'GST Collected', 'Total Sales'],
        rows: Array.from(byMonth.entries()).map(([m, v]) => [
          m,
          v.count,
          v.taxable,
          v.gst,
          v.total,
        ]),
      };
    }

    if (selectedReport === 'purchases') {
      const list = activePurchases.filter((p) => inRange(p.purchaseDate));
      return {
        title: `Purchase Report (${fromDate} to ${toDate})`,
        headers: ['Date', 'Purchase #', 'Supplier Inv', 'Supplier', 'Taxable', 'Input GST', 'Total', 'Balance'],
        rows: list.map((p) => [
          p.purchaseDate,
          p.purchaseNumber,
          p.supplierInvoiceNumber,
          p.supplierName,
          round2(p.taxableValue),
          round2(p.cgstTotal + p.sgstTotal + p.igstTotal),
          round2(p.grandTotal),
          round2(p.balanceAmount),
        ]),
      };
    }

    if (selectedReport === 'product_sales') {
      const validIds = new Set(activeSales.filter((s) => inRange(s.invoiceDate)).map((s) => s.id));
      const map = new Map<string, { name: string; hsn: string; qty: number; taxable: number; total: number }>();
      for (const it of saleItems) {
        if (!validIds.has(it.saleId)) continue;
        const cur = map.get(it.productId) ?? {
          name: it.productName,
          hsn: it.hsnCode,
          qty: 0,
          taxable: 0,
          total: 0,
        };
        cur.qty = round2(cur.qty + it.quantity);
        cur.taxable = round2(cur.taxable + it.taxableValue);
        cur.total = round2(cur.total + it.lineTotal);
        map.set(it.productId, cur);
      }
      return {
        title: `Product-Wise Sales Report (${fromDate} to ${toDate})`,
        headers: ['Product', 'HSN', 'Qty Sold', 'Taxable Revenue', 'Invoice Value'],
        rows: Array.from(map.values()).map((v) => [v.name, v.hsn, v.qty, v.taxable, v.total]),
      };
    }

    if (selectedReport === 'available_stock') {
      return {
        title: 'Available Stock & Valuation Report',
        headers: ['Code', 'Product Name', 'Category', 'Available', 'Unit', 'Cost Price', 'Stock Value'],
        rows: products
          .filter((p) => p.active)
          .map((p) => [
            p.productCode,
            p.name,
            p.categoryName,
            p.currentStock,
            p.unit,
            p.purchasePrice,
            round2(Math.max(0, p.currentStock) * p.purchasePrice),
          ]),
      };
    }

    if (selectedReport === 'low_stock') {
      return {
        title: 'Low-Stock & Out-of-Stock Alert Report',
        headers: ['Code', 'Product Name', 'Available', 'Min Level', 'Unit', 'Status'],
        rows: products
          .filter((p) => p.active && p.currentStock <= p.minStockLevel)
          .map((p) => [
            p.productCode,
            p.name,
            p.currentStock,
            p.minStockLevel,
            p.unit,
            p.currentStock <= 0 ? 'OUT OF STOCK' : 'LOW STOCK',
          ]),
      };
    }

    if (selectedReport === 'profit_margin') {
      const rangeSales = activeSales.filter((s) => inRange(s.invoiceDate));
      const rangeExps = expenses.filter((e) => inRange(e.expenseDate));
      const rangeReceipts = payments.filter(
        (p) => p.partyType === 'customer' && inRange(p.paymentDate),
      );
      const revenueExclGst = round2(rangeSales.reduce((a, s) => a + s.taxableValue, 0));
      const billedInclGst = round2(rangeSales.reduce((a, s) => a + s.grandTotal, 0));
      const cogs = round2(rangeSales.reduce((a, s) => a + (s.cogsTotal || 0), 0));
      const grossMargin = round2(revenueExclGst - cogs);
      const grossMarginPct = revenueExclGst > 0 ? round2((grossMargin / revenueExclGst) * 100) : 0;
      const opEx = round2(rangeExps.reduce((a, e) => a + e.amount, 0));
      const accountingProfit = round2(grossMargin - opEx);
      const cashCollected = round2(rangeReceipts.reduce((a, p) => a + p.amount, 0));

      return {
        title: `Profit, Margin & Cash Flow Report (${fromDate} to ${toDate})`,
        headers: ['Financial Metric', 'Definition', 'Amount / Value'],
        rows: [
          ['Net Sales Revenue (Excl. GST)', 'Taxable value across active invoices', formatINR(revenueExclGst)],
          ['Total Billed Revenue (Incl. GST)', 'Invoice grand totals billed to customers', formatINR(billedInclGst)],
          ['Cost of Goods Sold (COGS)', 'Purchase cost of billed units', formatINR(cogs)],
          ['Gross Margin', `Revenue (Excl. GST) − COGS (${grossMarginPct}%)`, formatINR(grossMargin)],
          ['Operating Expenses', 'Recorded business expenses in period', formatINR(opEx)],
          ['Net Accounting Profit', 'Gross Margin − Operating Expenses', formatINR(accountingProfit)],
          ['Actual Cash Collected', 'Customer payments received in period', formatINR(cashCollected)],
        ],
      };
    }

    if (selectedReport === 'customer_outstanding') {
      return {
        title: 'Customer Outstanding Receivables Report',
        headers: ['Customer', 'Phone', 'State', 'GSTIN', 'Total Purchases', 'Pending Balance'],
        rows: customers
          .filter((c) => c.pendingBalance > 0)
          .map((c) => [
            c.name,
            c.phone,
            `${c.state} (${c.stateCode})`,
            c.gstin || 'Unregistered',
            round2(c.totalPurchases),
            round2(c.pendingBalance),
          ]),
      };
    }

    if (selectedReport === 'supplier_outstanding') {
      return {
        title: 'Supplier Outstanding Payables Report',
        headers: ['Supplier', 'Phone', 'State', 'GSTIN', 'Total Supplied', 'Outstanding Payable'],
        rows: suppliers
          .filter((s) => s.outstandingBalance > 0)
          .map((s) => [
            s.name,
            s.phone,
            `${s.state} (${s.stateCode})`,
            s.gstin || 'Unregistered',
            round2(s.totalSupplied),
            round2(s.outstandingBalance),
          ]),
      };
    }

    // GST Reconciliation Reports
    const rangeSales = activeSales.filter((s) => inRange(s.invoiceDate));
    const rangePurchases = activePurchases.filter((p) => inRange(p.purchaseDate));
    const rangeCN = creditNotes.filter((c) => inRange(c.noteDate));
    const rangeDN = debitNotes.filter((d) => inRange(d.noteDate));

    const outCgst = round2(
      rangeSales.reduce((a, s) => a + s.cgstTotal, 0) -
        rangeCN.reduce((a, c) => a + c.cgstTotal, 0),
    );
    const outSgst = round2(
      rangeSales.reduce((a, s) => a + s.sgstTotal, 0) -
        rangeCN.reduce((a, c) => a + c.sgstTotal, 0),
    );
    const outIgst = round2(
      rangeSales.reduce((a, s) => a + s.igstTotal, 0) -
        rangeCN.reduce((a, c) => a + c.igstTotal, 0),
    );

    const inCgst = round2(
      rangePurchases.reduce((a, p) => a + p.cgstTotal, 0) -
        rangeDN.reduce((a, d) => a + d.cgstTotal, 0),
    );
    const inSgst = round2(
      rangePurchases.reduce((a, p) => a + p.sgstTotal, 0) -
        rangeDN.reduce((a, d) => a + d.sgstTotal, 0),
    );
    const inIgst = round2(
      rangePurchases.reduce((a, p) => a + p.igstTotal, 0) -
        rangeDN.reduce((a, d) => a + d.igstTotal, 0),
    );

    if (selectedReport === 'output_tax') {
      return {
        title: `Output GST Summary for Reconciliation (${fromDate} to ${toDate})`,
        headers: ['Invoice #', 'Date', 'Customer GSTIN', 'Supply', 'Taxable', 'CGST', 'SGST', 'IGST'],
        rows: rangeSales.map((s) => [
          s.invoiceNumber,
          s.invoiceDate,
          s.customerGstin || 'Unregistered',
          s.supplyType.toUpperCase(),
          round2(s.taxableValue),
          round2(s.cgstTotal),
          round2(s.sgstTotal),
          round2(s.igstTotal),
        ]),
      };
    }

    if (selectedReport === 'input_tax') {
      return {
        title: `Input GST Credit Summary for Reconciliation (${fromDate} to ${toDate})`,
        headers: ['Supplier Inv', 'Date', 'Supplier GSTIN', 'Supply', 'Taxable', 'CGST', 'SGST', 'IGST'],
        rows: rangePurchases.map((p) => [
          p.supplierInvoiceNumber,
          p.purchaseDate,
          p.supplierGstin || 'Unregistered',
          p.supplyType.toUpperCase(),
          round2(p.taxableValue),
          round2(p.cgstTotal),
          round2(p.sgstTotal),
          round2(p.igstTotal),
        ]),
      };
    }

    return {
      title: `GST Tax Reconciliation Summary (${fromDate} to ${toDate})`,
      headers: ['Tax Head', 'Output Tax (Net of Credit Notes)', 'Input ITC (Net of Debit Notes)', 'Net Payable / (Credit)'],
      rows: [
        ['CGST', formatINR(outCgst), formatINR(inCgst), formatINR(round2(outCgst - inCgst))],
        ['SGST', formatINR(outSgst), formatINR(inSgst), formatINR(round2(outSgst - inSgst))],
        ['IGST', formatINR(outIgst), formatINR(inIgst), formatINR(round2(outIgst - inIgst))],
        [
          'Total GST',
          formatINR(round2(outCgst + outSgst + outIgst)),
          formatINR(round2(inCgst + inSgst + inIgst)),
          formatINR(round2(outCgst + outSgst + outIgst - (inCgst + inSgst + inIgst))),
        ],
      ],
    };
  }, [
    selectedReport,
    fromDate,
    toDate,
    today,
    activeSales,
    activePurchases,
    saleItems,
    products,
    customers,
    suppliers,
    expenses,
    payments,
    creditNotes,
    debitNotes,
  ]);

  const handleExportExcel = () => {
    const objects = reportData.rows.map((r) => {
      const obj: Record<string, string | number> = {};
      reportData.headers.forEach((h, idx) => {
        obj[h] = r[idx] ?? '';
      });
      return obj;
    });
    exportSheetExcel(selectedReport, objects, `JP_Traders_${selectedReport}_${today}`);
  };

  const handleExportPdf = () => {
    exportReportPdf(
      reportData.title,
      `Generated on ${today} · For internal accounting & GST reconciliation`,
      reportData.headers,
      reportData.rows,
      `JP_Traders_${selectedReport}_${today}`,
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Reports & Analytics</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time accounting, inventory, outstanding, and GST reconciliation summaries
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
          >
            <FileText className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {/* Report Selector & Date Range */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {REPORT_LIST.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => setSelectedReport(r.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                selectedReport === r.key
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-600 font-medium">From:</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono-num"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-slate-600 font-medium">To:</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono-num"
            />
          </div>
          {(selectedReport === 'gst_summary' ||
            selectedReport === 'output_tax' ||
            selectedReport === 'input_tax') && (
            <span className="text-[11px] text-slate-500">
              Note: GST summaries are prepared for tax reconciliation and GSTR preparation; verify
              with your Chartered Accountant before filing on the GST portal.
            </span>
          )}
        </div>
      </div>

      {/* Report Output Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">{reportData.title}</h2>
          <span className="text-xs text-slate-500 font-mono-num">
            {reportData.rows.length} rows
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                {reportData.headers.map((h) => (
                  <th key={h} className="py-2.5 px-3 text-left font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reportData.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={reportData.headers.length}
                    className="py-8 text-center text-slate-500"
                  >
                    No matching records for this report and date range.
                  </td>
                </tr>
              ) : (
                reportData.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`py-2.5 px-3 ${
                          typeof cell === 'number' ? 'font-mono-num' : ''
                        }`}
                      >
                        {typeof cell === 'number' &&
                        !['Invoices', 'Qty Sold', 'Available', 'Min Level'].includes(
                          String(reportData.headers[cIdx]),
                        )
                          ? formatINR(cell)
                          : String(cell)}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
