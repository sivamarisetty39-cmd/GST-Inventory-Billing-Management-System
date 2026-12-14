# JP Traders — GST Inventory, Billing & Business Management System

Production-ready GST inventory, purchase, sales billing, stock ledger, and accounting web application configured for **JP Traders** (Andhra Pradesh, GST State Code **37**, Currency **INR ₹**).

## Key Capabilities
- **Business Configuration**: Editable GSTIN, shop address, contact info, logo, bank details, authorized signature, financial year, and automatic invoice numbering series.
- **Product Catalog**: HSN codes, barcodes, units, per-product configurable GST rates (`0%`, `5%`, `12%`, `18%`, `28%`), tax-inclusive/exclusive pricing, opening stock, minimum stock alerts, and Excel/CSV bulk import & export.
- **Inventory Ledger**: Automatic stock calculation (`Opening + Purchases + Sales Returns - Sales - Purchase Returns ± Adjustments`), low/out-of-stock alerts, cost/retail valuation, manual adjustments, physical stock verification, and an immutable movement ledger.
- **Purchase Management**: Multi-item supplier bills, input CGST+SGST vs IGST detection, supplier payment tracking, and purchase returns with Debit Note generation.
- **GST Sales & Billing**: Barcode scanning, customer & Place of Supply selection (automatic Intra-State CGST+SGST vs Inter-State IGST), pre-tax discounts, atomic stock locking preventing overselling (unless Admin exception is enabled), Cash/UPI/Card/Credit/Split payments, and Rule 46 compliant A4 & 80mm Thermal Tax Invoices with PDF download and duplicate printing.
- **Customers, Suppliers & Expenses**: Party ledgers, GSTIN state auto-detection, receivable/payable settlement, and operating expense tracking.
- **Reports & Analytics**: Daily/Weekly/Monthly/Annual sales, purchases, product-wise sales, stock & low-stock reports, Profit & Margin breakdown (Revenue, COGS, Gross Margin, Expenses, Accounting Profit, Cash Collected), party outstandings, and GST reconciliation summaries (PDF & Excel export).
- **Security & Backups**: Google Sign-In via Firebase Authentication, Admin/Staff RBAC enforced in Firestore Security Rules, immutable audit logs, and full JSON backup & restore.

## Commands
- `npm run dev` — Start development server on port 3000
- `npm run lint` — TypeScript check (`tsc --noEmit`)
- `npm run build` — Production build
- `npx tsx src/lib/gst.test.ts` — Run GST & stock math verification tests
- `npx eslint firestore.rules` — Lint Firestore security rules
