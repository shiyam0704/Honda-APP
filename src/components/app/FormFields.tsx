import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ReactNode } from "react";

const EMPTY_SELECT_SENTINEL = "__select_empty__";

export function FieldRow({ children }: { children: ReactNode }) {
  return <div className="space-y-1.5">{children}</div>;
}

export function TextField({
  label, value, onChange, type = "text", required, ...rest
}: { label: string; value: unknown; onChange: (v: string) => void; type?: string; required?: boolean } & Record<string, unknown>) {
  return (
    <FieldRow>
      <Label>{label}</Label>
      <Input type={type} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} required={required} {...rest} />
    </FieldRow>
  );
}

export function NumberField({
  label, value, onChange, required,
}: { label: string; value: unknown; onChange: (v: number) => void; required?: boolean }) {
  return (
    <FieldRow>
      <Label>{label}</Label>
      <Input type="number" step="0.01" value={value === null || value === undefined ? "" : String(value)} onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))} required={required} />
    </FieldRow>
  );
}

export function TextArea({
  label, value, onChange,
}: { label: string; value: unknown; onChange: (v: string) => void }) {
  return (
    <FieldRow>
      <Label>{label}</Label>
      <Textarea value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
    </FieldRow>
  );
}

export function SelectField({
  label, value, onChange, options, allowEmpty = true, disabled = false,
}: { label: string; value: unknown; onChange: (v: string) => void; options: { value: string; label: string; disabled?: boolean }[]; allowEmpty?: boolean; disabled?: boolean }) {
  const strVal = String(value ?? "");
  const hasEmptyOption = options.some((o) => o.value === "");
  const normalizedVal = strVal === "" ? (allowEmpty || hasEmptyOption ? EMPTY_SELECT_SENTINEL : "") : strVal;

  return (
    <FieldRow>
      <Label>{label}</Label>
      <Select
        value={normalizedVal || undefined}
        disabled={disabled}
        onValueChange={(next) => onChange(next === EMPTY_SELECT_SENTINEL ? "" : next)}
      >
        <SelectTrigger className="h-9 w-full">
          <SelectValue placeholder="—" />
        </SelectTrigger>
        <SelectContent>
          {allowEmpty && !hasEmptyOption && (
            <SelectItem value={EMPTY_SELECT_SENTINEL} className="text-muted-foreground">
              —
            </SelectItem>
          )}
          {options.map((o) => (
            <SelectItem
              key={o.value === "" ? EMPTY_SELECT_SENTINEL : o.value}
              value={o.value === "" ? EMPTY_SELECT_SENTINEL : o.value}
              disabled={o.disabled}
            >
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FieldRow>
  );
}
