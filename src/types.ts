import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'admin' | 'staff';
export type SupplyType = 'intra' | 'inter';
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'credit' | 'split';
export type LedgerPaymentMethod = 'cash' | 'upi' | 'card' | 'bank_transfer';
export type PaymentStatus = 'paid' | 'partial' | 'unpaid';
export type DocStatus = 'active' | 'cancelled';
export type MovementType =
  | 'opening'
  | 'purchase'
  | 'sale'
  | 'sales_return'
  | 'purchase_return'
  | 'adjustment'
  | 'verification'
  | 'cancellation_restore';

export interface BusinessSettings {
  id: string;
  businessName: string;
  country: string;
  state: string;
  stateCode: string;
  gstRegistrationType: string;
  currency: string;
  gstin: string;
  address: string;
  phone: string;
  email: string;
  logoDataUrl: string;
  bankName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  bankBranch: string;
  signatureName: string;
  signatureDataUrl: string;
  financialYear: string;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  nextPurchaseNumber: number;
  nextCreditNoteNumber: number;
  nextDebitNoteNumber: number;
  allowNegativeStockException: boolean;
  updatedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AppUser {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  roleId: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RoleDefinition {
  id: string;
  name: string;
  code: UserRole;
  description: string;
  permissions: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Category {
  id: string;
  name: string;
  description: string;
  active: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Product {
  id: string;
  productCode: string;
  name: string;
  categoryId: string;
  categoryName: string;
  barcode: string;
  hsnCode: string;
  unit: string;
  purchasePrice: number;
  sellingPrice: number;
  gstRate: number;
  taxInclusive: boolean;
  openingStock: number;
  purchasedQty: number;
  soldQty: number;
  salesReturnedQty: number;
  purchaseReturnedQty: number;
  adjustedQty: number;
  currentStock: number;
  minStockLevel: number;
  active: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  gstin: string;
  state: string;
  stateCode: string;
  registrationType: 'registered' | 'unregistered';
  totalPurchases: number;
  pendingBalance: number;
  active: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  address: string;
  gstin: string;
  state: string;
  stateCode: string;
  totalSupplied: number;
  outstandingBalance: number;
  active: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Purchase {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  supplierGstin: string;
  supplierStateCode: string;
  supplierInvoiceNumber: string;
  purchaseDate: string;
  supplyType: SupplyType;
  subtotal: number;
  discountTotal: number;
  taxableValue: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  roundOff: number;
  grandTotal: number;
  paidAmount: number;
  balanceAmount: number;
  paymentStatus: PaymentStatus;
  status: DocStatus;
  notes: string;
  itemCount: number;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PurchaseItem {
  id: string;
  purchaseId: string;
  purchaseDate: string;
  productId: string;
  productName: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  rate: number;
  discount: number;
  taxableValue: number;
  gstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface Sale {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  customerGstin: string;
  placeOfSupply: string;
  placeOfSupplyCode: string;
  supplyType: SupplyType;
  subtotal: number;
  discountTotal: number;
  taxableValue: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  roundOff: number;
  grandTotal: number;
  cogsTotal: number;
  amountInWords: string;
  paymentMethod: PaymentMethod;
  paidAmount: number;
  balanceAmount: number;
  paymentStatus: PaymentStatus;
  status: DocStatus;
  cancelReason: string;
  stockExceptionApproved: boolean;
  itemCount: number;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SaleItem {
  id: string;
  saleId: string;
  invoiceNumber: string;
  invoiceDate: string;
  productId: string;
  productName: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  rate: number;
  purchaseCost: number;
  discount: number;
  taxInclusive: boolean;
  taxableValue: number;
  gstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  productCode: string;
  movementType: MovementType;
  quantityDelta: number;
  previousStock: number;
  newStock: number;
  referenceType: string;
  referenceId: string;
  referenceNumber: string;
  reason: string;
  movementDate: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface PaymentRecord {
  id: string;
  partyType: 'customer' | 'supplier';
  partyId: string;
  partyName: string;
  referenceType: 'sale' | 'purchase' | 'account';
  referenceId: string;
  referenceNumber: string;
  amount: number;
  paymentMethod: LedgerPaymentMethod;
  paymentDate: string;
  notes: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface ReturnRecord {
  id: string;
  returnType: 'sales_return' | 'purchase_return';
  returnNumber: string;
  referenceId: string;
  referenceNumber: string;
  partyId: string;
  partyName: string;
  productId: string;
  productName: string;
  quantity: number;
  taxableValue: number;
  gstAmount: number;
  totalAmount: number;
  reason: string;
  returnDate: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface Expense {
  id: string;
  title: string;
  category: string;
  amount: number;
  gstAmount: number;
  paymentMethod: LedgerPaymentMethod;
  expenseDate: string;
  vendorName: string;
  notes: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CreditNote {
  id: string;
  noteNumber: string;
  saleId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  supplyType: SupplyType;
  taxableValue: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  totalAmount: number;
  reason: string;
  noteDate: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface DebitNote {
  id: string;
  noteNumber: string;
  purchaseId: string;
  supplierInvoiceNumber: string;
  supplierId: string;
  supplierName: string;
  supplyType: SupplyType;
  taxableValue: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  totalAmount: number;
  reason: string;
  noteDate: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt?: Timestamp;
}

export type AppSection =
  | 'dashboard'
  | 'products'
  | 'inventory'
  | 'purchases'
  | 'sales'
  | 'billing'
  | 'customers'
  | 'suppliers'
  | 'reports'
  | 'expenses'
  | 'settings';
