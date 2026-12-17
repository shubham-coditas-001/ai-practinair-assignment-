import { Label } from "@/components/ui/label";

/** A label, its control and an inline error. Give the control aria-describedby={`${id}-error`}. */
export function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && <p id={`${id}-error`} role="alert" className="text-destructive text-sm">{error}</p>}
    </div>
  );
}
