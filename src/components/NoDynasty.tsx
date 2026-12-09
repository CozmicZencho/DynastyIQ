import { Link } from "react-router";
import { Plus, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Shown on pages that need a dynasty when there is none yet. */
export function NoDynasty({ icon: Icon, description }: { icon: LucideIcon; description: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon className="size-5 text-primary" />
          No dynasty yet
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild>
          <Link to="/dynasties/new">
            <Plus />
            Start a dynasty
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
