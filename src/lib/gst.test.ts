import assert from 'node:assert/strict';
import {
  aggregateInvoiceTotals,
  amountToIndianWords,
  calculateGstLine,
  computeAvailableStock,
  determineSupplyType,
  isValidGstin,
} from './gst.ts';

// 1. Supply type determination (Andhra Pradesh 37)
assert.equal(determineSupplyType('37', '37'), 'intra');
assert.equal(determineSupplyType('37', '36'), 'inter');

// 2. Intra-state tax-exclusive calculation with pre-tax discount
const intraLine = calculateGstLine({
  quantity: 10,
  rate: 100,
  discount: 100,
  gstRate: 18,
  taxInclusive: false,
  supplyType: 'intra',
});
assert.equal(intraLine.taxableValue, 900);
assert.equal(intraLine.cgstAmount, 81);
assert.equal(intraLine.sgstAmount, 81);
assert.equal(intraLine.igstAmount, 0);
assert.equal(intraLine.lineTotal, 1062);

// 3. Inter-state tax-inclusive calculation
const interLine = calculateGstLine({
  quantity: 1,
  rate: 1180,
  discount: 0,
  gstRate: 18,
  taxInclusive: true,
  supplyType: 'inter',
});
assert.equal(interLine.taxableValue, 1000);
assert.equal(interLine.cgstAmount, 0);
assert.equal(interLine.sgstAmount, 0);
assert.equal(interLine.igstAmount, 180);
assert.equal(interLine.lineTotal, 1180);

// 4. Multi-rate aggregation & rounding
const totals = aggregateInvoiceTotals([
  intraLine,
  calculateGstLine({
    quantity: 3,
    rate: 100.33,
    discount: 0,
    gstRate: 5,
    taxInclusive: false,
    supplyType: 'intra',
  }),
]);
assert.equal(totals.grandTotal, Math.round(totals.exactTotal));

// 5. Stock formula verification
assert.equal(
  computeAvailableStock({
    openingStock: 50,
    purchasedQty: 30,
    salesReturnedQty: 5,
    soldQty: 20,
    purchaseReturnedQty: 3,
    adjustedQty: -2,
  }),
  60,
);

// 6. Indian numbering words & GSTIN validation
assert.equal(amountToIndianWords(12540), 'Rupees Twelve Thousand Five Hundred Forty Only');
assert.equal(isValidGstin('37ABCDE1234F1Z5'), true);
assert.equal(isValidGstin('INVALID'), false);

console.log('All JP Traders GST & Stock verification tests passed.');
