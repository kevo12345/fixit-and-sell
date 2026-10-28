import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Printer, Download, UserPlus } from "lucide-react";
import { downloadInvoicePdf, printReceipt, formatPaymentMethod, type ReceiptData } from "@/lib/receipt";

export function ReceiptDialog({
  data,
  open,
  onOpenChange,
  onNextCustomer,
}: {
  data: ReceiptData | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** When provided, shows a "Serve next customer" action that skips printing. */
  onNextCustomer?: () => void;
}) {
  const [printing, setPrinting] = useState(false);
  if (!data) return null;
  const c = data.currency ?? "Ksh";
  const fmt = (n: number) =>
    `${c} ${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md flex-col overflow-hidden p-4 sm:p-6" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Receipt
            {data.status === "queued" && (
              <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-700">
                Queued offline
              </Badge>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="min-h-0 overflow-y-auto rounded-lg border bg-muted/30 p-4 font-mono text-xs">
          <div className="text-center">
            {data.logo_data_url && (
              <img src={data.logo_data_url} alt="logo" className="mx-auto mb-1 max-h-16 object-contain" />
            )}
            <div className="text-sm font-bold">{data.shop_name}</div>
            {data.shop_phone && <div className="text-muted-foreground">Phone: {data.shop_phone}</div>}
            {data.shop_address && <div className="text-muted-foreground">{data.shop_address}</div>}
            <div className="text-muted-foreground">SALES RECEIPT</div>
          </div>
          <div className="my-2 border-t border-dashed" />
          <div>Receipt: <b>{data.receipt_number}</b></div>
          <div>Date: {new Date(data.created_at).toLocaleString()}</div>
          {data.cashier_name && <div>Served By: {data.cashier_name}</div>}
          {data.customer_name && <div>Customer: {data.customer_name}</div>}
          <div>Payment: {formatPaymentMethod(data.payment_method)}</div>
          {data.header_note && (
            <>
              <div className="my-2 border-t border-dashed" />
              <div className="whitespace-pre-wrap text-center">{data.header_note}</div>
            </>
          )}
          <div className="my-2 border-t border-dashed" />
          <div className="space-y-1">
            {data.items.map((i, idx) => (
              <div key={idx} className="flex justify-between gap-2">
                <div className="min-w-0 flex-1">
                   <div className="break-words">{i.name}</div>
                  <div className="text-muted-foreground">
                    {i.quantity} × {fmt(i.unit_price)}
                  </div>
                </div>
                <div className="whitespace-nowrap">{fmt(i.subtotal)}</div>
              </div>
            ))}
          </div>
          <div className="my-2 border-t border-dashed" />
          <div className="flex justify-between"><span>Subtotal</span><span>{fmt(data.subtotal)}</span></div>
          {!!data.tax && data.show_tax !== false && <div className="flex justify-between"><span>Tax</span><span>{fmt(data.tax)}</span></div>}
          {!!data.discount && <div className="flex justify-between"><span>Discount</span><span>- {fmt(data.discount)}</span></div>}
          <div className="mt-1 flex justify-between border-t pt-1 text-sm font-bold">
            <span>TOTAL</span><span>{fmt(data.total)}</span>
          </div>
          {data.amount_paid != null && (
            <div className="flex justify-between"><span>Amount Given</span><span>{fmt(data.amount_paid)}</span></div>
          )}
          {data.change_due != null && (
            <div className="flex justify-between"><span>Balance / Change</span><span>{fmt(data.change_due)}</span></div>
          )}
          {data.credit_balance != null && (
            <div className="flex justify-between font-bold"><span>Total Credit Owed</span><span>{fmt(data.credit_balance)}</span></div>
          )}

          {data.footer_note && (
            <>
              <div className="my-2 border-t border-dashed" />
              <div className="whitespace-pre-wrap text-center text-muted-foreground">{data.footer_note}</div>
            </>
          )}
        </div>

        <DialogFooter className="shrink-0 flex-col gap-2 sm:flex-row sm:gap-2">
          {onNextCustomer && (
            <Button variant="ghost" className="sm:mr-auto" onClick={onNextCustomer}>
              <UserPlus className="mr-2 h-4 w-4" /> Next customer
            </Button>
          )}
          <Button
            variant="outline"
            disabled={printing}
            onClick={() => {
              if (printing) return;
              setPrinting(true);
              printReceipt(data);
              setTimeout(() => setPrinting(false), 2000);
            }}
          >
            <Printer className="mr-2 h-4 w-4" /> {printing ? "Printing..." : "Print"}
          </Button>
          <Button onClick={() => downloadInvoicePdf(data)}>
            <Download className="mr-2 h-4 w-4" /> Download PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
