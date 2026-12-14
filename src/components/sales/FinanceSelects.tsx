import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { selectMany, unwrap } from "@/services/database";
import { SelectField, TextField } from "@/components/app/FormFields";

const OTHER = "__other__";

type MasterTable = "financiers" | "hypothecations";

function useFinanceMaster(table: MasterTable, workspaceId?: string | null) {
  return useQuery({
    enabled: !!workspaceId,
    queryKey: [table, workspaceId],
    queryFn: async () =>
      unwrap(
        await selectMany<{ id: string; name: string; active: boolean }>({
          table,
          columns: "id, name, active",
          filters: [{ op: "eq", column: "workspace_id", value: workspaceId }],
          orderBy: { column: "name", ascending: true },
        }),
      ),
  });
}

/**
 * Dropdown backed by a settings master list (financiers / hypothecations) with an
 * "Others" entry that reveals a free-text box. The saved value stays a plain name.
 */
export function FinanceNameField({
  label,
  table,
  workspaceId,
  value,
  onChange,
}: {
  label: string;
  table: MasterTable;
  workspaceId?: string | null;
  value: string;
  onChange: (v: string) => void;
}) {
  const master = useFinanceMaster(table, workspaceId);
  const names = (master.data ?? []).filter((r) => r.active).map((r) => r.name);
  const known = value ? names.includes(value) : false;
  const [others, setOthers] = useState(false);
  const isOther = others || (!!value && !known);

  const options = [
    ...names.map((n) => ({ value: n, label: n })),
    // Keep a legacy/free-text value selectable even when it is not in the list.
    ...(value && !known && !others ? [{ value, label: `${value} (not in list)` }] : []),
    { value: OTHER, label: "Others" },
  ];

  return (
    <>
      <SelectField
        label={label}
        value={isOther && (others || !value) ? OTHER : value}
        options={options}
        onChange={(v) => {
          if (v === OTHER) {
            setOthers(true);
            onChange("");
          } else {
            setOthers(false);
            onChange(v);
          }
        }}
      />
      {isOther && (
        <TextField
          label={`${label} name`}
          value={value}
          onChange={(v) => { setOthers(true); onChange(v); }}
          placeholder={`Type the ${label.toLowerCase()} name`}
        />
      )}
    </>
  );
}
