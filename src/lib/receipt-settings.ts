import { supabase } from "@/integrations/supabase/client";

export type ReceiptSettings = {
  shop_phone: string;
  shop_address: string;
  header_note: string;
  footer_note: string;
  show_tax: boolean;
  pending_order_title: string;
  /** Storage path in shop-logos bucket, e.g. "<shop_id>/logo.png" */
  logo_path?: string | null;
  /** Data URL (base64) cached locally so receipts render offline & in print windows */
  logo_data_url?: string | null;
  /** Admin-controlled: enable barcode scanner input on the POS */
  barcode_scan_enabled: boolean;
  /** Allow POS to sell items even when stock is zero */
  allow_sell_at_zero: boolean;
};

export const defaultReceiptSettings: ReceiptSettings = {
  shop_phone: "",
  shop_address: "",
  header_note: "",
  footer_note: "Thank you for your business!",
  show_tax: true,
  pending_order_title: "Pending Order",
  logo_path: null,
  logo_data_url: null,
  barcode_scan_enabled: false,
  allow_sell_at_zero: false,
};

const key = (shopId?: string | null) => `stockwise.receipt.${shopId ?? "default"}`;

export function loadReceiptSettings(shopId?: string | null): ReceiptSettings {
  try {
    const raw = localStorage.getItem(key(shopId));
    if (!raw) return { ...defaultReceiptSettings };
    return { ...defaultReceiptSettings, ...(JSON.parse(raw) as Partial<ReceiptSettings>) };
  } catch {
    return { ...defaultReceiptSettings };
  }
}

export function saveReceiptSettingsLocal(s: ReceiptSettings, shopId?: string | null) {
  try { localStorage.setItem(key(shopId), JSON.stringify(s)); } catch { /* noop */ }
}

async function fetchAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  } catch { return null; }
}

async function resolveLogoDataUrl(logoPath?: string | null): Promise<string | null> {
  if (!logoPath) return null;
  const { data, error } = await supabase.storage
    .from("shop-logos")
    .createSignedUrl(logoPath, 60 * 60);
  if (error || !data?.signedUrl) return null;
  return await fetchAsDataUrl(data.signedUrl);
}

/** Fetch shop settings from backend and refresh the local cache. */
export async function fetchReceiptSettings(shopId: string): Promise<ReceiptSettings> {
  const { data } = await supabase
    .from("shop_settings")
    .select("shop_phone,shop_address,header_note,footer_note,show_tax,pending_order_title,logo_url,extra")
    .eq("shop_id", shopId)
    .maybeSingle();

  const cached = loadReceiptSettings(shopId);
  const extra = (data?.extra ?? {}) as { barcode_scan_enabled?: boolean; allow_sell_at_zero?: boolean };
  const merged: ReceiptSettings = {
    ...defaultReceiptSettings,
    ...cached,
    ...(data
      ? {
          shop_phone: data.shop_phone ?? "",
          shop_address: data.shop_address ?? "",
          header_note: data.header_note ?? "",
          footer_note: data.footer_note ?? defaultReceiptSettings.footer_note,
          show_tax: data.show_tax ?? true,
          pending_order_title: data.pending_order_title ?? defaultReceiptSettings.pending_order_title,
          logo_path: data.logo_url ?? null,
          barcode_scan_enabled: !!extra.barcode_scan_enabled,
          allow_sell_at_zero: !!extra.allow_sell_at_zero,
        }
      : {}),
  };

  // Refresh logo data URL if path changed or missing
  if (merged.logo_path && (!merged.logo_data_url || merged.logo_path !== cached.logo_path)) {
    merged.logo_data_url = await resolveLogoDataUrl(merged.logo_path);
  } else if (!merged.logo_path) {
    merged.logo_data_url = null;
  }

  saveReceiptSettingsLocal(merged, shopId);
  // Also mirror to default key so offline receipts (no shop id in hand) still work
  saveReceiptSettingsLocal(merged);
  return merged;
}

/** Persist settings for a shop and update the local cache. */
export async function saveReceiptSettings(
  shopId: string,
  patch: Partial<ReceiptSettings>,
): Promise<ReceiptSettings> {
  const current = loadReceiptSettings(shopId);
  const next: ReceiptSettings = { ...current, ...patch };

  const { error } = await supabase.from("shop_settings").upsert(
    {
      shop_id: shopId,
      shop_phone: next.shop_phone,
      shop_address: next.shop_address,
      header_note: next.header_note,
      footer_note: next.footer_note,
      show_tax: next.show_tax,
      pending_order_title: next.pending_order_title,
      logo_url: next.logo_path ?? null,
      extra: { barcode_scan_enabled: !!next.barcode_scan_enabled, allow_sell_at_zero: !!next.allow_sell_at_zero },
    },
    { onConflict: "shop_id" },
  );
  if (error) throw error;

  saveReceiptSettingsLocal(next, shopId);
  saveReceiptSettingsLocal(next);
  return next;
}

/** Upload a logo file for the shop, replacing any existing one. */
export async function uploadShopLogo(shopId: string, file: File): Promise<string> {
  const ext = (file.name.split(".").pop() || "png").toLowerCase();
  const path = `${shopId}/logo-${Date.now()}.${ext}`;
  const { error } = await supabase.storage
    .from("shop-logos")
    .upload(path, file, { cacheControl: "3600", upsert: true, contentType: file.type });
  if (error) throw error;
  return path;
}

export async function removeShopLogo(path: string): Promise<void> {
  await supabase.storage.from("shop-logos").remove([path]);
}
