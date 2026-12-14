import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  type Transaction,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  aggregateInvoiceTotals,
  amountToIndianWords,
  calculateGstLine,
  computeAvailableStock,
  determineSupplyType,
  round2,
  todayISO,
} from '../lib/gst';
import type {
  AppUser,
  AuditLog,
  BusinessSettings,
  Category,
  CreditNote,
  Customer,
  DebitNote,
  Expense,
  LedgerPaymentMethod,
  PaymentMethod,
  PaymentRecord,
  Product,
  Purchase,
  PurchaseItem,
  ReturnRecord,
  RoleDefinition,
  Sale,
  SaleItem,
  StockMovement,
  Supplier,
  UserRole,
} from '../types';

export const BUSINESS_DOC_ID = 'jp_traders';
export const BOOTSTRAPPED_ADMIN_EMAILS = ['necai2507@gmail.com', 'vishnumarisetty02@gmail.com'];

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function defaultBusinessSettings(uid: string): Omit<BusinessSettings, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    businessName: 'JP Traders',
    country: 'India',
    state: 'Andhra Pradesh',
    stateCode: '37',
    gstRegistrationType: 'Regular GST Registration',
    currency: 'INR',
    gstin: '',
    address: '',
    phone: '',
    email: '',
    logoDataUrl: '',
    bankName: '',
    bankAccountNumber: '',
    bankIfsc: '',
    bankBranch: '',
    signatureName: '',
    signatureDataUrl: '',
    financialYear: '2026-27',
    invoicePrefix: 'JPT/26-27/',
    nextInvoiceNumber: 1,
    nextPurchaseNumber: 1,
    nextCreditNoteNumber: 1,
    nextDebitNoteNumber: 1,
    allowNegativeStockException: false,
    updatedBy: uid,
  };
}

