import { useState } from "react";
import { locationLabel } from "@/components/app/DealerBranchFields";
import { CalendarIcon, ChevronDown } from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { PRESET_LABELS, type RangePreset } from "@/lib/dashboard";

export interface RangeValue {
  preset: RangePreset;
  from?: string;
  to?: string;
}

export const DEFAULT_PRESETS: RangePreset[] = [
  "today",
  "yesterday",
  "this_week",
  "last_week",
  "this_month",
  "last_month",
];

export interface DealerOption {
  id: string;
  name: string;
}

export function DateRangeToolbar({
  value,
  onChange,
  dealers,
  dealerId,
  onDealerChange,
  branches,
  branchId,
  onBranchChange,
  presets = DEFAULT_PRESETS,
}: {
  value: RangeValue;
  onChange: (v: RangeValue) => void;
  dealers?: DealerOption[];
  dealerId?: string;
  onDealerChange?: (id: string | undefined) => void;
  branches?: DealerOption[];
  branchId?: string;
  onBranchChange?: (id: string | undefined) => void;
  presets?: RangePreset[];
}) {
  const [open, setOpen] = useState(false);
  const [mobileCalOpen, setMobileCalOpen] = useState(false);
  const isMobile = useIsMobile();
  const isRange = value.preset === "range";
  const label =
    isRange && value.from && value.to
      ? `${format(new Date(value.from), "d MMM")} – ${format(new Date(value.to), "d MMM")}`
      : PRESET_LABELS[value.preset];
  const mobileRangeOptionLabel = isRange && value.from && value.to ? label : "Custom Date Range";

  const handleMobilePresetChange = (next: string) => {
    if (next === "range") {
      setMobileCalOpen(true);
      return;
    }
    setMobileCalOpen(false);
    onChange({ preset: next as RangePreset });
  };

  return (
    <div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-1.5">
      {dealers && onDealerChange && (
        <Select
          value={dealerId ?? "__all__"}
          onValueChange={(v) => onDealerChange(v === "__all__" ? undefined : v)}
        >
          <SelectTrigger className="h-10 w-full sm:h-8 sm:w-[160px]">
            <SelectValue placeholder="All dealers" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All dealers</SelectItem>
            {dealers.map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {locationLabel(d)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {branches && onBranchChange && (
        <Select
          value={branchId ?? "__all__"}
          onValueChange={(v) => onBranchChange(v === "__all__" ? undefined : v)}
        >
          <SelectTrigger className="h-10 w-full sm:h-8 sm:w-[160px]">
            <SelectValue placeholder="All branches" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All branches</SelectItem>
            {branches.map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {locationLabel(b)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {/* Mobile: compact dropdown matching Dealer & Branch filters with inline calendar icon */}
      <div className="flex w-full min-w-0 flex-col gap-2 sm:hidden">
        <Select value={value.preset} onValueChange={handleMobilePresetChange}>
          <SelectTrigger className="h-10 w-full gap-2" aria-label="Date range">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <CalendarIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 truncate whitespace-nowrap text-left">
                <SelectValue placeholder="Select date range">{label}</SelectValue>
              </span>
            </div>
          </SelectTrigger>
          <SelectContent>
            {presets.map((p) => (
              <SelectItem key={p} value={p}>
                {PRESET_LABELS[p]}
              </SelectItem>
            ))}
            <SelectItem value="range">{mobileRangeOptionLabel}</SelectItem>
          </SelectContent>
        </Select>

        {(isRange || mobileCalOpen) && (
          <Popover open={mobileCalOpen} onOpenChange={setMobileCalOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-10 w-full justify-between gap-2 rounded-md px-3 text-sm font-normal"
              >
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <CalendarIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 truncate whitespace-nowrap text-left">
                    {isRange && value.from && value.to ? label : "Pick start & end date"}
                  </span>
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="center"
              collisionPadding={12}
              className="w-auto max-w-[calc(100vw-24px)] p-0 pointer-events-auto"
            >
              <Calendar
                mode="range"
                selected={{
                  from: value.from ? new Date(value.from) : undefined,
                  to: value.to ? new Date(value.to) : undefined,
                }}
                onSelect={(r) => {
                  if (r?.from && r?.to) {
                    onChange({
                      preset: "range",
                      from: format(r.from, "yyyy-MM-dd"),
                      to: format(r.to, "yyyy-MM-dd"),
                    });
                    setMobileCalOpen(false);
                  }
                }}
                numberOfMonths={1}
                className="p-3 pointer-events-auto"
              />
            </PopoverContent>
          </Popover>
        )}
      </div>

      {/* Desktop: preserve existing button bar & Custom Range popover */}
      <div className="hidden min-w-0 items-center gap-1.5 sm:flex sm:flex-wrap">
        {presets.map((p) => (
          <Button
            key={p}
            size="sm"
            variant={value.preset === p ? "default" : "outline"}
            onClick={() => onChange({ preset: p })}
            className="h-8 shrink-0"
          >
            {PRESET_LABELS[p]}
          </Button>
        ))}
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              size="sm"
              variant={isRange ? "default" : "outline"}
              className={cn("h-8 shrink-0 gap-1.5", isRange && "shadow-glow")}
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              {isRange ? label : "Custom Range"}
              <ChevronDown className="h-3.5 w-3.5 opacity-60" />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align={isMobile ? "center" : "end"}
            collisionPadding={12}
            className="w-auto max-w-[calc(100vw-24px)] p-0 pointer-events-auto"
          >
            <Calendar
              mode="range"
              selected={{
                from: value.from ? new Date(value.from) : undefined,
                to: value.to ? new Date(value.to) : undefined,
              }}
              onSelect={(r) => {
                if (r?.from && r?.to) {
                  onChange({
                    preset: "range",
                    from: format(r.from, "yyyy-MM-dd"),
                    to: format(r.to, "yyyy-MM-dd"),
                  });
                  setOpen(false);
                }
              }}
              numberOfMonths={isMobile ? 1 : 2}
              className="p-3 pointer-events-auto"
            />
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
