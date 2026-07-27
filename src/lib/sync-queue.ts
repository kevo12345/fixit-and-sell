import { supabase } from "@/integrations/supabase/client";
import { getQueue, removeFromQueue, type QueuedSale } from "./offline";

let running = false;

export async function syncQueuedSales(): Promise<{ synced: number; failed: number }> {
  if (running) return { synced: 0, failed: 0 };
  running = true;
  let synced = 0;
  let failed = 0;
  try {
    const queue = await getQueue();
    for (const sale of queue) {
      try {
        const { error } = await supabase.rpc("checkout_sale", {
          _items: sale.items,
          _payment_method: sale.payment_method,
          _customer_name: sale.customer_name,
          _tax: 0,
          _discount: 0,
          _customer_id: sale.customer_id ?? undefined,
        } as never);
        if (error) {
          failed++;
          // Keep in queue for retry — unless it's a permanent product-not-found error.
          if (/product not found|no shop|unauthorized/i.test(error.message)) {
            await removeFromQueue(sale.local_id);
          }
        } else {
          await removeFromQueue(sale.local_id);
          synced++;
        }
      } catch {
        failed++;
      }
    }
  } finally {
    running = false;
  }
  return { synced, failed };
}

export type { QueuedSale };
