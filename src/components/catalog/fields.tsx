"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type Option = { id: string; name: string; hint?: string };

/** Label, control, help and error. Give the control id and aria-describedby={`${id}-note`}. */
export function Field({ id, label, help, error, children }: { id: string; label: string; help?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {(error || help) && <p id={`${id}-note`} role={error ? "alert" : undefined} className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}>{error ?? help}</p>}
    </div>
  );
}

export function SelectField({ id, label, value, onChange, options, error, help, placeholder = "Choose" }: {
  id: string; label: string; value: string; onChange: (v: string) => void; options: Option[]; error?: string; help?: string; placeholder?: string;
}) {
  return (
    <Field id={id} label={label} error={error} help={help}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full" aria-invalid={!!error} aria-describedby={error || help ? `${id}-note` : undefined}><SelectValue placeholder={placeholder} /></SelectTrigger>
        <SelectContent>{options.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent>
      </Select>
    </Field>
  );
}

/** Searchable list where several options can be chosen. */
export function PickMany({ id, label, value, onChange, options, error, help, empty }: {
  id: string; label: string; value: string[]; onChange: (v: string[]) => void; options: Option[]; error?: string; help?: string; empty: string;
}) {
  const [open, setOpen] = useState(false);
  const names = options.filter((o) => value.includes(o.id)).map((o) => o.name);
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <Field id={id} label={label} error={error} help={help}>
      <Popover open={open} onOpenChange={setOpen} modal>
        <PopoverTrigger asChild>
          <Button id={id} type="button" variant="outline" role="combobox" aria-expanded={open} className="h-auto min-h-9 w-full justify-between whitespace-normal text-left font-normal">
            <span className={names.length ? "" : "text-muted-foreground"}>{names.join(", ") || empty}</span>
            <ChevronsUpDown className="opacity-50" aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
          <Command>
            <CommandInput placeholder="Search" aria-label={`Search ${label.toLowerCase()}`} />
            <CommandList>
              <CommandEmpty>No match.</CommandEmpty>
              <CommandGroup>
                {options.map((o) => (
                  <CommandItem key={o.id} value={`${o.name} ${o.hint ?? ""}`} onSelect={() => toggle(o.id)}>
                    <Check className={value.includes(o.id) ? "" : "opacity-0"} aria-hidden />
                    {o.name}
                    {o.hint && <span className="text-muted-foreground text-xs">{o.hint}</span>}
                    {value.includes(o.id) && <span className="sr-only">(selected)</span>}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </Field>
  );
}
