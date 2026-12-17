import Link from "next/link";
import { Badge } from "@/components/ui/badge";

export function ServiceChip({ name, serviceKey }: { name: string; serviceKey: string }) {
  return <Badge variant="secondary" asChild><Link href={`/services/${serviceKey}`}>{name}</Link></Badge>;
}
