import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Printer, Download } from "lucide-react";
import { downloadInvoicePdf, printReceipt, type ReceiptData } from "@/lib/receipt";

export function ReceiptDialog({
  data,
  open,
  onOpenChange,
}: {
  data: ReceiptData | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  if (!data) return null;
  const c = data.currency ?? "Ksh";
  const fmt = (n: number) =>
    `${c} ${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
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

        <div className="rounded-lg border bg-muted/30 p-4 font-mono text-xs">
          <div className="text-center">
            <div className="text-sm font-bold">{data.shop_name}</div>
            <div className="text-muted-foreground">SALES RECEIPT</div>
          </div>
          <div className="my-2 border-t border-dashed" />
          <div>Receipt: <b>{data.receipt_number}</b></div>
          <div>Date: {new Date(data.created_at).toLocaleString()}</div>
          {data.customer_name && <div>Customer: {data.customer_name}</div>}
          <div>Payment: {data.payment_method.toUpperCase()}</div>
          <div className="my-2 border-t border-dashed" />
          <div className="space-y-1">
            {data.items.map((i, idx) => (
              <div key={idx} className="flex justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate">{i.name}</div>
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
          {!!data.tax && <div className="flex justify-between"><span>Tax</span><span>{fmt(data.tax)}</span></div>}
          {!!data.discount && <div className="flex justify-between"><span>Discount</span><span>- {fmt(data.discount)}</span></div>}
          <div className="mt-1 flex justify-between border-t pt-1 text-sm font-bold">
            <span>TOTAL</span><span>{fmt(data.total)}</span>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => printReceipt(data)}>
            <Printer className="mr-2 h-4 w-4" /> Print
          </Button>
          <Button onClick={() => downloadInvoicePdf(data)}>
            <Download className="mr-2 h-4 w-4" /> Download PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
