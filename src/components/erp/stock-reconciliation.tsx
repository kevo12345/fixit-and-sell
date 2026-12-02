import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { kenyaInstant, reconcileStock, physicalVariance, precise, type ReconciliationProduct, type ReconciliationMovement } from "@/lib/stock-reconciliation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ClipboardCheck, Download, FileText, Loader2 } from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

type Report = { name: string; start: string; end: string; generated: string; rows: ReturnType<typeof reconcileStock> };
const localTime = () => new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 16);
const note = "Opening and historical closing stock are reconstructed from current stock and recorded movements, not verified stock-takes. Unlogged imports or changes cannot be detected. Purchases = received stock, not unreceived orders. Variance = physical count at period end minus expected closing. Blank counts = not counted. Restock uses closing system stock and configured reorder levels. Counts entered here do not change inventory and are not saved.";
const headers = ["Category", "Product", "SKU", "Unit", "Start stock (estimate)", "Purchases received", "Sold", "Other movements", "Expected closing", "System closing (estimate)", "Live stock at generation", "Physical at period end", "Variance", "Suggested restock", "Opening basis"];

export function StockReconciliation() {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [excel, setExcel] = useState<Blob | null>(null);
  const [preparing, setPreparing] = useState(false);
  const rows = useMemo(() => (report?.rows ?? []).filter(r => (category === "all" || (r.category?.name ?? "Uncategorized") === category) && `${r.name} ${r.sku ?? ""}`.toLowerCase().includes(search.toLowerCase())), [report, category, search]);
  const categories = Array.from(new Set((report?.rows ?? []).map(r => r.category?.name ?? "Uncategorized")));
  const maxPage = Math.max(1, Math.ceil(rows.length / 50)), shownPage = Math.min(page, maxPage);
  const changed = () => { setExcel(null); setError(""); };
  const generate = async () => {
    setBusy(true); setError(""); setReport(null); setExcel(null); setCounts({}); setPage(1);
    try {
      const from = kenyaInstant(start), through = kenyaInstant(end) + 59999;
      if (from > through) throw new Error("Start must be before end.");
      if (through > Date.now() + 59999) throw new Error("End time cannot be in the future.");
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw new Error("Please sign in again.");
      const { data: profile, error: profileError } = await supabase.from("profiles").select("shop_id").eq("id", auth.user.id).single();
      if (profileError || !profile.shop_id) throw new Error("No business is assigned to your account.");
      const shop = profile.shop_id;
      const readProducts = () => fetchAllRows<ReconciliationProduct>((a,b) => supabase.from("products").select("id,name,sku,unit,stock,min_stock,reorder_qty,created_at,updated_at,category:categories(name)").eq("shop_id", shop).order("id").range(a,b));
      const products = await readProducts();
      const [movements, shopResult] = await Promise.all([
        fetchAllRows<ReconciliationMovement>((a,b) => supabase.from("stock_movements").select("id,product_id,qty_delta,reference_type,created_at").eq("shop_id", shop).gte("created_at", new Date(from).toISOString()).order("created_at").order("id").range(a,b)),
        supabase.from("shops").select("name").eq("id", shop).single(),
      ]);
      if (shopResult.error) throw new Error(shopResult.error.message);
      const check = await readProducts();
      if (check.length !== products.length || check.some((p,i) => p.id !== products[i]?.id || p.updated_at !== products[i]?.updated_at || Number(p.stock) !== Number(products[i]?.stock))) throw new Error("Stock changed while preparing the report. Please generate it again.");
      setReport({ name: shopResult.data.name, start, end, generated: new Date().toISOString(), rows: reconcileStock(products, movements, from, through) });
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load reconciliation."); }
    finally { setBusy(false); }
  };
  const exportRows = () => rows.map(r => {
    const physical = counts[r.id] ?? "", variance = physicalVariance(physical, r.expected);
    return [r.category?.name ?? "Uncategorized", r.name, r.sku ?? "", r.unit, r.opening, r.purchases, r.sold, r.adjustments, r.expected, r.closing, Number(r.stock), physical.trim() === "" ? "Not counted" : Number(physical), variance ?? "Not counted", r.restock, r.basis];
  });
  const filename = (extension: string) => `stock-reconciliation-${report?.start.slice(0,10)}-to-${report?.end.slice(0,10)}.${extension}`;
  const prepareExcel = async () => {
    if (!report) return;
    setPreparing(true); setError("");
    try {
      const { default: ExcelJS } = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Reconciliation");
      sheet.addRow([report.name]); sheet.addRow([`Period: ${report.start.replace("T", " ")} to ${report.end.replace("T", " ")} EAT (UTC+3), inclusive minutes`]);
      sheet.addRow([`Generated: ${new Date(report.generated).toLocaleString("en-GB", { timeZone: "Africa/Nairobi" })} EAT`]);
      sheet.addRow([`Category: ${category}; Search: ${search || "All products"}`]); sheet.addRow([note]); sheet.addRow([]); sheet.addRow(headers);
      exportRows().forEach(r => sheet.addRow(r));
      sheet.views = [{ state: "frozen", ySplit: 7 }]; sheet.autoFilter = { from: "A7", to: "O7" };
      sheet.columns.forEach((c,i) => { c.width = i === 1 ? 42 : i === 14 ? 46 : 22; });
      sheet.getRow(7).font = { bold: true }; sheet.getRow(1).font = { bold: true, size: 16 };
      for (let i=8; i <= sheet.rowCount; i++) for (let c=5;c<=14;c++) sheet.getRow(i).getCell(c).numFmt = "0.######";
      const buffer = await workbook.xlsx.writeBuffer();
      setExcel(new Blob([new Uint8Array(buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    } catch (e) { setError(e instanceof Error ? e.message : "Could not prepare Excel."); }
    finally { setPreparing(false); }
  };
  const downloadExcel = () => {
    if (!excel) return;
    const url = URL.createObjectURL(excel), a = document.createElement("a");
    a.href = url; a.download = filename("xlsx"); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  const downloadPdf = () => {
    if (!report) return;
    try {
      const data = exportRows();
      const pdf = new jsPDF({ orientation: "landscape", format: "a3" });
      pdf.setFontSize(16); pdf.text(`${report.name} - Stock reconciliation`, 12, 15);
      pdf.setFontSize(9); pdf.text(`${report.start.replace("T", " ")} to ${report.end.replace("T", " ")} EAT (UTC+3), inclusive minutes`, 12, 23);
      pdf.text(`Generated: ${new Date(report.generated).toLocaleString("en-GB", { timeZone: "Africa/Nairobi" })} EAT | Category: ${category} | Search: ${search || "All"}`, 12, 29);
      pdf.text(pdf.splitTextToSize(note, 395), 12, 36);
      autoTable(pdf, { startY: 56, head: [headers], body: data, styles: { fontSize: 7 }, margin: { left: 12, right: 12 }, didDrawPage: () => { pdf.text(`Page ${pdf.getNumberOfPages()}`, 12, 288); } });
      pdf.save(filename("pdf"));
    } catch (e) { setError(e instanceof Error ? e.message : "Could not prepare PDF."); }
  };
  const validCounts = rows.every(r => { try { physicalVariance(counts[r.id] ?? "", r.expected); return true; } catch { return false; } });
  const counted = rows.filter(r => (counts[r.id] ?? "").trim() !== "");
  const varianceTotal = validCounts ? precise(counted.reduce((sum,r) => sum + (physicalVariance(counts[r.id] ?? "", r.expected) ?? 0), 0)) : null;
  return <Dialog onOpenChange={open => { if (open && !end) { const now = localTime(); setEnd(now); setStart(`${now.slice(0,7)}-01T00:00`); } }}>
    <DialogTrigger asChild><Button variant="outline"><ClipboardCheck className="mr-2 h-4 w-4" />Reconciliation</Button></DialogTrigger>
    <DialogContent className="flex max-h-[90vh] w-[calc(100%-2rem)] max-w-7xl flex-col overflow-hidden">
      <DialogHeader><DialogTitle>Stock Reconciliation</DialogTitle><DialogDescription>Business stock audit · Kenya time (UTC+3)</DialogDescription></DialogHeader>
      <div className="min-h-0 space-y-4 overflow-auto">
        <div className="flex flex-wrap items-end gap-3">
          <div><Label htmlFor="recon-from">Start date & time (EAT)</Label><Input id="recon-from" type="datetime-local" value={start} onChange={e => {setStart(e.target.value); setReport(null); changed();}} /></div>
          <div><Label htmlFor="recon-to">End date & time (EAT)</Label><Input id="recon-to" type="datetime-local" value={end} onChange={e => {setEnd(e.target.value); setReport(null); changed();}} /></div>
          <Button onClick={generate} disabled={busy || !start || !end}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Generate report</Button>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {report && <>
          <h3 className="font-semibold">{report.name} · {report.start.replace("T", " ")} — {report.end.replace("T", " ")} EAT</h3>
          <p className="border-l-2 border-border pl-3 text-sm text-muted-foreground">{note}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Input aria-label="Reconciliation product search" placeholder="Search product or SKU" className="max-w-xs" value={search} onChange={e => {setSearch(e.target.value); setPage(1); changed();}} />
            <Select value={category} onValueChange={v => {setCategory(v); setPage(1); changed();}}><SelectTrigger className="w-48" aria-label="Reconciliation category"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All categories</SelectItem>{categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select>
            <Button variant="outline" onClick={excel ? downloadExcel : prepareExcel} disabled={preparing || !validCounts || !rows.length}>{preparing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}{excel ? "Download Excel" : "Prepare Excel"}</Button>
            <Button variant="outline" onClick={downloadPdf} disabled={!validCounts || !rows.length}><FileText className="mr-2 h-4 w-4" />Download PDF</Button>
          </div>
          <div className="text-sm text-muted-foreground">{rows.length} products · {counted.length} counted · Net variance (counted only): {varianceTotal ?? "Invalid count"}</div>
          <div className="max-h-[45vh] overflow-auto border border-border">
            <table className="w-full min-w-[1500px] text-sm">
              <thead className="sticky top-0 bg-background"><tr>{headers.slice(0,14).map(h => <th key={h} className="border-b border-border p-2 text-left">{h}</th>)}</tr></thead>
              <tbody>{rows.slice((shownPage-1)*50, shownPage*50).map(r => {
                const count = counts[r.id] ?? "";
                let variance: number | null = null, invalid = false;
                try { variance = physicalVariance(count, r.expected); } catch { invalid = true; }
                return <tr key={r.id} className="border-b border-border"><td className="p-2">{r.category?.name ?? "Uncategorized"}</td><td className="p-2 font-medium">{r.name}</td><td className="p-2">{r.sku}</td><td className="p-2">{r.unit}</td>{[r.opening,r.purchases,r.sold,r.adjustments,r.expected,r.closing,Number(r.stock)].map((v,i) => <td key={i} className="p-2 text-right tabular-nums">{v}</td>)}<td className="p-2"><Input aria-label={`Physical count for ${r.name}`} aria-invalid={invalid} type="number" min="0" step="any" placeholder="Not counted" className="w-32" value={count} onChange={e => {setCounts(prev => ({...prev,[r.id]:e.target.value})); changed();}} /></td><td className={`p-2 text-right ${invalid || (variance !== null && variance < 0) ? "text-destructive" : "text-foreground"}`}>{invalid ? "Invalid count" : variance ?? "Not counted"}</td><td className="p-2 text-right">{r.restock}</td></tr>;
              })}</tbody>
            </table>
            {!rows.length && <p className="p-6 text-center text-muted-foreground">No products in this period or filter.</p>}
          </div>
          <div className="flex items-center justify-end gap-3"><Button variant="outline" size="sm" disabled={shownPage===1} onClick={() => setPage(shownPage-1)}>Previous</Button><span className="text-sm">Page {shownPage} of {maxPage}</span><Button variant="outline" size="sm" disabled={shownPage===maxPage} onClick={() => setPage(shownPage+1)}>Next</Button></div>
        </>}
      </div>
    </DialogContent>
  </Dialog>;
}