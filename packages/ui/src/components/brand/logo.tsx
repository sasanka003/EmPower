import Image from "next/image";
import { cn } from "../../lib/utils";

/**
 * Product logo. Point `src` at this platform's lockup from logo/ and set the
 * true width and height of its viewBox so CSS can resize it without warnings.
 * Defaults to the EMLYNK wordmark. Use the on-dark file on dark surfaces.
 */
export function Logo({
  src = "/emlynk-on-dark.svg",
  alt = "EMLYNK",
  width = 292,
  height = 64,
  className,
  priority,
}: {
  src?: string;
  alt?: string;
  width?: number;
  height?: number;
  className?: string;
  priority?: boolean;
}) {
  return (
    <Image
      src={src}
      alt={alt}
      width={width}
      height={height}
      unoptimized
      loading="eager"
      fetchPriority={priority ? "high" : undefined}
      className={cn("h-auto w-[110px]", className)}
    />
  );
}
