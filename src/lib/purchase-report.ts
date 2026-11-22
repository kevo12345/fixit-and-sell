export type PurchaseReportOrder = {
  id: string; po_number: string; status: string; order_date: string; total: number;
  supplier_id: string | null; supplier?: { name: string } | null;
  items: { product_name: string; quantity: number; received_qty: number; unit_cost: number; subtotal: number }[];
};

export function filterPurchases(orders: PurchaseReportOrder[], from: string, to: string, status: string) {
  if (from && to && from > to) return [];
  return orders.filter((p) => {
    const day = p.order_date.slice(0, 10);
    return (!from || day >= from) && (!to || day <= to) && (status === "all" || p.status === status);
  });
}

export function purchaseReportRows(orders: PurchaseReportOrder[]) {
  return orders.flatMap((p) => (p.items.length ? p.items : [null]).map((item) => ({
    "Purchase number": p.po_number, "Order date": p.order_date.slice(0, 10),
    Supplier: p.supplier?.name ?? "—", Status: p.status,
    Product: item?.product_name ?? "—", Quantity: item ? Number(item.quantity) : "",
    "Received quantity": item ? Number(item.received_qty) : "",
    "Unit cost (KSh)": item ? Number(item.unit_cost) : "",
    "Line total (KSh)": item ? Number(item.subtotal) : "",
    "Order total (KSh)": Number(p.total),
  })));
}

export function downloadPurchaseReport(orders: PurchaseReportOrder[], filename: string) {
  const rows = purchaseReportRows(orders);
  const first = rows[0];
  if (!first) return;
  const headers = Object.keys(first) as (keyof typeof first)[];
  const escape = (value: unknown) => {
    let text = String(value ?? "");
    if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const csv = [headers.map(escape).join(","), ...rows.map((r) => headers.map((h) => escape(r[h])).join(","))].join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = filename;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function printPurchaseReport(orders: PurchaseReportOrder[], period: string, shopName: string) {
  const escape = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
  const money = (n: number) => `KSh ${Number(n).toLocaleString("en-KE", { minimumFractionDigits: 2 })}`;
  document.getElementById("purchase-report-print-frame")?.remove();
  const frame = document.createElement("iframe");
  frame.id = "purchase-report-print-frame";
  frame.title = "Purchases report";
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;bottom:0;right:0";
  let printed = false;
  frame.onload = () => {
    if (printed || !frame.contentWindow) return;
    printed = true;
    frame.contentWindow.addEventListener("afterprint", () => frame.remove(), { once: true });
    frame.contentWindow.focus(); frame.contentWindow.print();
  };
  frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><title>Purchases report</title><style>
    @page{size:A4 landscape;margin:12mm}body{font:12px Arial,sans-serif}h1{font-size:22px}table{width:100%;border-collapse:collapse;margin-bottom:18px}th,td{text-align:left;padding:6px;border-bottom:1px solid currentColor}tr{break-inside:avoid}thead{display:table-header-group}.number{text-align:right}
    </style></head><body><h1>${escape(shopName)} — Purchases report</h1><p>${escape(period)}</p>
    <p>${orders.length} purchases · Total: <strong>${money(orders.reduce((sum, p) => sum + Number(p.total), 0))}</strong></p>
    ${orders.map((p) => `<h2>${escape(p.po_number)}</h2><p>${escape(p.order_date.slice(0, 10))} · ${escape(p.supplier?.name ?? "No supplier")} · ${escape(p.status)} · Total: ${money(p.total)}</p><table><thead><tr><th>Product</th><th>Quantity</th><th>Received</th><th>Unit cost</th><th>Amount</th></tr></thead><tbody>${p.items.map((i) => `<tr><td>${escape(i.product_name)}</td><td>${Number(i.quantity)}</td><td>${Number(i.received_qty)}</td><td>${money(i.unit_cost)}</td><td>${money(i.subtotal)}</td></tr>`).join("")}</tbody></table>`).join("")}
    </body></html>`;
  document.body.appendChild(frame);
}