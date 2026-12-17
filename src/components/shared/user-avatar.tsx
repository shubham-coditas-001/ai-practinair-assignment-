import { Avatar, AvatarFallback } from "@/components/ui/avatar";

export function UserAvatar({ name, className }: { name: string; className?: string }) {
  const initials = name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return <Avatar className={className ?? "size-7"}><AvatarFallback className="text-xs">{initials}</AvatarFallback></Avatar>;
}
