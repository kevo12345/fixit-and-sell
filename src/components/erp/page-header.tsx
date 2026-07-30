import type { ComponentType, ReactNode } from "react";

type IconProp = ComponentType<{ className?: string }>;

export function PageHeader({ title, description, actions, icon: Icon, children }: { title: string; description?: string; actions?: ReactNode; icon?: IconProp; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3 sm:gap-4">
      <div className="flex min-w-0 items-start gap-3">
        {Icon && <div className="mt-1 shrink-0 rounded-md bg-primary/10 p-2 text-primary"><Icon className="h-5 w-5" /></div>}
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl md:text-3xl">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted-foreground sm:text-base">{description}</p>}
        </div>
      </div>
      {(actions || children) && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{actions}{children}</div>}
    </div>
  );
}
