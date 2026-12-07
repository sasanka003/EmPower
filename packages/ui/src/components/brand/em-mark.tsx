import { cn } from "../../lib/utils";

/**
 * The "EM" of the wordmark (same E and M glyphs as the logo), used where the
 * full logo doesn't fit, like the collapsed sidebar. Light-coloured by default,
 * so place it on a dark surface; pass `ink="#1f242b"` for a light one.
 */
export function EmMark({ className, ink = "#e7eaf1" }: { className?: string; ink?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 99.736 56.165"
      role="img"
      aria-label="EM"
      fill={ink}
      fillRule="evenodd"
      className={cn("h-auto w-7", className)}
    >
      <path d="M0.000 56.165 L36.363 56.165 L36.363 45.651 L0.000 45.651 L0.000 56.165 Z M0.000 33.555 L36.363 33.555 L36.363 22.826 L0.000 22.826 L0.000 33.555 Z M0.000 0.000 L0.000 10.729 L36.363 10.729 L36.363 0.000 L0.000 0.000 Z" />
      <path d="M88.430 23.805 L75.628 45.868 L68.470 45.868 L55.740 23.928 L55.740 56.165 L44.363 56.165 L44.363 0.000 L54.688 0.000 L72.086 30.603 L89.482 0.000 L99.736 0.000 L99.736 56.165 L88.430 56.165 L88.430 23.805 Z" />
    </svg>
  );
}
