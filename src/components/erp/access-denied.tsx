import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Lock, Mail, Phone, ShieldAlert, ArrowLeft, LayoutDashboard } from "lucide-react";

type Admin = { full_name: string; email: string | null; phone: string | null; role: string };

export function AccessDenied({ role, module }: { role: string | null; module?: string }) {
  const navigate = useNavigate();

  const { data: admins = [], isLoading } = useQuery({
    queryKey: ["shop-admins"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("shop_admins");
      if (error) throw error;
      return (data ?? []) as Admin[];
    },
    staleTime: 60_000,
  });

  const prettyModule = module
    ? module.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
    : "this page";

  const primary = admins[0];
  const mailto = primary?.email
    ? `mailto:${primary.email}?subject=${encodeURIComponent(
        `Access request: ${prettyModule}`,
      )}&body=${encodeURIComponent(
        `Hi ${primary.full_name || "Admin"},\n\nCould you please grant my account access to "${prettyModule}"?\n\nMy current role: ${role ?? "unknown"}.\n\nThanks.`,
      )}`
    : null;

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-2xl items-center px-4 py-10">
      <div className="w-full overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div
          className="flex items-center gap-3 px-6 py-5 text-primary-foreground"
          style={{ background: "var(--gradient-primary, hsl(var(--primary)))" }}
        >
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white/15 backdrop-blur">
            <Lock className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-xl font-semibold">You don't have access to this page</h1>
            <p className="mt-0.5 text-sm text-primary-foreground/85">
              {prettyModule} is restricted for your role.
            </p>
          </div>
        </div>

        <div className="space-y-5 p-6">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <ShieldAlert className="h-4 w-4" />
            <span>Your role:</span>
            <Badge variant="secondary" className="capitalize">{role ?? "unknown"}</Badge>
            {module && (
              <>
                <span className="mx-1">·</span>
                <span>Module:</span>
                <Badge variant="outline" className="capitalize">{module}</Badge>
              </>
            )}
          </div>

          <div className="rounded-lg border bg-muted/40 p-4">
            <p className="text-sm font-medium">Need access?</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Ask an admin or manager below to enable this module for your role in
              <b> Role Permissions</b>.
            </p>

            <div className="mt-4 space-y-2">
              {isLoading && (
                <p className="text-xs text-muted-foreground">Looking up your shop admins…</p>
              )}
              {!isLoading && admins.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  No admin contacts on file yet. Please reach out to your shop owner.
                </p>
              )}
              {admins.map((a, i) => (
                <div
                  key={`${a.full_name}-${i}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border bg-card px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{a.full_name}</div>
                    <div className="truncate text-xs capitalize text-muted-foreground">{a.role}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {a.email && (
                      <Button variant="ghost" size="icon" asChild title={a.email}>
                        <a href={`mailto:${a.email}`}><Mail className="h-4 w-4" /></a>
                      </Button>
                    )}
                    {a.phone && (
                      <Button variant="ghost" size="icon" asChild title={a.phone}>
                        <a href={`tel:${a.phone}`}><Phone className="h-4 w-4" /></a>
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => history.back()}>
              <ArrowLeft className="mr-1.5 h-4 w-4" /> Go back
            </Button>
            <Button onClick={() => navigate({ to: "/dashboard" })}>
              <LayoutDashboard className="mr-1.5 h-4 w-4" /> Dashboard
            </Button>
            {mailto && (
              <Button variant="secondary" asChild>
                <a href={mailto}><Mail className="mr-1.5 h-4 w-4" /> Contact admin</a>
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
