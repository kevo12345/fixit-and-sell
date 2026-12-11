import { printReceiptHtml } from "./receipt";

export type StatementLine = { date: string; ref: string; detail: string; credit: number; paid: number; balance: number };
export type StatementData = {
  shopName: string; customerName: string; phone?: string | null; balance: number;
  lines: StatementLine[]; shop_phone?: string; shop_address?: string;
  logo_data_url?: string | null; footer_note?: string;
};
const esc = (s: string) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const money = (n: number) => `Ksh ${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function printCustomerStatement(s: StatementData) {
  const credit = s.lines.reduce((sum, l) => sum + l.credit, 0);
  const paid = s.lines.reduce((sum, l) => sum + l.paid, 0);
  printReceiptHtml(`<!doctype html><html><head><meta charset="utf-8"><title>Statement — ${esc(s.customerName)}</title>
  <style>*{box-sizing:border-box}body{width:80mm;max-width:100%;margin:0 auto;padding:3mm;font-family:Arial,sans-serif;font-size:12px;color:#111}
  h1{font-size:18px;margin:0 0 4px}.center{text-align:center}.muted{font-size:11px;color:#555}hr{border:0;border-top:1px dashed #888;margin:9px 0}
  .entry{break-inside:avoid;padding:7px 0;border-bottom:1px dashed #aaa;overflow-wrap:anywhere}.row{display:flex;justify-content:space-between;gap:6px}.total{font-size:15px;font-weight:bold;margin-top:6px}
  @media print{@page{size:80mm auto;margin:3mm}body{width:74mm;padding:0}}</style></head><body>
  ${s.logo_data_url ? `<div class="center"><img src="${esc(s.logo_data_url)}" style="max-height:60px;max-width:70%" alt="Business logo"></div>` : ""}
  <h1 class="center">${esc(s.shopName)}</h1><div class="center muted">${esc(s.shop_address || "")}</div>
  ${s.shop_phone ? `<div class="center muted">Tel: ${esc(s.shop_phone)}</div>` : ""}
  <hr><div class="center"><b>CUSTOMER CREDIT STATEMENT</b></div><hr>
  <div><b>Customer:</b> ${esc(s.customerName)}</div>${s.phone ? `<div>Phone: ${esc(s.phone)}</div>` : ""}
  <div class="muted">Printed: ${new Date().toLocaleString()}</div>
  ${s.lines.map(l => `<div class="entry"><div><b>${esc(l.ref)}</b> · ${new Date(l.date).toLocaleString()}</div><div>${esc(l.detail)}</div>
  ${l.credit ? `<div class="row"><span>Credit taken</span><b>${money(l.credit)}</b></div>` : ""}
  ${l.paid ? `<div class="row"><span>Payment</span><b>${money(l.paid)}</b></div>` : ""}
  <div class="row muted"><span>Running balance</span><span>${money(l.balance)}</span></div></div>`).join("") || "<p>No credit activity.</p>"}
  <hr><div class="row"><span>Total credit taken</span><span>${money(credit)}</span></div>
  <div class="row"><span>Total paid</span><span>${money(paid)}</span></div>
  <div class="row total"><span>BALANCE OWED</span><span>${money(s.balance)}</span></div><hr>
  <div class="center muted">${esc(s.footer_note || "Thank you for your business!")}</div>
  <div class="center muted">Powered by Stockwise · Swafie Tech</div></body></html>`);
}