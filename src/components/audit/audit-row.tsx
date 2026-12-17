"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AuditChange } from "@/server/audit/list";

/** One entry, with its changed fields on demand. Children are the cells before the toggle. */
export function AuditRowView({ label, changes, children }: { label: string; changes: AuditChange[]; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <TableRow>
        {children}
        <TableCell className="text-right">
          {changes.length > 0 && (
            <Button variant="ghost" size="icon-sm" aria-expanded={open} aria-controls={id} aria-label={`Changed fields: ${label}`} onClick={() => setOpen(!open)}>
              <ChevronDown className={open ? "rotate-180" : undefined} />
            </Button>
          )}
        </TableCell>
      </TableRow>
      {open && (
        <TableRow id={id}>
          <TableCell colSpan={4} className="bg-muted/50 whitespace-normal">
            <Table>
              <TableHeader><TableRow><TableHead>Field</TableHead><TableHead>Before</TableHead><TableHead>After</TableHead></TableRow></TableHeader>
              <TableBody>
                {changes.map((c) => (
                  <TableRow key={c.field}>
                    <TableCell>{c.field}</TableCell>
                    <TableCell className="break-words whitespace-normal">{c.before}</TableCell>
                    <TableCell className="break-words whitespace-normal">{c.after}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
