import { formatPaymentMethod } from "./receipt";

export type DailyReportSale = {
  receipt_number: string;
  created_at: string | number | Date;
  payment_method: string;
  total: number;
  subtotal: number;
  tax: number;
  discount: number;
  cashier_name?: string | null;
};

export type DailyReportItem = {
  name: string;
  quantity: number;
  total: number;
};

export type DailyReportData = {
  day: Date;
  /** Optional end of the period; when set the report is labelled as a range. */
  end?: Date;
  /** Optional heading, e.g. "SALES REPORT". */
  title?: string;
  shop_name: string;
  shop_phone?: string;
  shop_address?: string;
  footer_note?: string;
  logo_data_url?: string | null;
  currency?: string;
  cashier_label?: string;
  sales: DailyReportSale[];
  items: DailyReportItem[];
};

const fmt = (n: number, c = "Ksh") =>
  `${c} ${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function escapeHtml(s: string) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Print an 80mm thermal-style daily sales summary. */
export function printDailySalesReport(r: DailyReportData) {
  const c = r.currency ?? "Ksh";
  const count = r.sales.length;
  const gross = r.sales.reduce((a, s) => a + Number(s.total), 0);
  const subtotal = r.sales.reduce((a, s) => a + Number(s.subtotal), 0);
  const tax = r.sales.reduce((a, s) => a + Number(s.tax), 0);
  const discount = r.sales.reduce((a, s) => a + Number(s.discount), 0);

  const byMethod = new Map<string, { count: number; total: number }>();
  for (const s of r.sales) {
    const k = s.payment_method || "cash";
    const cur = byMethod.get(k) ?? { count: 0, total: 0 };
    cur.count += 1;
    cur.total += Number(s.total);
    byMethod.set(k, cur);
  }

  const byCashier = new Map<string, { count: number; total: number }>();
  for (const s of r.sales) {
    const k = s.cashier_name || "Unknown";
    const cur = byCashier.get(k) ?? { count: 0, total: 0 };
    cur.count += 1;
    cur.total += Number(s.total);
    byCashier.set(k, cur);
  }

  const methodRows = Array.from(byMethod.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .map(([k, v]) => `<tr><td>${escapeHtml(formatPaymentMethod(k))}</td><td class="r">${v.count}</td><td class="r">${fmt(v.total, c)}</td></tr>`)
    .join("");

  const cashierRows = Array.from(byCashier.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td class="r">${v.count}</td><td class="r">${fmt(v.total, c)}</td></tr>`)
    .join("");

  const itemRows = r.items
    .sort((a, b) => b.total - a.total)
    .map((i) => `<tr><td>${escapeHtml(i.name)}</td><td class="r">${i.quantity}</td><td class="r">${fmt(i.total, c)}</td></tr>`)
    .join("");

  const isRange = !!r.end;
  const stamp = (d: string | number | Date) =>
    isRange
      ? new Date(d).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
      : new Date(d).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  const saleRows = r.sales
    .slice()
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    .map(
      (s) => `<tr>
        <td>${escapeHtml(s.receipt_number)}<div class="u">${stamp(s.created_at)} · ${escapeHtml(formatPaymentMethod(s.payment_method))}${s.cashier_name ? ` · ${escapeHtml(s.cashier_name)}` : ""}</div></td>
        <td class="r">${fmt(s.total, c)}</td>
      </tr>`,
    )
    .join("");

  const fullDate = (d: Date) =>
    d.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const dateTime = (d: Date) =>
    d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const dayLabel = isRange ? `${dateTime(r.day)} — ${dateTime(r.end!)}` : fullDate(r.day);
  const heading = r.title || (isRange ? "SALES REPORT" : "DAILY SALES REPORT");

  const html = `<!doctype html><html><head><meta charset="utf-8"/>
<title>Sales report ${escapeHtml(r.day.toISOString().slice(0, 10))}</title>
<style>
  *{box-sizing:border-box}
  body{font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;color:#111;padding:16px;max-width:360px;margin:0 auto}
  h1{font-size:18px;margin:0 0 2px;text-align:center}
  h2{font-size:12px;margin:10px 0 4px;text-transform:uppercase;letter-spacing:.06em}
  .muted{color:#666;font-size:12px}
  .center{text-align:center}
  .r{text-align:right}
  hr{border:none;border-top:1px dashed #999;margin:10px 0}
  table{width:100%;border-collapse:collapse;font-size:12px}
  td{padding:3px 0;vertical-align:top}
  .tot td{font-weight:700;font-size:14px;padding-top:6px;border-top:1px solid #000}
  .u{color:#888;font-size:10px}
  @media print { @page { margin: 6mm; } body{padding:0} }
</style></head>
<body>
  ${r.logo_data_url ? `<div class="center"><img src="${r.logo_data_url}" alt="logo" style="max-height:70px;max-width:70%;object-fit:contain;margin-bottom:6px"/></div>` : ""}
  <h1>${escapeHtml(r.shop_name)}</h1>
  ${r.shop_phone ? `<div class="center muted">Phone: ${escapeHtml(r.shop_phone)}</div>` : ""}
  ${r.shop_address ? `<div class="center muted">${escapeHtml(r.shop_address)}</div>` : ""}
  <div class="center muted">${escapeHtml(heading)}</div>
  <hr/>
  <div class="muted">${isRange ? "Period" : "Date"}: <b>${escapeHtml(dayLabel)}</b></div>
  ${r.cashier_label ? `<div class="muted">Cashier: ${escapeHtml(r.cashier_label)}</div>` : ""}
  <div class="muted">Printed: ${new Date().toLocaleString()}</div>
  <hr/>
  <table>
    <tr><td>Transactions</td><td class="r">${count}</td></tr>
    <tr><td>Subtotal</td><td class="r">${fmt(subtotal, c)}</td></tr>
    ${tax ? `<tr><td>Tax</td><td class="r">${fmt(tax, c)}</td></tr>` : ""}
    ${discount ? `<tr><td>Discount</td><td class="r">- ${fmt(discount, c)}</td></tr>` : ""}
    <tr class="tot"><td>TOTAL SALES</td><td class="r">${fmt(gross, c)}</td></tr>
  </table>

  <h2>By payment method</h2>
  <table>${methodRows || `<tr><td class="muted">No sales</td></tr>`}</table>

  <h2>By cashier</h2>
  <table>${cashierRows || `<tr><td class="muted">No sales</td></tr>`}</table>

  <h2>Products sold</h2>
  <table>${itemRows || `<tr><td class="muted">No items</td></tr>`}</table>

  <h2>Receipts</h2>
  <table>${saleRows || `<tr><td class="muted">No receipts</td></tr>`}</table>

  <hr/>
  <div class="center muted">${escapeHtml(r.footer_note || "End of daily report")}</div>
  <div class="center muted" style="margin-top:4px">Powered by Stockwise · Swafie Tech</div>
  <script>window.onload=()=>{setTimeout(()=>{window.print();},150);};</script>
</body></html>`;

  const w = window.open("", "_blank", "width=420,height=640");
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
  w.document.open();
  w.document.write(html);
  w.document.close();
}
