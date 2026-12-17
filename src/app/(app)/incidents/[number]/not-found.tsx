import Link from "next/link";
import { EmptyState } from "@/components/shared/states";

export default function IncidentNotFound() {
  return (
    <EmptyState title="Page not found">
      <p>There is no such incident or section.</p>
      <Link href="/incidents" className="underline">All incidents</Link>
    </EmptyState>
  );
}
