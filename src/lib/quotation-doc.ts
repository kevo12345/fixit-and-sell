import jsPDF from "jspdf";

export type QuotationItemDoc = {
  name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
};

export type QuotationDoc = {
  quote_number: string;
  created_at: string | number | Date;
  valid_until?: string | null;
  shop_name: string;
  shop_phone?: string;
  shop_address?: string;
  header_note?: string;
  footer_note?: string;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_email?: string | null;
  items: QuotationItemDoc[];
  subtotal: number;
  tax?: number;
  discount?: number;
  total: number;
  notes?: string | null;
  currency?: string;
  logo_data_url?: string | null;
};

const fmt = (n: number, c = "Ksh") =>
  `${c} ${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function escapeHtml(s: string) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Thermal (80mm) printable quotation — for receipt/thermal printers. */
export function printQuotationThermal(q: QuotationDoc) {
  const c = q.currency ?? "Ksh";
  const rows = q.items
    .map(
      (i) => `
      <tr>
        <td colspan="4">${escapeHtml(i.name)}</td>
      </tr>
      <tr>
        <td class="muted">${i.quantity} × ${fmt(i.unit_price, c)}</td>
        <td colspan="3" class="r">${fmt(i.subtotal, c)}</td>
      </tr>`,
    )
    .join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"/>
<title>Quotation ${escapeHtml(q.quote_number)}</title>
<style>
  *{box-sizing:border-box}
  body{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#111;padding:10px;max-width:320px;margin:0 auto;font-size:12px}
  h1{font-size:15px;margin:0 0 2px;text-align:center}
  .muted{color:#666;font-size:11px}
  .center{text-align:center}
  .r{text-align:right}
  hr{border:none;border-top:1px dashed #999;margin:8px 0}
  table{width:100%;border-collapse:collapse}
  td{padding:2px 0;vertical-align:top}
  .tot td{font-weight:700;font-size:13px;padding-top:6px;border-top:1px solid #000}
  .badge{display:inline-block;padding:2px 6px;border:1px solid #999;border-radius:4px;font-size:10px;text-transform:uppercase;letter-spacing:.05em}
  @media print { @page { margin: 4mm; } body{padding:0} }
</style></head>
<body>
  ${q.logo_data_url ? `<div class="center"><img src="${q.logo_data_url}" alt="logo" style="max-height:60px;max-width:70%;object-fit:contain;margin-bottom:4px"/></div>` : ""}
  <h1>${escapeHtml(q.shop_name)}</h1>
  ${q.shop_phone ? `<div class="center muted">Phone: ${escapeHtml(q.shop_phone)}</div>` : ""}
  ${q.shop_address ? `<div class="center muted">${escapeHtml(q.shop_address)}</div>` : ""}
  <div class="center" style="margin-top:4px"><span class="badge">Quotation</span></div>
  <hr/>
  <div class="muted">Quote: <b>${escapeHtml(q.quote_number)}</b></div>
  <div class="muted">Date: ${new Date(q.created_at).toLocaleString()}</div>
  ${q.valid_until ? `<div class="muted">Valid until: ${new Date(q.valid_until).toLocaleDateString()}</div>` : ""}
  <div class="muted">Customer: ${escapeHtml(q.customer_name || "Walk-in")}</div>
  ${q.customer_phone ? `<div class="muted">Phone: ${escapeHtml(q.customer_phone)}</div>` : ""}
  ${q.customer_email ? `<div class="muted">Email: ${escapeHtml(q.customer_email)}</div>` : ""}
  ${q.header_note ? `<hr/><div class="center">${escapeHtml(q.header_note).replace(/\n/g, "<br/>")}</div>` : ""}
  <hr/>
  <table>
    <tbody>${rows}</tbody>
    <tfoot>
      <tr><td colspan="3" class="r muted">Subtotal</td><td class="r">${fmt(q.subtotal, c)}</td></tr>
      ${q.tax ? `<tr><td colspan="3" class="r muted">Tax</td><td class="r">${fmt(q.tax, c)}</td></tr>` : ""}
      ${q.discount ? `<tr><td colspan="3" class="r muted">Discount</td><td class="r">- ${fmt(q.discount, c)}</td></tr>` : ""}
      <tr class="tot"><td colspan="3" class="r">TOTAL</td><td class="r">${fmt(q.total, c)}</td></tr>
    </tfoot>
  </table>
  ${q.notes ? `<hr/><div class="muted"><b>Notes</b><br/>${escapeHtml(q.notes).replace(/\n/g, "<br/>")}</div>` : ""}
  <hr/>
  <div class="center muted">${escapeHtml(q.footer_note || "This quotation is valid until the date above.")}</div>
  <div class="center muted" style="margin-top:4px">Powered by Stockwise · Swafie Tech</div>
  <script>window.onload=()=>{setTimeout(()=>{window.print();},150);};</script>
</body></html>`;
  const w = window.open("", "_blank", "width=380,height=640");
  if (!w) {
    const iframe = document.createElement("iframe");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    document.body.appendChild(iframe);
    iframe.srcdoc = html;
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => document.body.removeChild(iframe), 1000);
    }, 300);
    return;
  }
  w.document.open(); w.document.write(html); w.document.close();
}

