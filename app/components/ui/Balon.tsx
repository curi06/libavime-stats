import type { SVGProps } from "react";

/**
 * Balón de baloncesto con el mismo trazo que los iconos de lucide
 * (24×24, currentColor), porque lucide no trae uno.
 */
export default function Balon({ className = "h-6 w-6", ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2v20" />
      <path d="M2 12h20" />
      <path d="M5.6 4.4a10 10 0 0 1 0 15.2" />
      <path d="M18.4 4.4a10 10 0 0 0 0 15.2" />
    </svg>
  );
}
