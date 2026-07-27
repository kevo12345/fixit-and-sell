import { Link } from "@tanstack/react-router";
import { Boxes } from "lucide-react";

export function BrandLogo({ size = "md", to = "/" }: { size?: "sm" | "md" | "lg"; to?: string }) {
  const px = size === "sm" ? "text-lg" : size === "lg" ? "text-3xl" : "text-2xl";
  const box = size === "sm" ? "h-7 w-7" : size === "lg" ? "h-11 w-11" : "h-9 w-9";
  return (
    <Link to={to} className="inline-flex items-center gap-2 font-semibold text-foreground">
      <span
        className={`${box} inline-flex items-center justify-center rounded-md text-primary-foreground`}
        style={{ background: "var(--gradient-primary)", boxShadow: "var(--shadow-elegant)" }}
      >
        <Boxes className="h-5 w-5" />
      </span>
      <span className={px}>Stockwise</span>
    </Link>
  );
}
