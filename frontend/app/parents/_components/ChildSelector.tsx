"use client";

import { usePathname, useRouter } from "next/navigation";
import { useId } from "react";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { pathForChild } from "../_lib/nav";

/** Switches child and stays on the same section. Receives linked children only. */
export function ChildSelector({
  label,
  options,
  selectedId,
}: {
  label: string;
  options: { id: string; name: string }[];
  selectedId: string;
}) {
  const id = useId();
  const router = useRouter();
  const pathname = usePathname();

  return (
    <div className="flex items-center gap-(--space-3)">
      <Label htmlFor={id}>{label}</Label>
      <Select value={selectedId} onValueChange={(childId) => router.push(pathForChild(pathname, childId))}>
        <SelectTrigger id={id} className="min-w-44 bg-card data-[size=default]:h-(--button-height)">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id} className="min-h-(--button-height)">
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
