import { createFileRoute, Link, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BrandLogo } from "@/components/brand-logo";
import { WhatsAppChat } from "@/components/whatsapp-chat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { CheckCircle2, Loader2 } from "lucide-react";

type Plan = "starter" | "premium" | "business_pro" | "enterprise";

export const Route = createFileRoute("/signup")({
  validateSearch: (s: Record<string, unknown>): { plan?: Plan } => {
    const p = s['plan'];
    return p === "starter" || p === "premium" || p === "business_pro" || p === "enterprise" ? { plan: p } : {};
  },
  head: () => ({
    meta: [
      { title: "Create your account — Stockwise POS & ERP" },
      { name: "description", content: "Register your business for Stockwise POS & ERP. Swafie Tech Ltd activates your account after review." },
      { property: "og:title", content: "Create your account — Stockwise POS & ERP" },
      { property: "og:description", content: "Register your business for Stockwise POS & ERP and get activated by Swafie Tech Ltd." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SignupPage,
});

const PLAN_LABEL: Record<Plan, string> = {
  starter: "Starter — KSh 1,500 / month",
  premium: "Premium — KSh 3,500 / month",
  business_pro: "Business Pro — KSh 5,000 / month (M-Pesa + branches)",
  enterprise: "Enterprise — request a quote",

};

function SignupPage() {
  const search = useSearch({ from: "/signup" });
  const [form, setForm] = useState({
    business_name: "",
    full_name: "",
    email: "",
    phone: "",
    password: "",
    message: "",
  });
  const [plan, setPlan] = useState<Plan>(search.plan ?? "starter");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (plan !== "enterprise" && form.password.length < 8) {
      toast.error("Choose a password of at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.from("account_requests").insert({
        business_name: form.business_name.trim(),
        full_name: form.full_name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim() || null,
        plan,
        message: form.message.trim() || null,
        temp_password: plan === "enterprise" ? null : form.password,
      });
      if (error) throw error;
      setDone(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send your request.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <BrandLogo />
          <Button variant="ghost" asChild><Link to="/auth">Sign in</Link></Button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-6 py-12">
        {done ? (
          <div className="rounded-2xl border bg-card p-8 text-center" style={{ boxShadow: "var(--shadow-card)" }}>
            <CheckCircle2 className="mx-auto h-12 w-12 text-primary" />
            <h1 className="mt-4 text-2xl font-semibold">Request received</h1>
            <p className="mt-2 text-muted-foreground">
              Thank you. Your account request has been sent to Swafie Tech Ltd. You will be able to sign in
              with your email and password as soon as the super admin activates your account.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Button asChild><Link to="/">Back to home</Link></Button>
              <Button variant="outline" asChild><Link to="/auth">Go to sign in</Link></Button>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border bg-card p-8" style={{ boxShadow: "var(--shadow-card)" }}>
            <h1 className="text-2xl font-semibold">Create your account</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Fill in your business details. Swafie Tech Ltd reviews and activates every new account.
            </p>

            <form onSubmit={submit} className="mt-6 space-y-4">
              <div className="space-y-1.5">
                <Label>Package</Label>
                <Select value={plan} onValueChange={(v) => setPlan(v as Plan)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(PLAN_LABEL) as Plan[]).map((p) => (
                      <SelectItem key={p} value={p}>{PLAN_LABEL[p]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="business">Business name</Label>
                <Input id="business" value={form.business_name} onChange={set("business_name")} required placeholder="e.g. Baraka Hardware" />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="name">Your full name</Label>
                  <Input id="name" value={form.full_name} onChange={set("full_name")} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="phone">Phone number</Label>
                  <Input id="phone" value={form.phone} onChange={set("phone")} placeholder="07xx xxx xxx" />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" value={form.email} onChange={set("email")} required placeholder="you@business.com" />
              </div>
              {plan !== "enterprise" && (
                <div className="space-y-1.5">
                  <Label htmlFor="pass">Choose a password</Label>
                  <Input id="pass" type="password" minLength={8} value={form.password} onChange={set("password")} required placeholder="At least 8 characters" />
                  <p className="text-xs text-muted-foreground">You'll use this to sign in once your account is activated.</p>
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="msg">{plan === "enterprise" ? "Tell us what you need" : "Anything else? (optional)"}</Label>
                <Textarea id="msg" rows={3} value={form.message} onChange={set("message")} placeholder={plan === "enterprise" ? "Number of branches, users, special requirements…" : "Type of business, number of branches…"} />
              </div>

              <Button type="submit" size="lg" className="w-full" disabled={busy}>
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {plan === "enterprise" ? "Request a quote" : "Send account request"}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Already have an account? <Link to="/auth" className="underline">Sign in</Link>
              </p>
            </form>
          </div>
        )}
      </main>
      <WhatsAppChat />
    </div>
  );
}
