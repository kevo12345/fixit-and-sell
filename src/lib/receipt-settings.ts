export type ReceiptSettings = {
  shop_phone: string;
  shop_address: string;
  header_note: string;
  footer_note: string;
  show_tax: boolean;
  pending_order_title: string;
};

export const defaultReceiptSettings: ReceiptSettings = {
  shop_phone: "",
  shop_address: "",
  header_note: "",
  footer_note: "Thank you for your business!",
  show_tax: true,
  pending_order_title: "Pending Order",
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

export function saveReceiptSettings(s: ReceiptSettings, shopId?: string | null) {
  try { localStorage.setItem(key(shopId), JSON.stringify(s)); } catch { /* noop */ }
}
