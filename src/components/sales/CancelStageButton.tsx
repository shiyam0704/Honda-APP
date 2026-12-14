import { useState } from "react";
import { XCircle } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cancelStageRecord, canCancelRow, invoiceCascadeCounts, type CancelStage, type CancellableRow } from "@/lib/stage-cancel";
import { PIPELINE_QUERY_KEYS } from "@/lib/stage-rollback";

const LABELS: Record<CancelStage, string> = {
  booking: "booking",
  allocation: "allocation",
  invoice: "invoice",
  insurance: "insurance policy",
  registration: "registration",
};

/**
 * Row-level Cancel action shared by every sales stage. The record is not
 * deleted — it is marked Cancelled and the stage rolls back.
 */
export function CancelStageButton({
  stage,
  row,
  disabled,
  onDone,
}: {
  stage: CancelStage;
  row: CancellableRow;
  disabled?: boolean;
  onDone?: () => void;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [cascade, setCascade] = useState<{ insurance: number; registration: number } | null>(null);

  const run = useMutation({
    mutationFn: () => cancelStageRecord(stage, row),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sales_invoices"] });
      qc.invalidateQueries({ queryKey: ["sales_insurances"] });
      qc.invalidateQueries({ queryKey: ["sales_registrations"] });
      qc.invalidateQueries({ queryKey: ["sales_bookings"] });
      qc.invalidateQueries({ queryKey: ["sales_allocations"] });
      qc.invalidateQueries({ queryKey: ["dashboard-counts"] });
      for (const key of PIPELINE_QUERY_KEYS) qc.invalidateQueries({ queryKey: key });
      toast.success(`The ${LABELS[stage]} has been cancelled`);
      setOpen(false);
      onDone?.();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!canCancelRow(row)) {
    return <span className="text-xs uppercase text-muted-foreground">Cancelled</span>;
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="text-destructive"
        disabled={disabled}
        onClick={async (e) => {
          e.stopPropagation();
          setCascade(null);
          setOpen(true);
          if (stage === "invoice") {
            try {
              setCascade(await invoiceCascadeCounts(row.id));
            } catch {
              /* the dialog still works without the preview */
            }
          }
        }}
      >
        <XCircle className="h-4 w-4" /> Cancel
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>Cancel this {LABELS[stage]}?</DialogTitle>
            <DialogDescription>
              The record is kept for history and marked Cancelled, and the deal falls back to the previous stage.
              {stage === "invoice" && (
                <>
                  {" "}
                  {cascade && (cascade.insurance || cascade.registration)
                    ? `The linked ${[
                        cascade.insurance ? "insurance policy" : null,
                        cascade.registration ? "registration" : null,
                      ]
                        .filter(Boolean)
                        .join(" and ")} will be cancelled as well, and the vehicle returns to stock.`
                    : "The vehicle returns to stock."}
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Keep it
            </Button>
            <Button type="button" variant="destructive" disabled={run.isPending} onClick={() => run.mutate()}>
              {run.isPending ? "Cancelling…" : "Cancel it"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