export function printQuotation(q: QuotationDoc) {
  const c = q.currency ?? "Ksh";
  const rows = q.items.map((i) => `
    <tr>
      <td>${escapeHtml(i.name)}</td>
      <td class="r">${i.quantity}</td>
      <td class="r">${fmt(i.unit_price, c)}</td>
      <td class="r">${fmt(i.subtotal, c)}</td>
    </tr>`).join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"/>
<title>Quotation ${escapeHtml(q.quote_number)}</title>
<style>
  *{box-sizing:border-box}
  body{font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;color:#111;padding:24px;max-width:780px;margin:0 auto}
  h1{font-size:22px;margin:0}
  .muted{color:#666;font-size:12px}
  .center{text-align:center}
  .r{text-align:right}
  .row{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;margin-bottom:12px}
  hr{border:none;border-top:1px solid #ddd;margin:14px 0}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th,td{padding:6px 8px;text-align:left}
  thead th{background:#f2f2f2;border-bottom:1px solid #ccc}
  tbody tr{border-bottom:1px solid #eee}
  .tot td{font-weight:700;font-size:15px;padding-top:8px;border-top:2px solid #000}
  .badge{display:inline-block;padding:3px 8px;background:#111;color:#fff;border-radius:4px;font-size:11px;letter-spacing:.06em}
  @media print { @page { margin: 12mm; } body{padding:0} .noprint{display:none} }
</style></head>
<body>
  <div class="row">
    <div>
      ${q.logo_data_url ? `<img src="${q.logo_data_url}" alt="logo" style="max-height:60px;max-width:180px;object-fit:contain;margin-bottom:6px"/><br/>` : ""}
      <h1>${escapeHtml(q.shop_name)}</h1>
      ${q.shop_phone ? `<div class="muted">${escapeHtml(q.shop_phone)}</div>` : ""}
      ${q.shop_address ? `<div class="muted">${escapeHtml(q.shop_address)}</div>` : ""}
    </div>
    <div style="text-align:right">
      <span class="badge">QUOTATION</span>
      <div style="margin-top:6px"><b>${escapeHtml(q.quote_number)}</b></div>
      <div class="muted">Date: ${new Date(q.created_at).toLocaleDateString()}</div>
      ${q.valid_until ? `<div class="muted">Valid until: ${new Date(q.valid_until).toLocaleDateString()}</div>` : ""}
    </div>
  </div>
  <hr/>
  <div class="row">
    <div>
      <div class="muted">Quotation for</div>
      <div><b>${escapeHtml(q.customer_name || "Walk-in Customer")}</b></div>
      ${q.customer_phone ? `<div class="muted">${escapeHtml(q.customer_phone)}</div>` : ""}
      ${q.customer_email ? `<div class="muted">${escapeHtml(q.customer_email)}</div>` : ""}
    </div>
  </div>
  ${q.header_note ? `<div class="muted" style="margin-bottom:8px">${escapeHtml(q.header_note).replace(/\n/g,"<br/>")}</div>` : ""}
  <table>
    <thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Total</th></tr></thead>
    <tbody>${rows}</tbody>
    <tfoot>
      <tr><td colspan="3" class="r muted">Subtotal</td><td class="r">${fmt(q.subtotal, c)}</td></tr>
      ${q.tax ? `<tr><td colspan="3" class="r muted">Tax</td><td class="r">${fmt(q.tax, c)}</td></tr>` : ""}
      ${q.discount ? `<tr><td colspan="3" class="r muted">Discount</td><td class="r">- ${fmt(q.discount, c)}</td></tr>` : ""}
      <tr class="tot"><td colspan="3" class="r">TOTAL</td><td class="r">${fmt(q.total, c)}</td></tr>
    </tfoot>
  </table>
  ${q.notes ? `<hr/><div><b>Notes</b><div class="muted" style="white-space:pre-wrap">${escapeHtml(q.notes)}</div></div>` : ""}
  <hr/>
  <div class="center muted">${escapeHtml(q.footer_note || "This quotation is valid until the date shown above. Prices may change thereafter.")}</div>
  <div class="center muted" style="margin-top:4px">Powered by Stockwise · Swafie Tech</div>
  <script>window.onload=()=>{setTimeout(()=>{window.print();},150);};</script>
</body></html>`;
  const w = window.open("", "_blank", "width=820,height=900");
  if (!w) return;
  w.document.open(); w.document.write(html); w.document.close();
}

export function downloadQuotationPdf(q: QuotationDoc) {
  const c = q.currency ?? "Ksh";
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  let y = 44;

  if (q.logo_data_url) {
    try {
      const fmtGuess = /^data:image\/(png|jpe?g|webp)/i.exec(q.logo_data_url)?.[1]?.toUpperCase() || "PNG";
      const imgFmt = fmtGuess === "JPG" ? "JPEG" : fmtGuess;
      doc.addImage(q.logo_data_url, imgFmt, 40, y - 8, 70, 44, undefined, "FAST");
    } catch { /* ignore */ }
  }

  doc.setFont("helvetica", "bold"); doc.setFontSize(18);
  doc.text(q.shop_name || "Shop", 120, y);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  if (q.shop_phone) { doc.text(q.shop_phone, 120, y + 14); }
  if (q.shop_address) { doc.text(q.shop_address, 120, y + 26); }

  doc.setFont("helvetica", "bold"); doc.setFontSize(14);
  doc.text("QUOTATION", W - 40, y, { align: "right" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(10);
  doc.text(q.quote_number, W - 40, y + 16, { align: "right" });
  doc.setFontSize(9);
  doc.text(`Date: ${new Date(q.created_at).toLocaleDateString()}`, W - 40, y + 30, { align: "right" });
  if (q.valid_until) doc.text(`Valid until: ${new Date(q.valid_until).toLocaleDateString()}`, W - 40, y + 42, { align: "right" });

  y += 70;
  doc.setDrawColor(200); doc.line(40, y, W - 40, y); y += 16;

  doc.setFontSize(9); doc.setTextColor(120);
  doc.text("Quotation for", 40, y); doc.setTextColor(0);
  doc.setFont("helvetica", "bold"); doc.text(q.customer_name || "Walk-in Customer", 40, y + 13);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  let cy = y + 26;
  if (q.customer_phone) { doc.text(q.customer_phone, 40, cy); cy += 11; }
  if (q.customer_email) { doc.text(q.customer_email, 40, cy); cy += 11; }
  y = Math.max(cy, y + 40);

  // Table header
  doc.setFillColor(240, 240, 240); doc.rect(40, y, W - 80, 20, "F");
  doc.setFont("helvetica", "bold");
  doc.text("Item", 46, y + 13);
  doc.text("Qty", W - 250, y + 13, { align: "right" });
  doc.text("Price", W - 160, y + 13, { align: "right" });
  doc.text("Total", W - 46, y + 13, { align: "right" });
  y += 26;
  doc.setFont("helvetica", "normal");

  for (const it of q.items) {
    if (y > doc.internal.pageSize.getHeight() - 120) { doc.addPage(); y = 44; }
    const name = doc.splitTextToSize(it.name, W - 300);
    doc.text(name, 46, y);
    doc.text(String(it.quantity), W - 250, y, { align: "right" });
    doc.text(fmt(it.unit_price, c), W - 160, y, { align: "right" });
    doc.text(fmt(it.subtotal, c), W - 46, y, { align: "right" });
    y += 14 * Math.max(1, name.length);
  }

  y += 6; doc.line(W - 250, y, W - 40, y); y += 14;
  const row = (l: string, v: string, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.text(l, W - 160, y, { align: "right" });
    doc.text(v, W - 46, y, { align: "right" });
    y += 14;
  };
  row("Subtotal", fmt(q.subtotal, c));
  if (q.tax) row("Tax", fmt(q.tax, c));
  if (q.discount) row("Discount", `- ${fmt(q.discount, c)}`);
  doc.setFontSize(12); row("TOTAL", fmt(q.total, c), true); doc.setFontSize(10);

  if (q.notes) {
    y += 16; doc.setFont("helvetica", "bold"); doc.text("Notes", 40, y); y += 12;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9);
    const lines = doc.splitTextToSize(q.notes, W - 80);
    doc.text(lines, 40, y); y += 11 * lines.length;
  }

  y += 20; doc.setFont("helvetica", "italic"); doc.setTextColor(120); doc.setFontSize(9);
  doc.text(q.footer_note || "This quotation is valid until the date shown above.", W / 2, y, { align: "center" });
  doc.text("Powered by Stockwise · Swafie Technologies", W / 2, y + 12, { align: "center" });

  doc.save(`quotation-${q.quote_number}.pdf`);
}
