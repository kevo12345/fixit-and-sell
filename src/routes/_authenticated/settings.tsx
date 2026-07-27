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
import { loadReceiptSettings, saveReceiptSettings, type ReceiptSettings } from "@/lib/receipt-settings";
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
      <div className="mx-auto max-w-4xl space-y-6 p-6 md:p-8">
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
