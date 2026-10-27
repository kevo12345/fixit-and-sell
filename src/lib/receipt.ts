import jsPDF from "jspdf";

export type ReceiptItem = {
  name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
  unit?: string;
};

export type ReceiptData = {
  receipt_number: string;
  created_at: string | number | Date;
  shop_name: string;
  shop_phone?: string;
  shop_address?: string;
  header_note?: string;
  footer_note?: string;
  show_tax?: boolean;
  cashier_name?: string;
  customer_name?: string | null;
  payment_method: string;
  items: ReceiptItem[];
  subtotal: number;
  tax?: number;
  discount?: number;
  total: number;
  /** Cash/amount handed over by the customer. */
  amount_paid?: number | null;
  /** Change handed back to the customer. */
  change_due?: number | null;
  /** Customer's total outstanding credit after this sale (credit sales). */
  credit_balance?: number | null;
  status?: "synced" | "queued";
  currency?: string;
  /** Optional shop logo as a data URL (base64) so it renders offline & in print windows. */
  logo_data_url?: string | null;
};

const fmt = (n: number, c = "Ksh") =>
  `${c} ${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function formatPaymentMethod(method: string) {
  switch (method.toLowerCase()) {
    case "cash": return "Cash";
    case "card": return "Card";
    case "mpesa": return "M-Pesa";
    case "mobile": return "Mobile";
    case "bank": return "Bank";
    case "credit": return "Credit";
    default: return method.charAt(0).toUpperCase() + method.slice(1).toLowerCase();
  }
}

/** Open a print window with a thermal-style receipt. Works offline. */
export function printReceipt(r: ReceiptData) {
  const c = r.currency ?? "Ksh";
  const rows = r.items
    .map(
      (i) => `
      <tr>
        <td>${escapeHtml(i.name)}${i.unit ? ` <span class="u">/${escapeHtml(i.unit)}</span>` : ""}</td>
        <td class="r">${i.quantity}</td>
        <td class="r">${fmt(i.unit_price, c)}</td>
        <td class="r">${fmt(i.subtotal, c)}</td>
      </tr>`,
    )
    .join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"/>
<title>Receipt ${escapeHtml(r.receipt_number)}</title>
<style>
  *{box-sizing:border-box}
  body{font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;color:#111;padding:3mm;width:80mm;max-width:100%;margin:0 auto}
  h1{font-size:18px;margin:0 0 2px;text-align:center}
  .muted{color:#666;font-size:12px}
  .center{text-align:center}
  .r{text-align:right}
  hr{border:none;border-top:1px dashed #999;margin:10px 0}
  table{width:100%;border-collapse:collapse;font-size:12px}
  td{padding:3px 0;vertical-align:top} td:first-child{overflow-wrap:anywhere} tr{break-inside:avoid} thead{display:table-header-group}
  .tot td{font-weight:700;font-size:14px;padding-top:6px;border-top:1px solid #000}
  .u{color:#888;font-weight:400}
  .badge{display:inline-block;padding:2px 6px;border:1px solid #999;border-radius:4px;font-size:10px;text-transform:uppercase;letter-spacing:.05em}
  @media print { @page { size:80mm auto; margin:3mm; } body{padding:0;width:74mm} .noprint{display:none} }
</style></head>
<body>
   ${r.logo_data_url ? `<div class="center"><img src="${escapeHtml(r.logo_data_url)}" alt="logo" style="max-height:70px;max-width:70%;object-fit:contain;margin-bottom:6px"/></div>` : ""}
  <h1>${escapeHtml(r.shop_name)}</h1>
  ${r.shop_phone ? `<div class="center muted">Phone: ${escapeHtml(r.shop_phone)}</div>` : ""}
  ${r.shop_address ? `<div class="center muted">${escapeHtml(r.shop_address)}</div>` : ""}
  <div class="center muted">SALES RECEIPT</div>
  <hr/>
  <div class="muted">Receipt: <b>${escapeHtml(r.receipt_number)}</b></div>
  <div class="muted">Date: ${new Date(r.created_at).toLocaleString()}</div>
  ${r.cashier_name ? `<div class="muted">Served By: ${escapeHtml(r.cashier_name)}</div>` : ""}
  ${r.customer_name ? `<div class="muted">Customer: ${escapeHtml(r.customer_name)}</div>` : ""}
  <div class="muted">Payment: ${escapeHtml(formatPaymentMethod(r.payment_method))}${r.status === "queued" ? ` &nbsp; <span class="badge">Queued offline</span>` : ""}</div>
  ${r.header_note ? `<hr/><div class="center">${escapeHtml(r.header_note).replace(/\n/g, "<br/>")}</div>` : ""}
  <hr/>
  <table>
    <thead><tr class="muted">
      <td>Item</td><td class="r">Qty</td><td class="r">Price</td><td class="r">Total</td>
    </tr></thead>
    <tbody>${rows}</tbody>
    <tfoot>
      <tr><td colspan="3" class="r muted">Subtotal</td><td class="r">${fmt(r.subtotal, c)}</td></tr>
      ${r.tax && r.show_tax !== false ? `<tr><td colspan="3" class="r muted">Tax</td><td class="r">${fmt(r.tax, c)}</td></tr>` : ""}
      ${r.discount ? `<tr><td colspan="3" class="r muted">Discount</td><td class="r">- ${fmt(r.discount, c)}</td></tr>` : ""}
      <tr class="tot"><td colspan="3" class="r">TOTAL</td><td class="r">${fmt(r.total, c)}</td></tr>
      ${r.amount_paid != null ? `<tr><td colspan="3" class="r muted">Amount Given</td><td class="r">${fmt(r.amount_paid, c)}</td></tr>` : ""}
      ${r.change_due != null ? `<tr><td colspan="3" class="r muted">Balance / Change</td><td class="r">${fmt(r.change_due, c)}</td></tr>` : ""}
      ${r.credit_balance != null ? `<tr><td colspan="3" class="r muted">Total Credit Owed</td><td class="r">${fmt(r.credit_balance, c)}</td></tr>` : ""}
    </tfoot>
  </table>
  <hr/>
  <div class="center muted">${escapeHtml(r.footer_note || "Thank you for your business!").replace(/\n/g, "<br/>")}</div>
  <div class="center muted" style="margin-top:4px">Powered by Stockwise · Swafie Tech</div>
</body></html>`;
  // Unique window name + features so each receipt opens in its own fresh window
  // (reusing "_blank" can stack previous receipts into the same print job).
  const w = window.open("", `receipt_${Date.now()}`, "width=420,height=640");
  if (!w) {
    // Fallback: use hidden iframe
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    const cleanup = () => iframe.remove();
    iframe.onload = () => {
      const frame = iframe.contentWindow;
      if (!frame) { cleanup(); return; }
      frame.addEventListener("afterprint", cleanup, { once: true });
      frame.focus();
      frame.print();
    };
    iframe.srcdoc = html;
    document.body.appendChild(iframe);
    return;
  }
  w.addEventListener("afterprint", () => w.close(), { once: true });
  w.addEventListener("load", () => { w.focus(); w.print(); }, { once: true });
  w.document.open();
  w.document.write(html);
  w.document.close();
}

