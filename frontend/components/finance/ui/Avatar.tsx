import { Avatar as Round, AvatarFallback } from "@/components/ui/avatar";
import { initials } from "@/lib/initials";

/** The initials of a name, where a photo would be. */
export const Avatar = ({ name, strong }: { name: string; strong?: boolean }) => (
  <Round aria-hidden size="lg">
    <AvatarFallback className={`font-medium ${strong ? "bg-(--brand-primary) text-(--on-primary)" : "bg-(--active-bg) text-(--active-text)"}`}>{initials(name)}</AvatarFallback>
  </Round>
);
