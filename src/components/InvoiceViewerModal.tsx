import { useState } from 'react';
import { Download, Printer, X, Copy } from 'lucide-react';
import type { BusinessSettings, Sale, SaleItem } from '../types';
import { formatINR } from '../lib/gst';
import { exportInvoicePdf } from '../lib/pdfExport';

interface InvoiceViewerModalProps {
  sale: Sale;
  items: SaleItem[];
  business: BusinessSettings;
  defaultDuplicate?: boolean;
  onClose: () => void;
}

export function InvoiceViewerModal({
  sale,
  items,
  business,
  defaultDuplicate = false,
  onClose,
}: InvoiceViewerModalProps) {
  const [format, setFormat] = useState<'a4' | 'thermal'>('a4');
  const [isDuplicate, setIsDuplicate] = useState(defaultDuplicate);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0 print:block print:overflow-visible">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden print:max-h-none print:overflow-visible print:border-0 print:max-w-none print:rounded-none">
        {/* Toolbar (hidden in print) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-3">
            <h3 className="text-base font-semibold text-slate-900">
              Invoice {sale.invoiceNumber}
            </h3>
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setFormat('a4')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  format === 'a4'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                A4 Tax Invoice
              </button>
              <button
                type="button"
                onClick={() => setFormat('thermal')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  format === 'thermal'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Thermal 80mm
              </button>
            </div>
            <button
              type="button"
              onClick={() => setIsDuplicate((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                isDuplicate
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Copy className="w-3.5 h-3.5" />
              {isDuplicate ? 'Duplicate Copy' : 'Original Copy'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportInvoicePdf(sale, items, business, isDuplicate)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice viewer"
              className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Invoice Viewport */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-100">
          {format === 'a4' ? (
            <div className="print-only-container max-w-[794px] mx-auto bg-white border border-slate-200 p-8 text-slate-900 text-xs leading-relaxed">
              {/* Top Header */}
              <div className="flex items-start justify-between gap-6 border-b border-slate-300 pb-5">
                <div className="flex items-start gap-4">
                  {business.logoDataUrl ? (
                    <img
                      src={business.logoDataUrl}
                      alt={`${business.businessName} logo`}
                      className="w-14 h-14 object-contain border border-slate-200 rounded"
                    />
                  ) : null}
                  <div>
                    <h1 className="text-xl font-bold tracking-tight text-slate-950">
                      {business.businessName.toUpperCase()}
                    </h1>
                    {business.address ? (
                      <p className="text-slate-600 max-w-sm mt-0.5">{business.address}</p>
                    ) : (
                      <p className="text-amber-700 mt-0.5">
                        Business address not configured (update in Settings)
                      </p>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-slate-700">
                      {business.gstin ? (
                        <span className="font-mono-num font-medium">GSTIN: {business.gstin}</span>
                      ) : (
                        <span className="text-amber-700">GSTIN not configured</span>
                      )}
                      <span>
                        State: {business.state} (Code {business.stateCode})
                      </span>
                    </div>
                    {(business.phone || business.email) && (
                      <p className="text-slate-600 mt-0.5">
                        {[business.phone && `Ph: ${business.phone}`, business.email]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-base font-bold text-blue-700 tracking-wide">TAX INVOICE</div>
                  <div className="text-[11px] font-medium text-slate-600 mt-0.5">
                    {isDuplicate ? 'DUPLICATE FOR RECORD' : 'ORIGINAL FOR RECIPIENT'}
                  </div>
                  {sale.status === 'cancelled' && (
                    <div className="mt-1 font-bold text-red-700">CANCELLED INVOICE</div>
                  )}
                  <div className="mt-3 space-y-0.5 font-mono-num text-[11px]">
                    <div>
                      <span className="text-slate-500 font-sans">Invoice No: </span>
                      <span className="font-semibold">{sale.invoiceNumber}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-sans">Date: </span>
                      <span>{sale.invoiceDate}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-sans">Place of Supply: </span>
                      <span>
                        {sale.placeOfSupply} ({sale.placeOfSupplyCode})
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Recipient Block */}
              <div className="grid grid-cols-2 gap-6 py-4 border-b border-slate-200">
                <div>
                  <div className="text-[11px] font-semibold text-slate-500 mb-1">
                    Bill To (Recipient)
                  </div>
                  <div className="font-semibold text-sm text-slate-900">{sale.customerName}</div>
                  {sale.customerAddress && (
                    <p className="text-slate-600 mt-0.5">{sale.customerAddress}</p>
                  )}
                  <div className="mt-1 flex flex-wrap gap-x-3 text-slate-700">
                    {sale.customerPhone && <span>Ph: {sale.customerPhone}</span>}
                    {sale.customerGstin && (
                      <span className="font-mono-num">GSTIN: {sale.customerGstin}</span>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-semibold text-slate-500 mb-1">
                    Tax & Payment Summary
                  </div>
                  <div>
                    Supply Regime:{' '}
                    <span className="font-medium">
                      {sale.supplyType === 'intra'
                        ? 'Intra-State (CGST + SGST)'
                        : 'Inter-State (IGST)'}
                    </span>
                  </div>
                  <div>
                    Payment Mode:{' '}
                    <span className="font-medium uppercase">{sale.paymentMethod}</span>
                  </div>
                  <div>
                    Payment Status:{' '}
                    <span className="font-semibold uppercase">{sale.paymentStatus}</span>
                  </div>
                </div>
              </div>

              {/* Line Items Table */}
              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="py-2 px-2 text-center border border-slate-900">#</th>
                      <th className="py-2 px-2 text-left border border-slate-900">Description</th>
                      <th className="py-2 px-2 text-left border border-slate-900">HSN</th>
                      <th className="py-2 px-2 text-right border border-slate-900">Qty</th>
                      <th className="py-2 px-2 text-right border border-slate-900">Rate</th>
                      <th className="py-2 px-2 text-right border border-slate-900">Disc</th>
                      <th className="py-2 px-2 text-right border border-slate-900">Taxable</th>
                      <th className="py-2 px-2 text-right border border-slate-900">GST%</th>
                      {sale.supplyType === 'intra' ? (
                        <>
                          <th className="py-2 px-2 text-right border border-slate-900">CGST</th>
                          <th className="py-2 px-2 text-right border border-slate-900">SGST</th>
                        </>
                      ) : (
                        <th className="py-2 px-2 text-right border border-slate-900">IGST</th>
                      )}
                      <th className="py-2 px-2 text-right border border-slate-900">Total</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono-num">
                    {items.map((item, idx) => (
                      <tr key={item.id} className="border-b border-slate-200">
                        <td className="py-1.5 px-2 text-center border-x border-slate-200">
                          {idx + 1}
                        </td>
                        <td className="py-1.5 px-2 font-sans font-medium border-x border-slate-200">
                          {item.productName}
                        </td>
                        <td className="py-1.5 px-2 border-x border-slate-200">{item.hsnCode}</td>
                        <td className="py-1.5 px-2 text-right border-x border-slate-200">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="py-1.5 px-2 text-right border-x border-slate-200">
                          {item.rate.toFixed(2)}
                        </td>
                        <td className="py-1.5 px-2 text-right border-x border-slate-200">
                          {item.discount.toFixed(2)}
                        </td>
                        <td className="py-1.5 px-2 text-right border-x border-slate-200">
                          {item.taxableValue.toFixed(2)}
                        </td>
                        <td className="py-1.5 px-2 text-right border-x border-slate-200">
                          {item.gstRate}%
                        </td>
                        {sale.supplyType === 'intra' ? (
                          <>
                            <td className="py-1.5 px-2 text-right border-x border-slate-200">
                              {item.cgstAmount.toFixed(2)}
                            </td>
                            <td className="py-1.5 px-2 text-right border-x border-slate-200">
                              {item.sgstAmount.toFixed(2)}
                            </td>
                          </>
                        ) : (
                          <td className="py-1.5 px-2 text-right border-x border-slate-200">
                            {item.igstAmount.toFixed(2)}
                          </td>
                        )}
                        <td className="py-1.5 px-2 text-right font-semibold border-x border-slate-200">
                          {item.lineTotal.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals & Footer */}
              <div className="grid grid-cols-12 gap-6 mt-6 pt-4 border-t border-slate-300">
                <div className="col-span-7 space-y-3">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500">
                      Amount Chargeable (in words)
                    </div>
                    <div className="font-medium text-slate-900 mt-0.5">{sale.amountInWords}</div>
                  </div>

                  {(business.bankName || business.bankAccountNumber || business.bankIfsc) && (
                    <div className="pt-2 border-t border-slate-200">
                      <div className="text-[11px] font-semibold text-slate-500">
                        Company Bank Details
                      </div>
                      <div className="mt-0.5 text-slate-700 space-y-0.5">
                        {business.bankName && (
                          <div>
                            Bank: {business.bankName}
                            {business.bankBranch ? ` (${business.bankBranch})` : ''}
                          </div>
                        )}
                        {business.bankAccountNumber && (
                          <div className="font-mono-num">A/C No: {business.bankAccountNumber}</div>
                        )}
                        {business.bankIfsc && (
                          <div className="font-mono-num">IFSC: {business.bankIfsc}</div>
                        )}
                      </div>
                    </div>
                  )}

                  <p className="text-[10px] text-slate-500 pt-1">
                    Declaration: We declare that this invoice shows the actual price of the goods
                    described and that all particulars are true and correct under CGST Rule 46.
                  </p>
                </div>

                <div className="col-span-5">
                  <div className="space-y-1.5 text-xs font-mono-num">
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-600">Taxable Value</span>
                      <span>{formatINR(sale.taxableValue)}</span>
                    </div>
                    {sale.supplyType === 'intra' ? (
                      <>
                        <div className="flex justify-between">
                          <span className="font-sans text-slate-600">CGST</span>
                          <span>{formatINR(sale.cgstTotal)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-slate-600">SGST</span>
                          <span>{formatINR(sale.sgstTotal)}</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between">
                        <span className="font-sans text-slate-600">IGST</span>
                        <span>{formatINR(sale.igstTotal)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-600">Round Off</span>
                      <span>{sale.roundOff.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-slate-300 text-sm font-bold text-slate-950">
                      <span className="font-sans">Grand Total</span>
                      <span>{formatINR(sale.grandTotal)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-700">
                      <span className="font-sans">Paid</span>
                      <span>{formatINR(sale.paidAmount)}</span>
                    </div>
                    <div className="flex justify-between text-red-700">
                      <span className="font-sans">Balance Due</span>
                      <span>{formatINR(sale.balanceAmount)}</span>
                    </div>
                  </div>

                  <div className="mt-8 text-right">
                    <div className="font-semibold text-slate-900">
                      For {business.businessName}
                    </div>
                    {business.signatureDataUrl ? (
                      <img
                        src={business.signatureDataUrl}
                        alt="Authorized signature"
                        className="h-10 ml-auto mt-2 object-contain"
                      />
                    ) : (
                      <div className="h-8" />
                    )}
                    <div className="text-[11px] text-slate-600 border-t border-slate-300 inline-block pt-1 px-2">
                      {business.signatureName || 'Authorized Signatory'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Thermal 80mm Receipt Format */
            <div className="print-only-container thermal-receipt-sheet w-[310px] mx-auto bg-white border border-slate-200 p-4 font-mono-num text-[11px] text-slate-900 leading-snug">
              <div className="text-center border-b border-dashed border-slate-400 pb-2.5">
                <div className="text-sm font-bold">{business.businessName.toUpperCase()}</div>
                <div className="font-semibold">TAX INVOICE</div>
                {isDuplicate && <div className="text-[10px]">[DUPLICATE COPY]</div>}
                {business.address && <div className="text-[10px] mt-0.5">{business.address}</div>}
                {business.gstin && <div className="text-[10px]">GSTIN: {business.gstin}</div>}
                {business.phone && <div className="text-[10px]">Ph: {business.phone}</div>}
              </div>

              <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5 text-[10px]">
                <div className="flex justify-between">
                  <span>Bill No: {sale.invoiceNumber}</span>
                  <span>{sale.invoiceDate}</span>
                </div>
                <div>Customer: {sale.customerName}</div>
                {sale.customerGstin && <div>Cust GSTIN: {sale.customerGstin}</div>}
                <div>
                  POS: {sale.placeOfSupply} ({sale.placeOfSupplyCode})
                </div>
              </div>

              <div className="py-2 border-b border-dashed border-slate-400">
                <div className="flex justify-between font-bold border-b border-slate-300 pb-1 mb-1">
                  <span>Item</span>
                  <span>Qty x Rate = Amt</span>
                </div>
                {items.map((item) => (
                  <div key={item.id} className="mb-1.5">
                    <div className="font-semibold truncate">{item.productName}</div>
                    <div className="flex justify-between text-[10px] text-slate-700">
                      <span>
                        HSN {item.hsnCode} · GST {item.gstRate}%
                      </span>
                      <span>
                        {item.quantity}x{item.rate.toFixed(0)} = {item.lineTotal.toFixed(2)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5">
                <div className="flex justify-between">
                  <span>Taxable Value</span>
                  <span>{sale.taxableValue.toFixed(2)}</span>
                </div>
                {sale.supplyType === 'intra' ? (
                  <>
                    <div className="flex justify-between">
                      <span>CGST</span>
                      <span>{sale.cgstTotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>SGST</span>
                      <span>{sale.sgstTotal.toFixed(2)}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between">
                    <span>IGST</span>
                    <span>{sale.igstTotal.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Round Off</span>
                  <span>{sale.roundOff.toFixed(2)}</span>
                </div>
                <div className="flex justify-between font-bold text-xs pt-1 border-t border-slate-300">
                  <span>GRAND TOTAL</span>
                  <span>{formatINR(sale.grandTotal)}</span>
                </div>
                <div className="flex justify-between text-[10px]">
                  <span>Paid ({sale.paymentMethod.toUpperCase()})</span>
                  <span>{formatINR(sale.paidAmount)}</span>
                </div>
                {sale.balanceAmount > 0 && (
                  <div className="flex justify-between text-[10px] font-semibold">
                    <span>Balance</span>
                    <span>{formatINR(sale.balanceAmount)}</span>
                  </div>
                )}
              </div>

              <div className="pt-2 text-center text-[10px] text-slate-600">
                <div>Thank you for your business!</div>
                <div>{business.businessName} · Andhra Pradesh (37)</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
