/** A round badge with the first letter of a name, where a photo would be. */
export const Avatar = ({ name, strong }: { name: string; strong?: boolean }) => (
  <span aria-hidden className={`grid size-11 shrink-0 place-items-center rounded-full text-lg font-bold ${strong ? "bg-brand text-on-brand" : "bg-soft text-brand"}`}>{[...name.replace(/^((Daw|U|Ma|Ko|Mg)\s+|ဒေါ်|ဦး)/, "")][0] ?? "?"}</span>
);
