import { useMemo } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLocations, locationLabel, shortLocationLabel } from "@/components/app/DealerBranchFields";

/** Dealer & branch options plus the id→location map used for display. */
export function useLeadLocations(wsId: string | undefined, dealerId: string | undefined) {
  const { byId, dealers: scopedDealers, branchesByDealer } = useLocations(wsId);
  const dealers = useMemo(
    () => scopedDealers.map((l) => ({ id: l.id, name: locationLabel(l) })),
    [scopedDealers],
  );
  const branches = useMemo(() => {
    const list = dealerId
      ? branchesByDealer.get(dealerId) ?? []
      : [...branchesByDealer.values()].flat();
    return list.map((l) => ({ id: l.id, name: shortLocationLabel(l.id, byId, l.name) }));
  }, [branchesByDealer, dealerId]);
  return { byId, dealers, branches };
}


/** Compact all/one selector used by the leads filter bars. */
export function LeadFilterSelect({
  placeholder,
  value,
  options,
  onChange,
}: {
  placeholder: string;
  value: string | undefined;
  options: { value: string; label: string }[];
  onChange: (v: string | undefined) => void;
}) {
  return (
    <Select value={value ?? "__all__"} onValueChange={(v) => onChange(v === "__all__" ? undefined : v)}>
      <SelectTrigger className="h-9 w-full min-w-0">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all__">{placeholder}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
