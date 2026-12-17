"use client";

import { useMemo } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function TimezoneSelect({ id, value, onChange, invalid }: { id: string; value: string; onChange: (tz: string) => void; invalid?: boolean }) {
  const zones = useMemo(() => [...new Set(["UTC", value, ...Intl.supportedValuesOf("timeZone")])], [value]);
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full" aria-invalid={invalid}><SelectValue /></SelectTrigger>
      <SelectContent position="popper" className="max-h-72">
        {zones.map((z) => <SelectItem key={z} value={z}>{z.replaceAll("_", " ")}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
