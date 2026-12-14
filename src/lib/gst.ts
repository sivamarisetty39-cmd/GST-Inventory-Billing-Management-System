import type { SupplyType } from '../types';

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidGstin(gstin: string): boolean {
  if (!gstin.trim()) return true; // Optional for unregistered parties / unset profile
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(
    gstin.trim().toUpperCase(),
  );
}

export function extractStateCodeFromGstin(gstin: string): string | null {
  const cleaned = gstin.trim().toUpperCase();
  if (/^[0-9]{2}/.test(cleaned)) {
    return cleaned.slice(0, 2);
  }
  return null;
}

export function determineSupplyType(
  supplierStateCode: string,
  placeOfSupplyCode: string,
): SupplyType {
  return supplierStateCode === placeOfSupplyCode ? 'intra' : 'inter';
}

export interface LineTaxInput {
  quantity: number;
  rate: number;
  discount: number;
  gstRate: number;
  taxInclusive: boolean;
  supplyType: SupplyType;
}

export interface LineTaxResult {
  grossAmount: number;
  discount: number;
  taxableValue: number;
  gstAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
}

export function calculateGstLine(input: LineTaxInput): LineTaxResult {
  const qty = Math.max(0, Number(input.quantity) || 0);
  const rate = Math.max(0, Number(input.rate) || 0);
  const rawGross = round2(qty * rate);
  const discount = Math.min(rawGross, Math.max(0, round2(Number(input.discount) || 0)));
  const gstRate = Math.max(0, Number(input.gstRate) || 0);

  let taxableValue = 0;
  let gstAmount = 0;
  let lineTotal = 0;

  if (input.taxInclusive) {
    const netInclusive = round2(rawGross - discount);
    taxableValue = gstRate > 0 ? round2(netInclusive / (1 + gstRate / 100)) : netInclusive;
    gstAmount = round2(netInclusive - taxableValue);
    lineTotal = netInclusive;
  } else {
    taxableValue = round2(rawGross - discount);
    gstAmount = round2((taxableValue * gstRate) / 100);
    lineTotal = round2(taxableValue + gstAmount);
  }

  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;

  if (input.supplyType === 'intra') {
    cgstAmount = round2(gstAmount / 2);
    sgstAmount = round2(gstAmount - cgstAmount);
  } else {
    igstAmount = gstAmount;
  }

  return {
    grossAmount: rawGross,
    discount,
    taxableValue,
    gstAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    lineTotal,
  };
}

export interface InvoiceTotals {
  subtotal: number;
  discountTotal: number;
  taxableValue: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  exactTotal: number;
  roundOff: number;
  grandTotal: number;
}

export function aggregateInvoiceTotals(lines: LineTaxResult[]): InvoiceTotals {
  let subtotal = 0;
  let discountTotal = 0;
  let taxableValue = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;

  for (const line of lines) {
    subtotal = round2(subtotal + line.grossAmount);
    discountTotal = round2(discountTotal + line.discount);
    taxableValue = round2(taxableValue + line.taxableValue);
    cgstTotal = round2(cgstTotal + line.cgstAmount);
    sgstTotal = round2(sgstTotal + line.sgstAmount);
    igstTotal = round2(igstTotal + line.igstAmount);
  }

  const exactTotal = round2(taxableValue + cgstTotal + sgstTotal + igstTotal);
  const grandTotal = Math.round(exactTotal);
  const roundOff = round2(grandTotal - exactTotal);

  return {
    subtotal,
    discountTotal,
    taxableValue,
    cgstTotal,
    sgstTotal,
    igstTotal,
    exactTotal,
    roundOff,
    grandTotal,
  };
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}`.trim();
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(`${ONES[h]} Hundred`);
  if (rem > 0) parts.push(twoDigits(rem));
  return parts.join(' ').trim();
}

export function amountToIndianWords(amount: number): string {
  const safe = Math.max(0, round2(amount));
  const rupees = Math.floor(safe);
  const paise = Math.round((safe - rupees) * 100);

  if (rupees === 0 && paise === 0) {
    return 'Rupees Zero Only';
  }

  const parts: string[] = [];
  let n = rupees;
  const crores = Math.floor(n / 10000000);
  n %= 10000000;
  const lakhs = Math.floor(n / 100000);
  n %= 100000;
  const thousands = Math.floor(n / 1000);
  n %= 1000;

  if (crores > 0) parts.push(`${twoDigits(crores)} Crore`);
  if (lakhs > 0) parts.push(`${twoDigits(lakhs)} Lakh`);
  if (thousands > 0) parts.push(`${twoDigits(thousands)} Thousand`);
  if (n > 0) parts.push(threeDigits(n));

  let result = `Rupees ${parts.join(' ').trim() || 'Zero'}`;
  if (paise > 0) {
    result += ` and ${twoDigits(paise)} Paise`;
  }
  return `${result} Only`;
}

export function computeAvailableStock(fields: {
  openingStock: number;
  purchasedQty: number;
  salesReturnedQty: number;
  soldQty: number;
  purchaseReturnedQty: number;
  adjustedQty: number;
}): number {
  return round2(
    (fields.openingStock || 0) +
      (fields.purchasedQty || 0) +
      (fields.salesReturnedQty || 0) -
      (fields.soldQty || 0) -
      (fields.purchaseReturnedQty || 0) +
      (fields.adjustedQty || 0),
  );
}
