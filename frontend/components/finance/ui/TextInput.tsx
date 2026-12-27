import { cn } from "cn";
import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";

/** The shared input at the height of the buttons beside it. */
export const TextInput = ({ className, ...props }: ComponentProps<typeof Input>) => (
  <Input className={cn("h-(--button-height) rounded-(--button-radius) bg-(--surface) px-(--space-3) text-(length:--font-size-body) md:text-(length:--font-size-body)", className)} {...props} />
);
