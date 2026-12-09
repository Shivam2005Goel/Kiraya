import { cn } from "cn";

/** Kiraya's mark: a Devanagari "क" on the blue-violet tile, with the name. */
export function Brand({ className, size = "md" }: { className?: string; size?: "md" | "lg" }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", size === "lg" ? "text-xl" : "text-lg", className)}>
      <span
        aria-hidden
        className={cn(
          "grid place-items-center rounded-[0.6rem] bg-linear-to-br from-blue-600 to-violet-600 font-bold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_4px_12px_-4px_rgb(37_99_235/0.6)]",
          size === "lg" ? "size-9 text-lg" : "size-8 text-base",
        )}
      >
        क
      </span>
      Kiraya
    </span>
  );
}
