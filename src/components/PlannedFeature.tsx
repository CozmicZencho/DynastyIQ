import type { LucideIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface PlannedFeatureProps {
  icon: LucideIcon;
  title: string;
  description: string;
  /** Roadmap version that delivers this feature, e.g. "v0.3". */
  version: string;
  items: string[];
}

/** Placeholder for a page whose feature arrives in a later roadmap version. */
export function PlannedFeature({ icon: Icon, title, description, version, items }: PlannedFeatureProps) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">
            <Icon className="size-5" />
          </div>
          <div className="flex flex-col gap-1">
            <CardTitle className="flex items-center gap-2">
              {title}
              <Badge variant="secondary">Planned for {version}</Badge>
            </CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
          {items.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
              {item}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