/** Generate & download an A5 invoice PDF. Works offline (jsPDF is bundled). */
export function downloadInvoicePdf(r: ReceiptData) {
  const c = r.currency ?? "Ksh";
  const doc = new jsPDF({ unit: "pt", format: "a5" });
  const W = doc.internal.pageSize.getWidth();
  let y = 40;

  if (r.logo_data_url) {
    try {
      const fmtGuess = /^data:image\/(png|jpe?g|webp)/i.exec(r.logo_data_url)?.[1]?.toUpperCase() || "PNG";
      const imgFmt = fmtGuess === "JPG" ? "JPEG" : fmtGuess;
      const h = 50;
      const w = 80;
      doc.addImage(r.logo_data_url, imgFmt, (W - w) / 2, y - 10, w, h, undefined, "FAST");
      y += h - 4;
    } catch { /* ignore malformed data url */ }
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(r.shop_name || "Shop", W / 2, y, { align: "center" });
  y += 16;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  if (r.shop_phone) { doc.text(`Phone: ${r.shop_phone}`, W / 2, y, { align: "center" }); y += 11; }
  if (r.shop_address) { doc.text(r.shop_address, W / 2, y, { align: "center" }); y += 11; }
  doc.setFontSize(10);
  doc.text("TAX INVOICE / SALES RECEIPT", W / 2, y, { align: "center" });
  y += 16;

  doc.setDrawColor(180);
  doc.line(30, y, W - 30, y);
  y += 14;

  doc.setFontSize(9);
  doc.text(`Invoice #: ${r.receipt_number}`, 30, y);
  doc.text(new Date(r.created_at).toLocaleString(), W - 30, y, { align: "right" });
  y += 12;
  if (r.cashier_name) {
    doc.text(`Served By: ${r.cashier_name}`, 30, y);
    y += 12;
  }
  doc.text(`Customer: ${r.customer_name || "Walk-in"}`, 30, y);
  doc.text(`Payment: ${formatPaymentMethod(r.payment_method)}`, W - 30, y, { align: "right" });
  y += 8;

  if (r.header_note) {
    y += 8;
    doc.setFont("helvetica", "italic");
    const lines = doc.splitTextToSize(r.header_note, W - 60);
    doc.text(lines, W / 2, y, { align: "center" });
    y += 11 * lines.length;
    doc.setFont("helvetica", "normal");
  }

  // Table header
  y += 10;
  doc.setFillColor(240, 240, 240);
  doc.rect(30, y, W - 60, 18, "F");
  doc.setFont("helvetica", "bold");
  doc.text("Item", 34, y + 12);
  doc.text("Qty", W - 200, y + 12, { align: "right" });
  doc.text("Price", W - 130, y + 12, { align: "right" });
  doc.text("Total", W - 34, y + 12, { align: "right" });
  y += 22;
  doc.setFont("helvetica", "normal");

  for (const it of r.items) {
    if (y > doc.internal.pageSize.getHeight() - 100) {
      doc.addPage();
      y = 40;
    }
    const name = doc.splitTextToSize(it.name + (it.unit ? ` /${it.unit}` : ""), W - 230);
    doc.text(name, 34, y);
    doc.text(String(it.quantity), W - 200, y, { align: "right" });
    doc.text(fmt(it.unit_price, c), W - 130, y, { align: "right" });
    doc.text(fmt(it.subtotal, c), W - 34, y, { align: "right" });
    y += 14 * Math.max(1, name.length);
  }

  y += 6;
  doc.line(W - 200, y, W - 30, y);
  y += 14;
  const totalsRow = (label: string, val: string, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.text(label, W - 130, y, { align: "right" });
    doc.text(val, W - 34, y, { align: "right" });
    y += 14;
  };
  totalsRow("Subtotal", fmt(r.subtotal, c));
  if (r.tax && r.show_tax !== false) totalsRow("Tax", fmt(r.tax, c));
  if (r.discount) totalsRow("Discount", `- ${fmt(r.discount, c)}`);
  doc.setFontSize(11);
  totalsRow("TOTAL", fmt(r.total, c), true);
  doc.setFontSize(9);
  if (r.amount_paid != null) totalsRow("Amount Given", fmt(r.amount_paid, c));
  if (r.change_due != null) totalsRow("Balance / Change", fmt(r.change_due, c));
  if (r.credit_balance != null) totalsRow("Total Credit Owed", fmt(r.credit_balance, c), true);

  y += 16;
  doc.setFont("helvetica", "italic");
  doc.setFontSize(9);
  doc.setTextColor(120);
  if (r.status === "queued") {
    doc.text("This sale was recorded offline and will sync when back online.", W / 2, y, { align: "center" });
    y += 12;
  }
  const footer = r.footer_note || "Thank you for your business!";
  const footerLines = doc.splitTextToSize(footer, W - 60);
  doc.text(footerLines, W / 2, y, { align: "center" });
  y += 11 * footerLines.length;
  doc.text("Powered by Stockwise · Swafie Technologies", W / 2, y, { align: "center" });

  doc.save(`invoice-${r.receipt_number}.pdf`);
}

function escapeHtml(s: string) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}