export async function ensureUserAndWorkspaceBootstrap(firebaseUser: {
  uid: string;
  email: string | null;
  displayName: string | null;
}): Promise<AppUser> {
  const email = (firebaseUser.email || '').trim().toLowerCase();
  const displayName = (firebaseUser.displayName || email.split('@')[0] || 'User').slice(0, 120);
  const isBootAdmin = BOOTSTRAPPED_ADMIN_EMAILS.includes(email);
  const userRef = doc(db, 'users', firebaseUser.uid);

  let appUser: AppUser;
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const role: UserRole = isBootAdmin ? 'admin' : 'staff';
      const active = isBootAdmin;
      const payload = {
        uid: firebaseUser.uid,
        email,
        displayName,
        role,
        roleId: role,
        active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, payload);
      appUser = { id: firebaseUser.uid, uid: firebaseUser.uid, email, displayName, role, roleId: role, active };
    } else {
      const data = snap.data() as Omit<AppUser, 'id'>;
      if (isBootAdmin && (!data.active || data.role !== 'admin')) {
        await updateDoc(userRef, {
          role: 'admin',
          roleId: 'admin',
          active: true,
          updatedAt: serverTimestamp(),
        });
        appUser = { id: snap.id, ...data, role: 'admin', roleId: 'admin', active: true };
      } else {
        appUser = { id: snap.id, ...data };
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
  }

  // Bootstrap default JP Traders business doc & roles when Admin signs in
  if (appUser.role === 'admin' && appUser.active) {
    try {
      const bizRef = doc(db, 'businesses', BUSINESS_DOC_ID);
      const bizSnap = await getDoc(bizRef);
      if (!bizSnap.exists()) {
        await setDoc(bizRef, {
          ...defaultBusinessSettings(firebaseUser.uid),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const adminRoleRef = doc(db, 'roles', 'admin');
      const staffRoleRef = doc(db, 'roles', 'staff');
      const [adminRoleSnap, staffRoleSnap] = await Promise.all([
        getDoc(adminRoleRef),
        getDoc(staffRoleRef),
      ]);
      if (!adminRoleSnap.exists()) {
        await setDoc(adminRoleRef, {
          name: 'Administrator',
          code: 'admin',
          description: 'Full control across billing, inventory, purchases, reports, users, backups, and settings.',
          permissions: [
            'dashboard:view',
            'products:manage',
            'inventory:adjust',
            'purchases:manage',
            'sales:create',
            'sales:cancel',
            'billing:print',
            'customers:manage',
            'suppliers:manage',
            'expenses:manage',
            'reports:export',
            'settings:manage',
            'backup:restore',
          ],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (!staffRoleSnap.exists()) {
        await setDoc(staffRoleRef, {
          name: 'Billing Staff',
          code: 'staff',
          description: 'POS sales billing, invoice printing, customer creation, payment collection, and sales returns.',
          permissions: [
            'dashboard:view',
            'products:view',
            'inventory:view',
            'sales:create',
            'billing:print',
            'customers:create',
            'payments:collect',
            'returns:sales',
          ],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'businesses/jp_traders');
    }
  }

  return appUser;
}

export async function fetchCollection<T>(
  collectionName: string,
  orderField = 'createdAt',
  maxDocs = 500,
): Promise<T[]> {
  try {
    const q = query(
      collection(db, collectionName),
      orderBy(orderField, 'desc'),
      limit(maxDocs),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, collectionName);
  }
}

export async function fetchAllWorkspaceData(isAdmin: boolean) {
  const [
    bizSnap,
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
    roles,
    users,
    auditLogs,
  ] = await Promise.all([
    getDoc(doc(db, 'businesses', BUSINESS_DOC_ID)).catch((err) =>
      handleFirestoreError(err, OperationType.GET, `businesses/${BUSINESS_DOC_ID}`),
    ),
    fetchCollection<Category>('categories', 'createdAt', 200),
    fetchCollection<Product>('products', 'createdAt', 500),
    fetchCollection<Customer>('customers', 'createdAt', 500),
    fetchCollection<Supplier>('suppliers', 'createdAt', 300),
    fetchCollection<Purchase>('purchases', 'createdAt', 400),
    fetchCollection<PurchaseItem>('purchase_items', 'createdAt', 1000),
    fetchCollection<Sale>('sales', 'createdAt', 500),
    fetchCollection<SaleItem>('sale_items', 'createdAt', 1200),
    fetchCollection<StockMovement>('stock_movements', 'createdAt', 1000),
    fetchCollection<PaymentRecord>('payments', 'createdAt', 600),
    fetchCollection<ReturnRecord>('returns', 'createdAt', 400),
    fetchCollection<Expense>('expenses', 'createdAt', 400),
    fetchCollection<CreditNote>('credit_notes', 'createdAt', 300),
    fetchCollection<DebitNote>('debit_notes', 'createdAt', 300),
    fetchCollection<RoleDefinition>('roles', 'createdAt', 20),
    isAdmin ? fetchCollection<AppUser>('users', 'createdAt', 100) : Promise.resolve([]),
    isAdmin ? fetchCollection<AuditLog>('audit_logs', 'createdAt', 400) : Promise.resolve([]),
  ]);

  const business = bizSnap.exists()
    ? ({ id: bizSnap.id, ...bizSnap.data() } as BusinessSettings)
    : null;

  return {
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
    roles,
    users,
    auditLogs,
  };
}

function addAuditLogToTx(
  tx: Transaction,
  actorUid: string,
  actorEmail: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
) {
  const logRef = doc(db, 'audit_logs', makeId('log'));
  tx.set(logRef, {
    actorUid,
    actorEmail,
    action: action.slice(0, 80),
    entityType: entityType.slice(0, 60),
    entityId: entityId.slice(0, 128),
    summary: summary.slice(0, 400),
    createdAt: serverTimestamp(),
  });
}

export async function logAuditEvent(
  actorUid: string,
  actorEmail: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
) {
  try {
    const logRef = doc(db, 'audit_logs', makeId('log'));
    await setDoc(logRef, {
      actorUid,
      actorEmail,
      action: action.slice(0, 80),
      entityType: entityType.slice(0, 60),
      entityId: entityId.slice(0, 128),
      summary: summary.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

export async function saveBusinessSettings(
  settings: Partial<BusinessSettings>,
  actorUid: string,
  actorEmail: string,
) {
  const ref = doc(db, 'businesses', BUSINESS_DOC_ID);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const defaults = defaultBusinessSettings(actorUid);
      await setDoc(ref, {
        ...defaults,
        ...settings,
        updatedBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data() as BusinessSettings;
      await setDoc(ref, {
        ...existing,
        ...settings,
        updatedBy: actorUid,
        createdAt: existing.createdAt,
        updatedAt: serverTimestamp(),
      });
    }
    await logAuditEvent(
      actorUid,
      actorEmail,
      'UPDATE_BUSINESS_SETTINGS',
      'business',
      BUSINESS_DOC_ID,
      'Updated JP Traders business & GST configuration.',
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${BUSINESS_DOC_ID}`);
  }
}

export async function upsertCategory(
  input: { id?: string; name: string; description: string; active: boolean },
  actorUid: string,
  actorEmail: string,
): Promise<string> {
  const id = input.id || makeId('cat');
  const ref = doc(db, 'categories', id);
  try {
    if (input.id) {
      await updateDoc(ref, {
        name: input.name.trim(),
        description: input.description.trim(),
        active: input.active,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent(actorUid, actorEmail, 'UPDATE_CATEGORY', 'category', id, `Updated category ${input.name}`);
    } else {
      await setDoc(ref, {
        name: input.name.trim(),
        description: input.description.trim(),
        active: input.active,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent(actorUid, actorEmail, 'CREATE_CATEGORY', 'category', id, `Created category ${input.name}`);
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `categories/${id}`);
  }
}

export interface ProductInput {
  id?: string;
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
  minStockLevel: number;
  active: boolean;
}

export async function saveProduct(
  input: ProductInput,
  actorUid: string,
  actorEmail: string,
): Promise<string> {
  const isEdit = Boolean(input.id);
  const id = input.id || makeId('prod');
  const prodRef = doc(db, 'products', id);

  try {
    await runTransaction(db, async (tx) => {
      if (isEdit) {
        const snap = await tx.get(prodRef);
        if (!snap.exists()) throw new Error('Product not found.');
        const existing = snap.data() as Product;
        const newCurrentStock = computeAvailableStock({
          openingStock: Number(input.openingStock),
          purchasedQty: existing.purchasedQty,
          salesReturnedQty: existing.salesReturnedQty,
          soldQty: existing.soldQty,
          purchaseReturnedQty: existing.purchaseReturnedQty,
          adjustedQty: existing.adjustedQty,
        });
        tx.update(prodRef, {
          productCode: input.productCode.trim(),
          name: input.name.trim(),
          categoryId: input.categoryId,
          categoryName: input.categoryName,
          barcode: input.barcode.trim(),
          hsnCode: input.hsnCode.trim(),
          unit: input.unit.trim(),
          purchasePrice: round2(input.purchasePrice),
          sellingPrice: round2(input.sellingPrice),
          gstRate: round2(input.gstRate),
          taxInclusive: input.taxInclusive,
          openingStock: round2(input.openingStock),
          currentStock: newCurrentStock,
          minStockLevel: round2(input.minStockLevel),
          active: input.active,
          updatedAt: serverTimestamp(),
        });

        if (round2(input.openingStock) !== round2(existing.openingStock)) {
          const delta = round2(input.openingStock - existing.openingStock);
          const movRef = doc(db, 'stock_movements', makeId('mov'));
          tx.set(movRef, {
            productId: id,
            productName: input.name.trim(),
            productCode: input.productCode.trim(),
            movementType: 'opening',
            quantityDelta: delta,
            previousStock: existing.currentStock,
            newStock: newCurrentStock,
            referenceType: 'product',
            referenceId: id,
            referenceNumber: input.productCode.trim(),
            reason: 'Opening stock updated',
            movementDate: todayISO(),
            createdBy: actorUid,
            createdAt: serverTimestamp(),
          });
        }
        addAuditLogToTx(tx, actorUid, actorEmail, 'UPDATE_PRODUCT', 'product', id, `Updated product ${input.name}`);
      } else {
        const opening = round2(input.openingStock);
        tx.set(prodRef, {
          productCode: input.productCode.trim(),
          name: input.name.trim(),
          categoryId: input.categoryId,
          categoryName: input.categoryName,
          barcode: input.barcode.trim(),
          hsnCode: input.hsnCode.trim(),
          unit: input.unit.trim(),
          purchasePrice: round2(input.purchasePrice),
          sellingPrice: round2(input.sellingPrice),
          gstRate: round2(input.gstRate),
          taxInclusive: input.taxInclusive,
          openingStock: opening,
          purchasedQty: 0,
          soldQty: 0,
          salesReturnedQty: 0,
          purchaseReturnedQty: 0,
          adjustedQty: 0,
          currentStock: opening,
          minStockLevel: round2(input.minStockLevel),
          active: input.active,
          createdBy: actorUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (opening > 0) {
          const movRef = doc(db, 'stock_movements', makeId('mov'));
          tx.set(movRef, {
            productId: id,
            productName: input.name.trim(),
            productCode: input.productCode.trim(),
            movementType: 'opening',
            quantityDelta: opening,
            previousStock: 0,
            newStock: opening,
            referenceType: 'product',
            referenceId: id,
            referenceNumber: input.productCode.trim(),
            reason: 'Initial opening stock',
            movementDate: todayISO(),
            createdBy: actorUid,
            createdAt: serverTimestamp(),
          });
        }
        addAuditLogToTx(tx, actorUid, actorEmail, 'CREATE_PRODUCT', 'product', id, `Added product ${input.name}`);
      }
    });
    return id;
  } catch (err) {
    if (err instanceof Error && err.message.includes('Product not found')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `products/${id}`);
  }
}

export async function bulkImportProducts(
  rows: ProductInput[],
  actorUid: string,
  actorEmail: string,
): Promise<number> {
  const batch = writeBatch(db);
  let count = 0;
  try {
    for (const row of rows) {
      if (!row.name.trim() || !row.hsnCode.trim()) continue;
      const id = makeId('prod');
      const opening = round2(row.openingStock || 0);
      const code = row.productCode.trim() || `JPT-${Math.floor(1000 + Math.random() * 9000)}`;
      batch.set(doc(db, 'products', id), {
        productCode: code,
        name: row.name.trim(),
        categoryId: row.categoryId || 'general',
        categoryName: row.categoryName || 'General',
        barcode: (row.barcode || '').trim(),
        hsnCode: row.hsnCode.trim(),
        unit: row.unit.trim() || 'Pcs',
        purchasePrice: round2(row.purchasePrice || 0),
        sellingPrice: round2(row.sellingPrice || 0),
        gstRate: round2(row.gstRate || 0),
        taxInclusive: Boolean(row.taxInclusive),
        openingStock: opening,
        purchasedQty: 0,
        soldQty: 0,
        salesReturnedQty: 0,
        purchaseReturnedQty: 0,
        adjustedQty: 0,
        currentStock: opening,
        minStockLevel: round2(row.minStockLevel || 0),
        active: true,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (opening > 0) {
        batch.set(doc(db, 'stock_movements', makeId('mov')), {
          productId: id,
          productName: row.name.trim(),
          productCode: code,
          movementType: 'opening',
          quantityDelta: opening,
          previousStock: 0,
          newStock: opening,
          referenceType: 'import',
          referenceId: id,
          referenceNumber: code,
          reason: 'Bulk product import opening stock',
          movementDate: todayISO(),
          createdBy: actorUid,
          createdAt: serverTimestamp(),
        });
      }
      count++;
    }
    if (count > 0) {
      batch.set(doc(db, 'audit_logs', makeId('log')), {
        actorUid,
        actorEmail,
        action: 'IMPORT_PRODUCTS',
        entityType: 'product',
        entityId: 'bulk',
        summary: `Imported ${count} products from spreadsheet`,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    }
    return count;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'products');
  }
}

export async function toggleProductActive(
  product: Product,
  actorUid: string,
  actorEmail: string,
) {
  const ref = doc(db, 'products', product.id);
  try {
    await updateDoc(ref, {
      active: !product.active,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent(
      actorUid,
      actorEmail,
      product.active ? 'DEACTIVATE_PRODUCT' : 'ACTIVATE_PRODUCT',
      'product',
      product.id,
      `${product.active ? 'Deactivated' : 'Activated'} product ${product.name}`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
  }
}

export async function removeProduct(
  product: Product,
  actorUid: string,
  actorEmail: string,
) {
  try {
    await deleteDoc(doc(db, 'products', product.id));
    await logAuditEvent(actorUid, actorEmail, 'DELETE_PRODUCT', 'product', product.id, `Deleted product ${product.name}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${product.id}`);
  }
}

export async function saveCustomer(
  input: {
    id?: string;
    name: string;
    phone: string;
    address: string;
    gstin: string;
    state: string;
    stateCode: string;
    registrationType: 'registered' | 'unregistered';
    active: boolean;
  },
  actorUid: string,
  actorEmail: string,
): Promise<string> {
  const id = input.id || makeId('cust');
  const ref = doc(db, 'customers', id);
  try {
    if (input.id) {
      await updateDoc(ref, {
        name: input.name.trim(),
        phone: input.phone.trim(),
        address: input.address.trim(),
        gstin: input.gstin.trim().toUpperCase(),
        state: input.state,
        stateCode: input.stateCode,
        registrationType: input.registrationType,
        active: input.active,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent(actorUid, actorEmail, 'UPDATE_CUSTOMER', 'customer', id, `Updated customer ${input.name}`);
    } else {
      await setDoc(ref, {
        name: input.name.trim(),
        phone: input.phone.trim(),
        address: input.address.trim(),
        gstin: input.gstin.trim().toUpperCase(),
        state: input.state,
        stateCode: input.stateCode,
        registrationType: input.registrationType,
        totalPurchases: 0,
        pendingBalance: 0,
        active: input.active,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent(actorUid, actorEmail, 'CREATE_CUSTOMER', 'customer', id, `Added customer ${input.name}`);
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `customers/${id}`);
  }
}

export async function saveSupplier(
  input: {
    id?: string;
    name: string;
    phone: string;
    address: string;
    gstin: string;
    state: string;
    stateCode: string;
    active: boolean;
  },
  actorUid: string,
  actorEmail: string,
): Promise<string> {
  const id = input.id || makeId('supp');
  const ref = doc(db, 'suppliers', id);
  try {
    if (input.id) {
      await updateDoc(ref, {
        name: input.name.trim(),
        phone: input.phone.trim(),
        address: input.address.trim(),
        gstin: input.gstin.trim().toUpperCase(),
        state: input.state,
        stateCode: input.stateCode,
        active: input.active,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent(actorUid, actorEmail, 'UPDATE_SUPPLIER', 'supplier', id, `Updated supplier ${input.name}`);
    } else {
      await setDoc(ref, {
        name: input.name.trim(),
        phone: input.phone.trim(),
        address: input.address.trim(),
        gstin: input.gstin.trim().toUpperCase(),
        state: input.state,
        stateCode: input.stateCode,
        totalSupplied: 0,
        outstandingBalance: 0,
        active: input.active,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent(actorUid, actorEmail, 'CREATE_SUPPLIER', 'supplier', id, `Added supplier ${input.name}`);
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `suppliers/${id}`);
  }
}

export interface PurchaseLineDraft {
  productId: string;
  quantity: number;
  rate: number;
  discount: number;
  gstRate: number;
}

export async function createPurchaseTransaction(
  payload: {
    supplierId: string;
    supplierInvoiceNumber: string;
    purchaseDate: string;
    paidAmount: number;
    paymentMethod: LedgerPaymentMethod;
    notes: string;
    items: PurchaseLineDraft[];
  },
  actorUid: string,
  actorEmail: string,
): Promise<string> {
  if (!payload.items.length) throw new Error('Add at least one product to the purchase.');
  const purchaseId = makeId('pur');
  const bizRef = doc(db, 'businesses', BUSINESS_DOC_ID);
  const suppRef = doc(db, 'suppliers', payload.supplierId);

  try {
    await runTransaction(db, async (tx) => {
      const [bizSnap, suppSnap] = await Promise.all([tx.get(bizRef), tx.get(suppRef)]);
      if (!bizSnap.exists()) throw new Error('Business settings must be configured first.');
      if (!suppSnap.exists()) throw new Error('Selected supplier does not exist.');

      const biz = bizSnap.data() as BusinessSettings;
      const supplier = suppSnap.data() as Supplier;
      const supplyType = determineSupplyType(biz.stateCode, supplier.stateCode);

      const prodSnaps = await Promise.all(
        payload.items.map((item) => tx.get(doc(db, 'products', item.productId))),
      );

      const lineResults = [];
      const preparedItems: Array<{
        itemId: string;
        product: Product;
        draft: PurchaseLineDraft;
        tax: ReturnType<typeof calculateGstLine>;
      }> = [];

      for (let i = 0; i < payload.items.length; i++) {
        const snap = prodSnaps[i];
        if (!snap.exists()) throw new Error('Referenced product not found.');
        const product = { id: snap.id, ...snap.data() } as Product;
        const draft = payload.items[i];
        if (draft.quantity <= 0) throw new Error(`Quantity for ${product.name} must be greater than zero.`);

        const tax = calculateGstLine({
          quantity: draft.quantity,
          rate: draft.rate,
          discount: draft.discount,
          gstRate: draft.gstRate,
          taxInclusive: false,
          supplyType,
        });
        lineResults.push(tax);
        preparedItems.push({ itemId: makeId('pi'), product, draft, tax });
      }

      const totals = aggregateInvoiceTotals(lineResults);
      const paid = Math.min(totals.grandTotal, Math.max(0, round2(payload.paidAmount)));
      const balance = round2(totals.grandTotal - paid);
      const paymentStatus = balance === 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
      const purchaseNumber = `PUR-${String(biz.nextPurchaseNumber).padStart(4, '0')}`;

      tx.set(doc(db, 'purchases', purchaseId), {
        purchaseNumber,
        supplierId: payload.supplierId,
        supplierName: supplier.name,
        supplierGstin: supplier.gstin,
        supplierStateCode: supplier.stateCode,
        supplierInvoiceNumber: payload.supplierInvoiceNumber.trim(),
        purchaseDate: payload.purchaseDate,
        supplyType,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxableValue: totals.taxableValue,
        cgstTotal: totals.cgstTotal,
        sgstTotal: totals.sgstTotal,
        igstTotal: totals.igstTotal,
        roundOff: totals.roundOff,
        grandTotal: totals.grandTotal,
        paidAmount: paid,
        balanceAmount: balance,
        paymentStatus,
        status: 'active',
        notes: payload.notes.trim(),
        itemCount: preparedItems.length,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      for (const entry of preparedItems) {
        tx.set(doc(db, 'purchase_items', entry.itemId), {
          purchaseId,
          purchaseDate: payload.purchaseDate,
          productId: entry.product.id,
          productName: entry.product.name,
          hsnCode: entry.product.hsnCode,
          unit: entry.product.unit,
          quantity: round2(entry.draft.quantity),
          rate: round2(entry.draft.rate),
          discount: entry.tax.discount,
          taxableValue: entry.tax.taxableValue,
          gstRate: round2(entry.draft.gstRate),
          cgstAmount: entry.tax.cgstAmount,
          sgstAmount: entry.tax.sgstAmount,
          igstAmount: entry.tax.igstAmount,
          lineTotal: entry.tax.lineTotal,
          createdBy: actorUid,
          createdAt: serverTimestamp(),
        });

        const newPurchasedQty = round2(entry.product.purchasedQty + entry.draft.quantity);
        const newStock = computeAvailableStock({
          openingStock: entry.product.openingStock,
          purchasedQty: newPurchasedQty,
          salesReturnedQty: entry.product.salesReturnedQty,
          soldQty: entry.product.soldQty,
          purchaseReturnedQty: entry.product.purchaseReturnedQty,
          adjustedQty: entry.product.adjustedQty,
        });

        tx.update(doc(db, 'products', entry.product.id), {
          purchasedQty: newPurchasedQty,
          currentStock: newStock,
          purchasePrice: round2(entry.draft.rate),
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'stock_movements', makeId('mov')), {
          productId: entry.product.id,
          productName: entry.product.name,
          productCode: entry.product.productCode,
          movementType: 'purchase',
          quantityDelta: round2(entry.draft.quantity),
          previousStock: entry.product.currentStock,
          newStock,
          referenceType: 'purchase',
          referenceId: purchaseId,
          referenceNumber: payload.supplierInvoiceNumber.trim(),
          reason: `Purchase from ${supplier.name}`,
          movementDate: payload.purchaseDate,
          createdBy: actorUid,
          createdAt: serverTimestamp(),
        });
      }

      tx.update(suppRef, {
        totalSupplied: round2(supplier.totalSupplied + totals.grandTotal),
        outstandingBalance: round2(supplier.outstandingBalance + balance),
        updatedAt: serverTimestamp(),
      });

      if (paid > 0) {
        tx.set(doc(db, 'payments', makeId('pay')), {
          partyType: 'supplier',
          partyId: payload.supplierId,
          partyName: supplier.name,
          referenceType: 'purchase',
          referenceId: purchaseId,
          referenceNumber: payload.supplierInvoiceNumber.trim(),
          amount: paid,
          paymentMethod: payload.paymentMethod,
          paymentDate: payload.purchaseDate,
          notes: `Payment on purchase ${purchaseNumber}`,
          createdBy: actorUid,
          createdAt: serverTimestamp(),
        });
      }

      tx.update(bizRef, {
        nextPurchaseNumber: biz.nextPurchaseNumber + 1,
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      });

      addAuditLogToTx(
        tx,
        actorUid,
        actorEmail,
        'CREATE_PURCHASE',
        'purchase',
        purchaseId,
        `Recorded purchase ${purchaseNumber} (${payload.supplierInvoiceNumber}) for ${totals.grandTotal}`,
      );
    });
    return purchaseId;
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `purchases/${purchaseId}`);
  }
}

export interface SaleLineDraft {
  productId: string;
  quantity: number;
  rate: number;
  discount: number;
  gstRate: number;
  taxInclusive: boolean;
}

export async function createSaleTransaction(
  payload: {
    invoiceDate: string;
    customInvoiceNumber?: string;
    customerId: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerGstin: string;
    placeOfSupply: string;
    placeOfSupplyCode: string;
    paymentMethod: PaymentMethod;
    paidAmount: number;
    approveStockException: boolean;
    isAdmin: boolean;
    items: SaleLineDraft[];
  },
  actorUid: string,
  actorEmail: string,
): Promise<{ saleId: string; invoiceNumber: string }> {
  if (!payload.items.length) throw new Error('Add at least one item to generate an invoice.');

  const saleId = makeId('sale');
  const bizRef = doc(db, 'businesses', BUSINESS_DOC_ID);
  const custRef = payload.customerId ? doc(db, 'customers', payload.customerId) : null;

  // Pre-check custom invoice uniqueness if overridden
  const customNo = (payload.customInvoiceNumber || '').trim();
  if (customNo) {
    const dupSnap = await getDocs(
      query(collection(db, 'sales'), where('invoiceNumber', '==', customNo), limit(1)),
    );
    if (!dupSnap.empty) {
      throw new Error(`Duplicate invoice number "${customNo}" already exists.`);
    }
  }

  let finalInvoiceNumber = customNo;

  try {
    await runTransaction(db, async (tx) => {
      const bizSnap = await tx.get(bizRef);
      if (!bizSnap.exists()) throw new Error('Business settings must be configured first.');
      const biz = bizSnap.data() as BusinessSettings;

      const custSnap = custRef ? await tx.get(custRef) : null;
      const customer = custSnap?.exists() ? ({ id: custSnap.id, ...custSnap.data() } as Customer) : null;

      if (!finalInvoiceNumber) {
        finalInvoiceNumber = `${biz.invoicePrefix}${String(biz.nextInvoiceNumber).padStart(4, '0')}`;
      }

      // Check auto-generated invoice number uniqueness
      const autoDupCheck = await getDocs(
        query(collection(db, 'sales'), where('invoiceNumber', '==', finalInvoiceNumber), limit(1)),
      );
      if (!autoDupCheck.empty) {
        throw new Error(`Invoice number "${finalInvoiceNumber}" already exists. Update the invoice series counter in Settings.`);
      }

      const supplyType = determineSupplyType(biz.stateCode, payload.placeOfSupplyCode);
      const prodSnaps = await Promise.all(
        payload.items.map((item) => tx.get(doc(db, 'products', item.productId))),
      );

      // Aggregate requested quantity per product in case the same SKU appears twice
      const requestedTotals = new Map<string, number>();
      for (const item of payload.items) {
        requestedTotals.set(
          item.productId,
          round2((requestedTotals.get(item.productId) || 0) + item.quantity),
        );
      }

      let usedNegativeOverride = false;
      const lineResults = [];
      const preparedItems: Array<{
        itemId: string;
        product: Product;
        draft: SaleLineDraft;
        tax: ReturnType<typeof calculateGstLine>;
      }> = [];
      let cogsTotal = 0;

      for (let i = 0; i < payload.items.length; i++) {
        const snap = prodSnaps[i];
        if (!snap.exists()) throw new Error('Selected product no longer exists.');
        const product = { id: snap.id, ...snap.data() } as Product;
        if (!product.active) throw new Error(`Product "${product.name}" is inactive.`);

        const draft = payload.items[i];
        if (draft.quantity <= 0) throw new Error(`Quantity for "${product.name}" must be greater than zero.`);

        const totalReqForProduct = requestedTotals.get(product.id) || draft.quantity;
        if (totalReqForProduct > product.currentStock) {
          if (payload.isAdmin && biz.allowNegativeStockException && payload.approveStockException) {
            usedNegativeOverride = true;
          } else {
            throw new Error(
              `Insufficient stock for "${product.name}": Available ${product.currentStock} ${product.unit}, requested ${totalReqForProduct} ${product.unit}.`,
            );
          }
        }

        const tax = calculateGstLine({
          quantity: draft.quantity,
          rate: draft.rate,
          discount: draft.discount,
          gstRate: draft.gstRate,
          taxInclusive: draft.taxInclusive,
          supplyType,
        });
        cogsTotal = round2(cogsTotal + draft.quantity * product.purchasePrice);
        lineResults.push(tax);
        preparedItems.push({ itemId: makeId('si'), product, draft, tax });
      }

      const totals = aggregateInvoiceTotals(lineResults);
      const paid =
        payload.paymentMethod === 'credit'
          ? 0
          : Math.min(totals.grandTotal, Math.max(0, round2(payload.paidAmount)));
      const balance = round2(totals.grandTotal - paid);
      const paymentStatus = balance === 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
      const amountInWords = amountToIndianWords(totals.grandTotal);

      tx.set(doc(db, 'sales', saleId), {
        invoiceNumber: finalInvoiceNumber,
        invoiceDate: payload.invoiceDate,
        customerId: customer ? customer.id : '',
        customerName: (customer ? customer.name : payload.customerName).trim() || 'Walk-in Customer',
        customerPhone: (customer ? customer.phone : payload.customerPhone).trim(),
        customerAddress: (customer ? customer.address : payload.customerAddress).trim(),
        customerGstin: (customer ? customer.gstin : payload.customerGstin).trim().toUpperCase(),
        placeOfSupply: payload.placeOfSupply,
        placeOfSupplyCode: payload.placeOfSupplyCode,
        supplyType,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxableValue: totals.taxableValue,
        cgstTotal: totals.cgstTotal,
        sgstTotal: totals.sgstTotal,
        igstTotal: totals.igstTotal,
        roundOff: totals.roundOff,
        grandTotal: totals.grandTotal,
        cogsTotal,
        amountInWords,
        paymentMethod: payload.paymentMethod,
        paidAmount: paid,
        balanceAmount: balance,
        paymentStatus,
        status: 'active',
        cancelReason: '',
        stockExceptionApproved: usedNegativeOverride,
        itemCount: preparedItems.length,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Track cumulative stock updates per productId
      const runningStockMap = new Map<string, { soldQty: number; currentStock: number }>();

      for (const entry of preparedItems) {
        tx.set(doc(db, 'sale_items', entry.itemId), {
          saleId,
          invoiceNumber: finalInvoiceNumber,
          invoiceDate: payload.invoiceDate,
          productId: entry.product.id,
          productName: entry.product.name,
          hsnCode: entry.product.hsnCode,
          unit: entry.product.unit,
          quantity: round2(entry.draft.quantity),
          rate: round2(entry.draft.rate),
          purchaseCost: round2(entry.product.purchasePrice),
          discount: entry.tax.discount,
          taxInclusive: entry.draft.taxInclusive,
          taxableValue: entry.tax.taxableValue,
          gstRate: round2(entry.draft.gstRate),
          cgstAmount: entry.tax.cgstAmount,
          sgstAmount: entry.tax.sgstAmount,
          igstAmount: entry.tax.igstAmount,
          lineTotal: entry.tax.lineTotal,
          createdBy: actorUid,
          createdAt: serverTimestamp(),
        });

        const prevState = runningStockMap.get(entry.product.id) ?? {
          soldQty: entry.product.soldQty,
          currentStock: entry.product.currentStock,
        };
        const nextSoldQty = round2(prevState.soldQty + entry.draft.quantity);
        const nextStock = computeAvailableStock({
          openingStock: entry.product.openingStock,
          purchasedQty: entry.product.purchasedQty,
          salesReturnedQty: entry.product.salesReturnedQty,
          soldQty: nextSoldQty,
          purchaseReturnedQty: entry.product.purchaseReturnedQty,
          adjustedQty: entry.product.adjustedQty,
        });
        runningStockMap.set(entry.product.id, { soldQty: nextSoldQty, currentStock: nextStock });

        tx.set(doc(db, 'stock_movements', makeId('mov')), {
          productId: entry.product.id,
          productName: entry.product.name,
          productCode: entry.product.productCode,
          movementType: 'sale',
          quantityDelta: -round2(entry.draft.quantity),
          previousStock: prevState.currentStock,
          newStock: nextStock,
          referenceType: 'sale',
          referenceId: saleId,
          referenceNumber: finalInvoiceNumber,
          reason: `Tax Invoice ${finalInvoiceNumber}`,
          movementDate: payload.invoiceDate,
          createdBy: actorUid,
          createdAt: serverTimestamp(),
        });
      }

      for (const [productId, state] of runningStockMap.entries()) {
        tx.update(doc(db, 'products', productId), {
          soldQty: state.soldQty,
          currentStock: state.currentStock,
          updatedAt: serverTimestamp(),
        });
      }

      if (customer && custRef) {
        tx.update(custRef, {
          totalPurchases: round2(customer.totalPurchases + totals.grandTotal),
          pendingBalance: round2(customer.pendingBalance + balance),
          updatedAt: serverTimestamp(),
        });
      }

      if (paid > 0) {
        const payMethod: LedgerPaymentMethod =
          payload.paymentMethod === 'cash' ||
          payload.paymentMethod === 'upi' ||
          payload.paymentMethod === 'card'
            ? payload.paymentMethod
            : 'cash';
        tx.set(doc(db, 'payments', makeId('pay')), {
          partyType: 'customer',
          partyId: customer ? customer.id : '',
          partyName: (customer ? customer.name : payload.customerName).trim() || 'Walk-in Customer',
          referenceType: 'sale',
          referenceId: saleId,
          referenceNumber: finalInvoiceNumber,
          amount: paid,
          paymentMethod: payMethod,
          paymentDate: payload.invoiceDate,
          notes: `Payment received on invoice ${finalInvoiceNumber}`,
          createdBy: actorUid,
          createdAt: serverTimestamp(),
        });
      }

      if (!customNo) {
        tx.update(bizRef, {
          nextInvoiceNumber: biz.nextInvoiceNumber + 1,
          updatedBy: actorUid,
          updatedAt: serverTimestamp(),
        });
      }

      addAuditLogToTx(
        tx,
        actorUid,
        actorEmail,
        'CREATE_SALE_INVOICE',
        'sale',
        saleId,
        `Issued GST Invoice ${finalInvoiceNumber} (${supplyType.toUpperCase()}) for ${totals.grandTotal}`,
      );
    });

    return { saleId, invoiceNumber: finalInvoiceNumber };
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `sales/${saleId}`);
  }
}

export async function recordPartyPaymentTransaction(
  payload: {
    partyType: 'customer' | 'supplier';
    partyId: string;
    referenceType: 'sale' | 'purchase' | 'account';
    referenceId: string;
    referenceNumber: string;
    amount: number;
    paymentMethod: LedgerPaymentMethod;
    paymentDate: string;
    notes: string;
  },
  actorUid: string,
  actorEmail: string,
) {
  const amt = round2(payload.amount);
  if (amt <= 0) throw new Error('Payment amount must be greater than zero.');

  try {
    await runTransaction(db, async (tx) => {
      const partyColl = payload.partyType === 'customer' ? 'customers' : 'suppliers';
      const partyRef = payload.partyId ? doc(db, partyColl, payload.partyId) : null;
      const partySnap = partyRef ? await tx.get(partyRef) : null;

      let partyName = payload.referenceNumber;
      if (partySnap?.exists()) {
        partyName = (partySnap.data() as Customer | Supplier).name;
      }

      if (payload.referenceType === 'sale' && payload.referenceId) {
        const saleRef = doc(db, 'sales', payload.referenceId);
        const saleSnap = await tx.get(saleRef);
        if (!saleSnap.exists()) throw new Error('Referenced invoice not found.');
        const sale = saleSnap.data() as Sale;
        if (sale.status === 'cancelled') throw new Error('Cannot record payment against a cancelled invoice.');
        const applied = Math.min(sale.balanceAmount, amt);
        const newPaid = round2(sale.paidAmount + applied);
        const newBal = round2(sale.grandTotal - newPaid);
        tx.update(saleRef, {
          paidAmount: newPaid,
          balanceAmount: newBal,
          paymentStatus: newBal === 0 ? 'paid' : 'partial',
          updatedAt: serverTimestamp(),
        });
        partyName = sale.customerName;
      }

      if (payload.referenceType === 'purchase' && payload.referenceId) {
        const purRef = doc(db, 'purchases', payload.referenceId);
        const purSnap = await tx.get(purRef);
        if (!purSnap.exists()) throw new Error('Referenced purchase not found.');
        const pur = purSnap.data() as Purchase;
        const applied = Math.min(pur.balanceAmount, amt);
        const newPaid = round2(pur.paidAmount + applied);
        const newBal = round2(pur.grandTotal - newPaid);
        tx.update(purRef, {
          paidAmount: newPaid,
          balanceAmount: newBal,
          paymentStatus: newBal === 0 ? 'paid' : 'partial',
          updatedAt: serverTimestamp(),
        });
        partyName = pur.supplierName;
      }

      if (partySnap?.exists() && partyRef) {
        if (payload.partyType === 'customer') {
          const cust = partySnap.data() as Customer;
          tx.update(partyRef, {
            pendingBalance: Math.max(0, round2(cust.pendingBalance - amt)),
            updatedAt: serverTimestamp(),
          });
        } else {
          const supp = partySnap.data() as Supplier;
          tx.update(partyRef, {
            outstandingBalance: Math.max(0, round2(supp.outstandingBalance - amt)),
            updatedAt: serverTimestamp(),
          });
        }
      }

      const payId = makeId('pay');
      tx.set(doc(db, 'payments', payId), {
        partyType: payload.partyType,
        partyId: payload.partyId,
        partyName,
        referenceType: payload.referenceType,
        referenceId: payload.referenceId,
        referenceNumber: payload.referenceNumber,
        amount: amt,
        paymentMethod: payload.paymentMethod,
        paymentDate: payload.paymentDate,
        notes: payload.notes.trim(),
        createdBy: actorUid,
        createdAt: serverTimestamp(),
      });

      addAuditLogToTx(
        tx,
        actorUid,
        actorEmail,
        'RECORD_PAYMENT',
        'payment',
        payId,
        `Recorded ${payload.partyType} payment of ${amt} (${payload.referenceNumber})`,
      );
    });
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{')) throw err;
    handleFirestoreError(err, OperationType.WRITE, 'payments');
  }
}

export async function cancelSaleTransaction(
  sale: Sale,
  items: SaleItem[],
  cancelReason: string,
  actorUid: string,
  actorEmail: string,
) {
  if (!cancelReason.trim()) throw new Error('Cancellation reason is required.');
  if (sale.status === 'cancelled') throw new Error('Invoice is already cancelled.');

  try {
    await runTransaction(db, async (tx) => {
      const saleRef = doc(db, 'sales', sale.id);
      const saleSnap = await tx.get(saleRef);
      if (!saleSnap.exists()) throw new Error('Invoice not found.');
      const currentSale = saleSnap.data() as Sale;
      if (currentSale.status === 'cancelled') throw new Error('Invoice already cancelled.');

      const custRef = sale.customerId ? doc(db, 'customers', sale.customerId) : null;
      const custSnap = custRef ? await tx.get(custRef) : null;
      const prodSnaps = await Promise.all(
        items.map((item) => tx.get(doc(db, 'products', item.productId))),
      );

      tx.update(saleRef, {
        status: 'cancelled',
        cancelReason: cancelReason.trim(),
        updatedAt: serverTimestamp(),
      });

      const stockTrack = new Map<string, { soldQty: number; currentStock: number }>();

      for (let i = 0; i < items.length; i++) {
        const snap = prodSnaps[i];
        if (!snap.exists()) continue;
        const prod = { id: snap.id, ...snap.data() } as Product;
        const item = items[i];
        const prev = stockTrack.get(prod.id) ?? {
          soldQty: prod.soldQty,
          currentStock: prod.currentStock,
        };
        const nextSold = Math.max(0, round2(prev.soldQty - item.quantity));
        const nextStock = computeAvailableStock({
          openingStock: prod.openingStock,
          purchasedQty: prod.purchasedQty,
          salesReturnedQty: prod.salesReturnedQty,
          soldQty: nextSold,
          purchaseReturnedQty: prod.purchaseReturnedQty,
          adjustedQty: prod.adjustedQty,
        });
        stockTrack.set(prod.id, { soldQty: nextSold, currentStock: nextStock });

        tx.set(doc(db, 'stock_movements', makeId('mov')), {
          productId: prod.id,
          productName: prod.name,
          productCode: prod.productCode,
          movementType: 'cancellation_restore',
          quantityDelta: round2(item.quantity),
          previousStock: prev.currentStock,
          newStock: nextStock,
          referenceType: 'sale_cancellation',
          referenceId: sale.id,
          referenceNumber: sale.invoiceNumber,
          reason: `Invoice cancelled: ${cancelReason.trim()}`,
          movementDate: todayISO(),
          createdBy: actorUid,
          createdAt: serverTimestamp(),
        });
      }

      for (const [productId, state] of stockTrack.entries()) {
        tx.update(doc(db, 'products', productId), {
          soldQty: state.soldQty,
          currentStock: state.currentStock,
          updatedAt: serverTimestamp(),
        });
      }

      if (custSnap?.exists() && custRef) {
        const cust = custSnap.data() as Customer;
        tx.update(custRef, {
          totalPurchases: Math.max(0, round2(cust.totalPurchases - sale.grandTotal)),
          pendingBalance: Math.max(0, round2(cust.pendingBalance - sale.balanceAmount)),
          updatedAt: serverTimestamp(),
        });
      }

      addAuditLogToTx(
        tx,
        actorUid,
        actorEmail,
        'CANCEL_INVOICE',
        'sale',
        sale.id,
        `Cancelled GST Invoice ${sale.invoiceNumber}: ${cancelReason.trim()}`,
      );
    });
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `sales/${sale.id}`);
  }
}

export async function createSalesReturnTransaction(
  payload: {
    sale: Sale;
    saleItem: SaleItem;
    quantity: number;
    reason: string;
    returnDate: string;
  },
  actorUid: string,
  actorEmail: string,
): Promise<string> {
  const qty = round2(payload.quantity);
  if (qty <= 0 || qty > payload.saleItem.quantity) {
    throw new Error(`Return quantity must be between 0.01 and ${payload.saleItem.quantity}.`);
  }

  const returnId = makeId('ret');
  const bizRef = doc(db, 'businesses', BUSINESS_DOC_ID);
  const prodRef = doc(db, 'products', payload.saleItem.productId);
  const custRef = payload.sale.customerId ? doc(db, 'customers', payload.sale.customerId) : null;

  try {
    await runTransaction(db, async (tx) => {
      const [bizSnap, prodSnap] = await Promise.all([tx.get(bizRef), tx.get(prodRef)]);
      if (!bizSnap.exists() || !prodSnap.exists()) throw new Error('Referenced business or product not found.');
      const biz = bizSnap.data() as BusinessSettings;
      const prod = { id: prodSnap.id, ...prodSnap.data() } as Product;
      const custSnap = custRef ? await tx.get(custRef) : null;

      const ratio = qty / payload.saleItem.quantity;
      const taxableValue = round2(payload.saleItem.taxableValue * ratio);
      const cgstTotal = round2(payload.saleItem.cgstAmount * ratio);
      const sgstTotal = round2(payload.saleItem.sgstAmount * ratio);
      const igstTotal = round2(payload.saleItem.igstAmount * ratio);
      const gstAmount = round2(cgstTotal + sgstTotal + igstTotal);
      const totalAmount = round2(taxableValue + gstAmount);

      const noteNumber = `CN-${String(biz.nextCreditNoteNumber).padStart(4, '0')}`;

      tx.set(doc(db, 'returns', returnId), {
        returnType: 'sales_return',
        returnNumber: noteNumber,
        referenceId: payload.sale.id,
        referenceNumber: payload.sale.invoiceNumber,
        partyId: payload.sale.customerId,
        partyName: payload.sale.customerName,
        productId: prod.id,
        productName: prod.name,
        quantity: qty,
        taxableValue,
        gstAmount,
        totalAmount,
        reason: payload.reason.trim(),
        returnDate: payload.returnDate,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'credit_notes', makeId('cn')), {
        noteNumber,
        saleId: payload.sale.id,
        invoiceNumber: payload.sale.invoiceNumber,
        customerId: payload.sale.customerId,
        customerName: payload.sale.customerName,
        supplyType: payload.sale.supplyType,
        taxableValue,
        cgstTotal,
        sgstTotal,
        igstTotal,
        totalAmount,
        reason: payload.reason.trim(),
        noteDate: payload.returnDate,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
      });

      const newSalesReturned = round2(prod.salesReturnedQty + qty);
      const newStock = computeAvailableStock({
        openingStock: prod.openingStock,
        purchasedQty: prod.purchasedQty,
        salesReturnedQty: newSalesReturned,
        soldQty: prod.soldQty,
        purchaseReturnedQty: prod.purchaseReturnedQty,
        adjustedQty: prod.adjustedQty,
      });

      tx.update(prodRef, {
        salesReturnedQty: newSalesReturned,
        currentStock: newStock,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'stock_movements', makeId('mov')), {
        productId: prod.id,
        productName: prod.name,
        productCode: prod.productCode,
        movementType: 'sales_return',
        quantityDelta: qty,
        previousStock: prod.currentStock,
        newStock,
        referenceType: 'credit_note',
        referenceId: returnId,
        referenceNumber: noteNumber,
        reason: `Sales Return against ${payload.sale.invoiceNumber}: ${payload.reason.trim()}`,
        movementDate: payload.returnDate,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
      });

      if (custSnap?.exists() && custRef) {
        const cust = custSnap.data() as Customer;
        tx.update(custRef, {
          pendingBalance: Math.max(0, round2(cust.pendingBalance - totalAmount)),
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(bizRef, {
        nextCreditNoteNumber: biz.nextCreditNoteNumber + 1,
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      });

      addAuditLogToTx(
        tx,
        actorUid,
        actorEmail,
        'SALES_RETURN',
        'credit_note',
        returnId,
        `Issued Credit Note ${noteNumber} for ${qty} x ${prod.name} (${payload.sale.invoiceNumber})`,
      );
    });
    return returnId;
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `returns/${returnId}`);
  }
}

export async function createPurchaseReturnTransaction(
  payload: {
    purchase: Purchase;
    purchaseItem: PurchaseItem;
    quantity: number;
    reason: string;
    returnDate: string;
  },
  actorUid: string,
  actorEmail: string,
): Promise<string> {
  const qty = round2(payload.quantity);
  if (qty <= 0 || qty > payload.purchaseItem.quantity) {
    throw new Error(`Return quantity must be between 0.01 and ${payload.purchaseItem.quantity}.`);
  }

  const returnId = makeId('ret');
  const bizRef = doc(db, 'businesses', BUSINESS_DOC_ID);
  const prodRef = doc(db, 'products', payload.purchaseItem.productId);
  const suppRef = doc(db, 'suppliers', payload.purchase.supplierId);

  try {
    await runTransaction(db, async (tx) => {
      const [bizSnap, prodSnap, suppSnap] = await Promise.all([
        tx.get(bizRef),
        tx.get(prodRef),
        tx.get(suppRef),
      ]);
      if (!bizSnap.exists() || !prodSnap.exists() || !suppSnap.exists()) {
        throw new Error('Referenced business, product, or supplier not found.');
      }
      const biz = bizSnap.data() as BusinessSettings;
      const prod = { id: prodSnap.id, ...prodSnap.data() } as Product;
      const supp = suppSnap.data() as Supplier;

      if (prod.currentStock < qty) {
        throw new Error(`Insufficient stock (${prod.currentStock}) to return ${qty} units to supplier.`);
      }

      const ratio = qty / payload.purchaseItem.quantity;
      const taxableValue = round2(payload.purchaseItem.taxableValue * ratio);
      const cgstTotal = round2(payload.purchaseItem.cgstAmount * ratio);
      const sgstTotal = round2(payload.purchaseItem.sgstAmount * ratio);
      const igstTotal = round2(payload.purchaseItem.igstAmount * ratio);
      const gstAmount = round2(cgstTotal + sgstTotal + igstTotal);
      const totalAmount = round2(taxableValue + gstAmount);

      const noteNumber = `DN-${String(biz.nextDebitNoteNumber).padStart(4, '0')}`;

      tx.set(doc(db, 'returns', returnId), {
        returnType: 'purchase_return',
        returnNumber: noteNumber,
        referenceId: payload.purchase.id,
        referenceNumber: payload.purchase.supplierInvoiceNumber,
        partyId: payload.purchase.supplierId,
        partyName: payload.purchase.supplierName,
        productId: prod.id,
        productName: prod.name,
        quantity: qty,
        taxableValue,
        gstAmount,
        totalAmount,
        reason: payload.reason.trim(),
        returnDate: payload.returnDate,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'debit_notes', makeId('dn')), {
        noteNumber,
        purchaseId: payload.purchase.id,
        supplierInvoiceNumber: payload.purchase.supplierInvoiceNumber,
        supplierId: payload.purchase.supplierId,
        supplierName: payload.purchase.supplierName,
        supplyType: payload.purchase.supplyType,
        taxableValue,
        cgstTotal,
        sgstTotal,
        igstTotal,
        totalAmount,
        reason: payload.reason.trim(),
        noteDate: payload.returnDate,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
      });

      const newPurRet = round2(prod.purchaseReturnedQty + qty);
      const newStock = computeAvailableStock({
        openingStock: prod.openingStock,
        purchasedQty: prod.purchasedQty,
        salesReturnedQty: prod.salesReturnedQty,
        soldQty: prod.soldQty,
        purchaseReturnedQty: newPurRet,
        adjustedQty: prod.adjustedQty,
      });

      tx.update(prodRef, {
        purchaseReturnedQty: newPurRet,
        currentStock: newStock,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'stock_movements', makeId('mov')), {
        productId: prod.id,
        productName: prod.name,
        productCode: prod.productCode,
        movementType: 'purchase_return',
        quantityDelta: -qty,
        previousStock: prod.currentStock,
        newStock,
        referenceType: 'debit_note',
        referenceId: returnId,
        referenceNumber: noteNumber,
        reason: `Purchase Return (${payload.purchase.supplierInvoiceNumber}): ${payload.reason.trim()}`,
        movementDate: payload.returnDate,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
      });

      tx.update(suppRef, {
        outstandingBalance: Math.max(0, round2(supp.outstandingBalance - totalAmount)),
        updatedAt: serverTimestamp(),
      });

      tx.update(bizRef, {
        nextDebitNoteNumber: biz.nextDebitNoteNumber + 1,
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      });

      addAuditLogToTx(
        tx,
        actorUid,
        actorEmail,
        'PURCHASE_RETURN',
        'debit_note',
        returnId,
        `Issued Debit Note ${noteNumber} for ${qty} x ${prod.name}`,
      );
    });
    return returnId;
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `returns/${returnId}`);
  }
}

export async function adjustStockTransaction(
  payload: {
    productId: string;
    mode: 'adjustment' | 'verification';
    quantityDeltaOrPhysicalCount: number;
    reason: string;
    movementDate: string;
  },
  actorUid: string,
  actorEmail: string,
) {
  const prodRef = doc(db, 'products', payload.productId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(prodRef);
      if (!snap.exists()) throw new Error('Product not found.');
      const prod = { id: snap.id, ...snap.data() } as Product;

      const delta =
        payload.mode === 'verification'
          ? round2(payload.quantityDeltaOrPhysicalCount - prod.currentStock)
          : round2(payload.quantityDeltaOrPhysicalCount);

      if (delta === 0) {
        if (payload.mode === 'verification') {
          tx.set(doc(db, 'stock_movements', makeId('mov')), {
            productId: prod.id,
            productName: prod.name,
            productCode: prod.productCode,
            movementType: 'verification',
            quantityDelta: 0,
            previousStock: prod.currentStock,
            newStock: prod.currentStock,
            referenceType: 'verification',
            referenceId: prod.id,
            referenceNumber: `VER-${todayISO()}`,
            reason: payload.reason.trim() || 'Physical stock verified (no variance)',
            movementDate: payload.movementDate,
            createdBy: actorUid,
            createdAt: serverTimestamp(),
          });
        }
        return;
      }

      const newAdjusted = round2(prod.adjustedQty + delta);
      const newStock = computeAvailableStock({
        openingStock: prod.openingStock,
        purchasedQty: prod.purchasedQty,
        salesReturnedQty: prod.salesReturnedQty,
        soldQty: prod.soldQty,
        purchaseReturnedQty: prod.purchaseReturnedQty,
        adjustedQty: newAdjusted,
      });

      tx.update(prodRef, {
        adjustedQty: newAdjusted,
        currentStock: newStock,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'stock_movements', makeId('mov')), {
        productId: prod.id,
        productName: prod.name,
        productCode: prod.productCode,
        movementType: payload.mode,
        quantityDelta: delta,
        previousStock: prod.currentStock,
        newStock,
        referenceType: payload.mode,
        referenceId: prod.id,
        referenceNumber: `${payload.mode === 'verification' ? 'VER' : 'ADJ'}-${todayISO()}`,
        reason: payload.reason.trim() || 'Manual stock adjustment',
        movementDate: payload.movementDate,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
      });

      addAuditLogToTx(
        tx,
        actorUid,
        actorEmail,
        payload.mode === 'verification' ? 'PHYSICAL_VERIFICATION' : 'STOCK_ADJUSTMENT',
        'product',
        prod.id,
        `${payload.mode === 'verification' ? 'Verified' : 'Adjusted'} ${prod.name}: ${delta >= 0 ? '+' : ''}${delta} (${payload.reason.trim()})`,
      );
    });
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `products/${payload.productId}`);
  }
}

export async function saveExpense(
  input: {
    id?: string;
    title: string;
    category: string;
    amount: number;
    gstAmount: number;
    paymentMethod: LedgerPaymentMethod;
    expenseDate: string;
    vendorName: string;
    notes: string;
  },
  actorUid: string,
  actorEmail: string,
) {
  const id = input.id || makeId('exp');
  const ref = doc(db, 'expenses', id);
  try {
    if (input.id) {
      await updateDoc(ref, {
        title: input.title.trim(),
        category: input.category.trim(),
        amount: round2(input.amount),
        gstAmount: round2(input.gstAmount),
        paymentMethod: input.paymentMethod,
        expenseDate: input.expenseDate,
        vendorName: input.vendorName.trim(),
        notes: input.notes.trim(),
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent(actorUid, actorEmail, 'UPDATE_EXPENSE', 'expense', id, `Updated expense ${input.title}`);
    } else {
      await setDoc(ref, {
        title: input.title.trim(),
        category: input.category.trim(),
        amount: round2(input.amount),
        gstAmount: round2(input.gstAmount),
        paymentMethod: input.paymentMethod,
        expenseDate: input.expenseDate,
        vendorName: input.vendorName.trim(),
        notes: input.notes.trim(),
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent(actorUid, actorEmail, 'CREATE_EXPENSE', 'expense', id, `Recorded expense ${input.title} (${input.amount})`);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `expenses/${id}`);
  }
}

export async function deleteExpenseRecord(expense: Expense, actorUid: string, actorEmail: string) {
  try {
    await deleteDoc(doc(db, 'expenses', expense.id));
    await logAuditEvent(actorUid, actorEmail, 'DELETE_EXPENSE', 'expense', expense.id, `Deleted expense ${expense.title}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `expenses/${expense.id}`);
  }
}

export async function updateUserRoleAndStatus(
  targetUser: AppUser,
  role: UserRole,
  active: boolean,
  actorUid: string,
  actorEmail: string,
) {
  const ref = doc(db, 'users', targetUser.uid);
  try {
    await updateDoc(ref, {
      role,
      roleId: role,
      active,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent(
      actorUid,
      actorEmail,
      'UPDATE_USER_ACCESS',
      'user',
      targetUser.uid,
      `Set ${targetUser.email} role=${role}, active=${active}`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function restoreWorkspaceBackup(
  backup: Record<string, Array<Record<string, unknown>>>,
  actorUid: string,
  actorEmail: string,
): Promise<number> {
  const orderedCollections = [
    'categories',
    'products',
    'customers',
    'suppliers',
    'purchases',
    'purchase_items',
    'sales',
    'sale_items',
    'stock_movements',
    'payments',
    'returns',
    'expenses',
    'credit_notes',
    'debit_notes',
  ];

  let restored = 0;
  let batch = writeBatch(db);
  let ops = 0;

  const flushIfNeeded = async () => {
    if (ops >= 400) {
      await batch.commit();
      batch = writeBatch(db);
      ops = 0;
    }
  };

  try {
    for (const collName of orderedCollections) {
      const items = backup[collName];
      if (!Array.isArray(items)) continue;
      for (const raw of items) {
        const docId = typeof raw.id === 'string' && /^[a-zA-Z0-9_-]+$/.test(raw.id) ? raw.id : makeId(collName.slice(0, 4));
        const clean: Record<string, unknown> = { ...raw };
        delete clean.id;
        clean.createdBy = actorUid;
        clean.createdAt = serverTimestamp();
        if (
          ['categories', 'products', 'customers', 'suppliers', 'purchases', 'sales', 'expenses'].includes(
            collName,
          )
        ) {
          clean.updatedAt = serverTimestamp();
        }
        batch.set(doc(db, collName, docId), clean);
        ops++;
        restored++;
        await flushIfNeeded();
      }
    }

    if (ops > 0) {
      await batch.commit();
    }

    await logAuditEvent(
      actorUid,
      actorEmail,
      'RESTORE_BACKUP',
      'workspace',
      BUSINESS_DOC_ID,
      `Restored ${restored} records from JSON backup`,
    );
    return restored;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'backup_restore');
  }
}
