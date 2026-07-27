import type { ComponentType, ReactNode } from "react";

type IconProp = ComponentType<{ className?: string }>;

export function PageHeader({ title, description, actions, icon: Icon, children }: { title: string; description?: string; actions?: ReactNode; icon?: IconProp; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-start gap-3">
        {Icon && <div className="mt-1 rounded-md bg-primary/10 p-2 text-primary"><Icon className="h-5 w-5" /></div>}
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          {description && <p className="mt-1 text-muted-foreground">{description}</p>}
        </div>
      </div>
      {(actions || children) && <div className="flex flex-wrap items-center gap-2">{actions}{children}</div>}
    </div>
  );
}
