/** The ZeeQwat owl from the theme chooser, drawn in the current text colour with accent-coloured eyes. */
export function Owl({ size = 26 }: { size?: number }) {
  return (
    <svg width={size * 1.58} height={size} viewBox="182 68 304 194" fill="none" stroke="currentColor" strokeWidth="10" strokeLinejoin="round" aria-hidden className="shrink-0">
      <path d="M190 78L334 126 478 78 432 200 334 254 238 200z" />
      <path strokeWidth="7" d="M190 78L280 180 334 222 388 180 478 78M280 180L334 126 388 180" />
      <path stroke="none" fill="currentColor" d="M318 174h32l-16 21z" />
      <path stroke="none" fill="var(--accent)" d="M257 134q32-2 36 20-28 8-36-20zM411 134q-32-2-36 20 28 8 36-20z" />
    </svg>
  );
}
