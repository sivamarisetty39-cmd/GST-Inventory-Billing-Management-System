import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { BusinessSettings, Sale, SaleItem } from '../types';
import { formatINR } from './gst';

export function exportInvoicePdf(
  sale: Sale,
  items: SaleItem[],
  business: BusinessSettings,
  isDuplicate = false,
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(business.businessName.toUpperCase() || 'JP TRADERS', 40, 44);

  doc.setFontSize(12);
  doc.setTextColor(37, 99, 235);
  doc.text('TAX INVOICE', pageWidth - 40, 44, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const copyLabel = isDuplicate ? 'DUPLICATE FOR TRANSPORTER / RECORD' : 'ORIGINAL FOR RECIPIENT';
  doc.text(copyLabel, pageWidth - 40, 58, { align: 'right' });

  // Supplier details (only configured values — never invent fake GSTIN/address)
  let y = 64;
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  if (business.address) {
    const addrLines = doc.splitTextToSize(business.address, 260);
    doc.text(addrLines, 40, y);
    y += addrLines.length * 11;
  }
  if (business.gstin) {
    doc.text(`GSTIN: ${business.gstin}`, 40, y);
    y += 12;
  }
  doc.text(`State: ${business.state} (Code: ${business.stateCode}) · ${business.gstRegistrationType}`, 40, y);
  y += 12;
  if (business.phone || business.email) {
    doc.text([business.phone ? `Ph: ${business.phone}` : '', business.email].filter(Boolean).join(' · '), 40, y);
    y += 12;
  }

  // Invoice metadata box on right
  const metaY = 74;
  doc.setFont('helvetica', 'bold');
  doc.text(`Invoice No: ${sale.invoiceNumber}`, pageWidth - 40, metaY, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${sale.invoiceDate}`, pageWidth - 40, metaY + 13, { align: 'right' });
  doc.text(`Place of Supply: ${sale.placeOfSupply} (${sale.placeOfSupplyCode})`, pageWidth - 40, metaY + 26, {
    align: 'right',
  });
  doc.text(
    `Supply Type: ${sale.supplyType === 'intra' ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)'}`,
    pageWidth - 40,
    metaY + 39,
    { align: 'right' },
  );
  doc.text(`Status: ${sale.paymentStatus.toUpperCase()} (${sale.paymentMethod.toUpperCase()})`, pageWidth - 40, metaY + 52, {
    align: 'right',
  });

  // Divider
  const boxTop = Math.max(y + 10, metaY + 66);
  doc.setDrawColor(203, 213, 225);
  doc.line(40, boxTop, pageWidth - 40, boxTop);

  // Bill To
  let billY = boxTop + 16;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('BILL TO (RECIPIENT):', 40, billY);
  billY += 13;
  doc.setFont('helvetica', 'bold');
  doc.text(sale.customerName, 40, billY);
  billY += 12;
  doc.setFont('helvetica', 'normal');
  if (sale.customerAddress) {
    const cLines = doc.splitTextToSize(sale.customerAddress, 320);
    doc.text(cLines, 40, billY);
    billY += cLines.length * 11;
  }
  if (sale.customerPhone) {
    doc.text(`Phone: ${sale.customerPhone}`, 40, billY);
    billY += 12;
  }
  if (sale.customerGstin) {
    doc.text(`Customer GSTIN: ${sale.customerGstin}`, 40, billY);
    billY += 12;
  }

  // Items table
  const head =
    sale.supplyType === 'intra'
      ? [['#', 'Product Description', 'HSN', 'Qty', 'Rate', 'Disc', 'Taxable', 'GST%', 'CGST', 'SGST', 'Total']]
      : [['#', 'Product Description', 'HSN', 'Qty', 'Rate', 'Disc', 'Taxable', 'GST%', 'IGST', 'Total']];

  const body = items.map((item, idx) =>
    sale.supplyType === 'intra'
      ? [
          String(idx + 1),
          item.productName,
          item.hsnCode,
          `${item.quantity} ${item.unit}`,
          item.rate.toFixed(2),
          item.discount.toFixed(2),
          item.taxableValue.toFixed(2),
          `${item.gstRate}%`,
          item.cgstAmount.toFixed(2),
          item.sgstAmount.toFixed(2),
          item.lineTotal.toFixed(2),
        ]
      : [
          String(idx + 1),
          item.productName,
          item.hsnCode,
          `${item.quantity} ${item.unit}`,
          item.rate.toFixed(2),
          item.discount.toFixed(2),
          item.taxableValue.toFixed(2),
          `${item.gstRate}%`,
          item.igstAmount.toFixed(2),
          item.lineTotal.toFixed(2),
        ],
  );

  autoTable(doc, {
    startY: billY + 8,
    head,
    body,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 4, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles:
      sale.supplyType === 'intra'
        ? {
            0: { halign: 'center', cellWidth: 22 },
            3: { halign: 'right' },
            4: { halign: 'right' },
            5: { halign: 'right' },
            6: { halign: 'right' },
            7: { halign: 'right' },
            8: { halign: 'right' },
            9: { halign: 'right' },
            10: { halign: 'right', fontStyle: 'bold' },
          }
        : {
            0: { halign: 'center', cellWidth: 22 },
            3: { halign: 'right' },
            4: { halign: 'right' },
            5: { halign: 'right' },
            6: { halign: 'right' },
            7: { halign: 'right' },
            8: { halign: 'right' },
            9: { halign: 'right', fontStyle: 'bold' },
          },
  });

  const afterTableY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? billY + 80;
  let footY = afterTableY + 18;

  // Totals right block
  const summaryRows: Array<[string, string]> = [
    ['Taxable Value', formatINR(sale.taxableValue)],
    ...(sale.supplyType === 'intra'
      ? ([
          ['CGST Total', formatINR(sale.cgstTotal)],
          ['SGST Total', formatINR(sale.sgstTotal)],
        ] as Array<[string, string]>)
      : ([['IGST Total', formatINR(sale.igstTotal)]] as Array<[string, string]>)),
    ['Round Off', sale.roundOff.toFixed(2)],
    ['Grand Total', formatINR(sale.grandTotal)],
    ['Paid Amount', formatINR(sale.paidAmount)],
    ['Balance Due', formatINR(sale.balanceAmount)],
  ];

  // Left: Amount in words & Bank details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Amount in Words:', 40, footY);
  doc.setFont('helvetica', 'normal');
  const wordLines = doc.splitTextToSize(sale.amountInWords, 260);
  doc.text(wordLines, 40, footY + 12);

  let leftY = footY + 16 + wordLines.length * 11;
  if (business.bankName || business.bankAccountNumber || business.bankIfsc) {
    doc.setFont('helvetica', 'bold');
    doc.text('Bank Details:', 40, leftY);
    doc.setFont('helvetica', 'normal');
    leftY += 12;
    if (business.bankName) {
      doc.text(`Bank: ${business.bankName}${business.bankBranch ? ` (${business.bankBranch})` : ''}`, 40, leftY);
      leftY += 11;
    }
    if (business.bankAccountNumber) {
      doc.text(`A/C No: ${business.bankAccountNumber}`, 40, leftY);
      leftY += 11;
    }
    if (business.bankIfsc) {
      doc.text(`IFSC: ${business.bankIfsc}`, 40, leftY);
      leftY += 11;
    }
  }

  let rightY = footY;
  for (const [label, val] of summaryRows) {
    doc.setFont('helvetica', label === 'Grand Total' ? 'bold' : 'normal');
    doc.setFontSize(label === 'Grand Total' ? 10 : 8.5);
    doc.text(label, pageWidth - 180, rightY);
    doc.text(val, pageWidth - 40, rightY, { align: 'right' });
    rightY += label === 'Grand Total' ? 16 : 13;
  }

  const sigY = Math.max(leftY, rightY) + 34;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`For ${business.businessName || 'JP Traders'}`, pageWidth - 40, sigY, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(business.signatureName || 'Authorized Signatory', pageWidth - 40, sigY + 32, { align: 'right' });

  doc.save(`${sale.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}${isDuplicate ? '_DUPLICATE' : ''}.pdf`);
}

export function exportReportPdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  filename: string,
) {
  const doc = new jsPDF({ orientation: headers.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`JP TRADERS — ${title}`, 40, 40);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(subtitle, 40, 56);

  autoTable(doc, {
    startY: 70,
    head: [headers],
    body: rows.map((r) => r.map((c) => String(c))),
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
  });

  doc.save(`${filename}.pdf`);
}

export function exportSheetExcel(
  sheetName: string,
  rows: Array<Record<string, string | number | boolean>>,
  filename: string,
) {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${filename}.xlsx`);
}
