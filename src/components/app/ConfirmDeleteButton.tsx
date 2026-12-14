import { useState, type ReactNode, type MouseEvent } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ConfirmDeleteButtonProps {
  onConfirm: () => void;
  title?: string;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
  size?: "sm" | "icon";
  iconClassName?: string;
  stopPropagation?: boolean;
}

/**
 * Trash icon button that opens a dialog requiring the user to type
 * DELETE (case-sensitive) before the destructive action fires.
 */
export function ConfirmDeleteButton({
  onConfirm,
  title = "Confirm deletion",
  description,
  disabled,
  className = "h-8 w-8 text-destructive",
  size = "icon",
  iconClassName = "h-4 w-4",
  stopPropagation,
}: ConfirmDeleteButtonProps) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const ok = value === "DELETE";

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size={size}
        className={className}
        disabled={disabled}
        onClick={(e: MouseEvent) => {
          if (stopPropagation) e.stopPropagation();
          setValue("");
          setOpen(true);
        }}
      >
        <Trash2 className={iconClassName} />
      </Button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setValue(""); }}>
        <DialogContent className="max-w-md" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="confirm-delete-input" className="text-xs">
              Type <span className="font-mono font-semibold text-destructive">DELETE</span> to confirm
            </Label>
            <Input
              id="confirm-delete-input"
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="DELETE"
              autoComplete="off"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!ok}
              onClick={() => { setOpen(false); onConfirm(); }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
