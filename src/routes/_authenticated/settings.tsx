import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { clearQueue, getQueue } from "@/lib/offline";
import { syncQueuedSales } from "@/lib/sync-queue";
import { useOnline } from "@/hooks/use-online";
import { CloudUpload, Trash2, Printer, Receipt as ReceiptIcon } from "lucide-react";
import {
  defaultReceiptSettings,
  fetchReceiptSettings,
  loadReceiptSettings,
  removeShopLogo,
  saveReceiptSettings,
  uploadShopLogo,
  type ReceiptSettings,
} from "@/lib/receipt-settings";
import { printReceipt } from "@/lib/receipt";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Stockwise POS" },
      { name: "description", content: "Manage your shop, profile and offline sync." },
    ],
  }),
  component: Settings,
});

function Settings() {
  const online = useOnline();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [shopId, setShopId] = useState<string | null>(null);
  const [shopName, setShopName] = useState("");
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(0);
  const [receiptCfg, setReceiptCfg] = useState<ReceiptSettings>(loadReceiptSettings());
  const [logoBusy, setLogoBusy] = useState(false);
  const [savingReceipt, setSavingReceipt] = useState(false);
  const setCfg = (patch: Partial<ReceiptSettings>) => setReceiptCfg((c) => ({ ...c, ...patch }));

  const load = async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    setEmail(u.user.email ?? "");
    const { data: p } = await supabase
      .from("profiles")
      .select("full_name, shop_id, shops:shop_id(id, name, owner_id)")
      .eq("id", u.user.id)
      .maybeSingle();
    setFullName(p?.full_name ?? "");
    const shop = (p as { shops?: { id: string; name: string; owner_id: string } | null } | null)?.shops;
    setShopId(shop?.id ?? null);
    setShopName(shop?.name ?? "");
    setIsOwner(shop?.owner_id === u.user.id);
    setPending((await getQueue()).length);
    if (shop?.id) {
      try {
        const cfg = await fetchReceiptSettings(shop.id);
        setReceiptCfg(cfg);
      } catch { /* keep local cache */ }
    }
  };
  useEffect(() => { void load(); }, []);

  const saveProfile = async () => {
    setLoading(true);
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const { error } = await supabase.from("profiles").upsert({ id: u.user.id, full_name: fullName });
    setLoading(false);
    if (error) toast.error(error.message);
    else toast.success("Profile saved");
  };

  const saveShop = async () => {
    if (!shopId) return;
    setLoading(true);
    const { error } = await supabase.from("shops").update({ name: shopName }).eq("id", shopId);
    setLoading(false);
    if (error) toast.error(error.message);
    else toast.success("Shop updated");
  };

  const syncNow = async () => {
    if (!online) return toast.error("You're offline");
    const { synced, failed } = await syncQueuedSales();
    if (synced) toast.success(`Synced ${synced} sale${synced === 1 ? "" : "s"}`);
    if (failed) toast.warning(`${failed} still pending`);
    if (!synced && !failed) toast("Queue is empty");
    setPending((await getQueue()).length);
  };

  const discardQueue = async () => {
    if (!confirm("Discard all queued offline sales? This cannot be undone.")) return;
    await clearQueue();
    setPending(0);
    toast.success("Offline queue cleared");
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6 md:p-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
          <p className="mt-1 text-muted-foreground">Manage your shop, profile, receipt template and offline sync.</p>
        </div>

        <div className="rounded-xl border bg-card p-6 space-y-4" style={{ boxShadow: "var(--shadow-card)" }}>
          <h2 className="font-semibold">Shop</h2>
          <div className="space-y-1.5">
            <Label>Shop name</Label>
            <Input value={shopName} onChange={(e) => setShopName(e.target.value)} disabled={!isOwner} />
            {!isOwner && <p className="text-xs text-muted-foreground">Only the shop owner can rename the shop.</p>}
          </div>
          <Button onClick={saveShop} disabled={loading || !isOwner || !shopName}>Save shop</Button>
        </div>

        <div className="rounded-xl border bg-card p-6 space-y-4" style={{ boxShadow: "var(--shadow-card)" }}>
          <h2 className="font-semibold">Your profile</h2>
          <div className="space-y-1.5">
            <Label>Full name</Label>
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Email</Label>
            <Input value={email} disabled />
          </div>
          <Button onClick={saveProfile} disabled={loading}>{loading ? "Saving…" : "Save profile"}</Button>
        </div>

        <div className="rounded-xl border bg-card p-6 space-y-5" style={{ boxShadow: "var(--shadow-card)" }}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ReceiptIcon className="h-5 w-5 text-primary" />
              <h2 className="font-semibold">Receipt settings</h2>
            </div>
            <Button variant="outline" size="sm" onClick={() => {
              printReceipt({
                receipt_number: "PREVIEW-001",
                created_at: new Date(),
                shop_name: shopName || "Your Shop",
                cashier_name: fullName || "Cashier",
                customer_name: "Sample Customer",
                payment_method: "cash",
                items: [
                  { name: "Red Nike Laser", quantity: 3, unit_price: 50, subtotal: 150 },
                  { name: "iPhone 14", quantity: 2, unit_price: 50, subtotal: 100 },
                  { name: "Apple Series 8", quantity: 3, unit_price: 50, subtotal: 150 },
                ],
                subtotal: 400, tax: 50, discount: 50, total: 400, status: "synced",
                ...receiptCfg,
              });
            }}>
              <Printer className="mr-1.5 h-4 w-4" /> Preview print
            </Button>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <Label className="text-sm">Show tax on receipt</Label>
                  <p className="text-xs text-muted-foreground">Hide the tax line for tax-inclusive pricing.</p>
                </div>
                <Switch checked={receiptCfg.show_tax} onCheckedChange={(v) => setCfg({ show_tax: v })} />
              </div>

              {isOwner && (
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <Label className="text-sm">Enable barcode scanner on POS</Label>
                    <p className="text-xs text-muted-foreground">
                      Admins only. When on, scanning a product barcode (or SKU) auto-adds it to the cart.
                    </p>
                  </div>
                  <Switch
                    checked={!!receiptCfg.barcode_scan_enabled}
                    onCheckedChange={(v) => setCfg({ barcode_scan_enabled: v })}
                  />
                </div>
              )}

              {isOwner && (
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <Label className="text-sm">Allow selling at zero stock</Label>
                    <p className="text-xs text-muted-foreground">
                      When on, the POS lets cashiers sell items even if stock shows 0.
                    </p>
                  </div>
                  <Switch
                    checked={!!receiptCfg.allow_sell_at_zero}
                    onCheckedChange={(v) => setCfg({ allow_sell_at_zero: v })}
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label>Shop phone</Label>
                <Input value={receiptCfg.shop_phone} onChange={(e) => setCfg({ shop_phone: e.target.value })} placeholder="e.g. 0114605572" />
              </div>
              <div className="space-y-1.5">
                <Label>Shop address</Label>
                <Input value={receiptCfg.shop_address} onChange={(e) => setCfg({ shop_address: e.target.value })} placeholder="e.g. Kirwara" />
              </div>
              <div className="space-y-1.5">
                <Label>Pending order title</Label>
                <Input value={receiptCfg.pending_order_title} onChange={(e) => setCfg({ pending_order_title: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Header content</Label>
                <Textarea rows={3} value={receiptCfg.header_note} onChange={(e) => setCfg({ header_note: e.target.value })} placeholder="Shown under shop details" />
              </div>
              <div className="space-y-1.5">
                <Label>Footer content</Label>
                <Textarea rows={3} value={receiptCfg.footer_note} onChange={(e) => setCfg({ footer_note: e.target.value })} placeholder="e.g. Thank you — Welcome again" />
              </div>

              <div className="space-y-1.5">
                <Label>Shop logo</Label>
                <div className="flex items-center gap-3">
                  {receiptCfg.logo_data_url ? (
                    <img src={receiptCfg.logo_data_url} alt="Shop logo" className="h-16 w-16 rounded border object-contain bg-white p-1" />
                  ) : (
                    <div className="flex h-16 w-16 items-center justify-center rounded border bg-muted text-xs text-muted-foreground">No logo</div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <input
                      id="shop-logo-input"
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file || !shopId) return;
                        if (file.size > 2 * 1024 * 1024) { toast.error("Logo must be ≤ 2MB"); return; }
                        setLogoBusy(true);
                        try {
                          const path = await uploadShopLogo(shopId, file);
                          const dataUrl = await new Promise<string>((res, rej) => {
                            const r = new FileReader();
                            r.onload = () => res(String(r.result));
                            r.onerror = rej;
                            r.readAsDataURL(file);
                          });
                          const next = await saveReceiptSettings(shopId, { logo_path: path, logo_data_url: dataUrl });
                          setReceiptCfg(next);
                          toast.success("Logo uploaded");
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : "Upload failed");
                        } finally { setLogoBusy(false); }
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!shopId || logoBusy}
                      onClick={() => document.getElementById("shop-logo-input")?.click()}
                    >
                      {logoBusy ? "Uploading…" : receiptCfg.logo_path ? "Replace logo" : "Upload logo"}
                    </Button>
                    {receiptCfg.logo_path && (
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={!shopId || logoBusy}
                        onClick={async () => {
                          if (!shopId) return;
                          setLogoBusy(true);
                          try {
                            if (receiptCfg.logo_path) await removeShopLogo(receiptCfg.logo_path);
                            const next = await saveReceiptSettings(shopId, { logo_path: null, logo_data_url: null });
                            setReceiptCfg(next);
                            toast.success("Logo removed");
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Failed to remove logo");
                          } finally { setLogoBusy(false); }
                        }}
                      >Remove</Button>
                    )}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">PNG/JPG/WebP, max 2MB. Shown at the top of every receipt & PDF invoice.</p>
              </div>

              <Button
                disabled={!shopId || savingReceipt}
                onClick={async () => {
                  if (!shopId) { toast.error("No shop"); return; }
                  setSavingReceipt(true);
                  try {
                    const next = await saveReceiptSettings(shopId, receiptCfg);
                    setReceiptCfg(next);
                    toast.success("Receipt settings saved & synced");
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Failed to save");
                  } finally { setSavingReceipt(false); }
                }}
              >
                {savingReceipt ? "Saving…" : "Save receipt settings"}
              </Button>
            </div>

            <div className="rounded-lg border bg-muted/30 p-4 font-mono text-xs">
              <div className="text-center">
                {receiptCfg.logo_data_url && (
                  <img src={receiptCfg.logo_data_url} alt="logo" className="mx-auto mb-1 max-h-14 object-contain" />
                )}
                <div className="text-sm font-bold">{shopName || "Your Shop"}</div>
                {receiptCfg.shop_phone && <div className="text-muted-foreground">Phone: {receiptCfg.shop_phone}</div>}
                {receiptCfg.shop_address && <div className="text-muted-foreground">Address: {receiptCfg.shop_address}</div>}
              </div>
              <div className="my-2 border-t border-dashed" />
              <div>Served By: {fullName || "cashier@gmail.com"}</div>
              <div>Date: {new Date().toLocaleDateString()}</div>
              <div>Receipt No: ORD1014</div>
              {receiptCfg.header_note && (
                <>
                  <div className="my-2 border-t border-dashed" />
                  <div className="whitespace-pre-wrap text-center">{receiptCfg.header_note}</div>
                </>
              )}
              <div className="my-2 border-t border-dashed" />
              <div className="flex justify-between font-semibold"><span># Item</span><span>Total</span></div>
              <div className="flex justify-between"><span>1. Red Nike Laser</span><span>Ksh 150</span></div>
              <div className="flex justify-between"><span>2. iPhone 14</span><span>Ksh 100</span></div>
              <div className="flex justify-between"><span>3. Apple Series 8</span><span>Ksh 150</span></div>
              <div className="my-2 border-t border-dashed" />
              <div className="flex justify-between"><span>Sub Total</span><span>Ksh 400.00</span></div>
              {receiptCfg.show_tax && <div className="flex justify-between"><span>Tax</span><span>Ksh 50.00</span></div>}
              <div className="flex justify-between"><span>Discount</span><span>Ksh 50.00</span></div>
              <div className="mt-1 flex justify-between border-t pt-1 text-sm font-bold">
                <span>Total Payable</span><span>Ksh 400.00</span>
              </div>
              {receiptCfg.footer_note && (
                <>
                  <div className="my-2 border-t border-dashed" />
                  <div className="whitespace-pre-wrap text-center text-muted-foreground">{receiptCfg.footer_note}</div>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-xl border bg-card p-6 space-y-4" style={{ boxShadow: "var(--shadow-card)" }}>
          <h2 className="font-semibold">Offline sync</h2>
          <p className="text-sm text-muted-foreground">
            {pending === 0
              ? "No sales are waiting to sync."
              : `${pending} offline sale${pending === 1 ? "" : "s"} waiting to sync.`}
          </p>
          <div className="flex gap-2">
            <Button onClick={syncNow} disabled={!online || pending === 0}>
              <CloudUpload className="mr-1.5 h-4 w-4" /> Sync now
            </Button>
            <Button variant="outline" onClick={discardQueue} disabled={pending === 0}>
              <Trash2 className="mr-1.5 h-4 w-4" /> Discard queue
            </Button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
