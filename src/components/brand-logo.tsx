import { Link } from "@tanstack/react-router";

export function BrandLogo({ size = "md", to = "/" }: { size?: "sm" | "md" | "lg"; to?: string }) {
  const px = size === "sm" ? "text-lg" : size === "lg" ? "text-3xl" : "text-2xl";
  const box = size === "sm" ? "h-7 w-7" : size === "lg" ? "h-11 w-11" : "h-9 w-9";
  return (
    <Link to={to} className="inline-flex items-center gap-2 font-semibold text-foreground">
      <img
        src="/icon-192.png"
        alt="Swafie Tech"
        className={`${box} rounded-md object-contain bg-white`}
      />
      <span className={px}>Stockwise</span>
    </Link>
  );
}
