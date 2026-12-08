import type { FormEvent, ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** A form in a card, with a title, a form-level error, and Save / Cancel buttons. */
export function FormCard({
  title,
  description,
  label,
  onSubmit,
  saving,
  submitText,
  formError,
  onCancel,
  children,
}: {
  title: string;
  description: string;
  label: string;
  onSubmit: (event: FormEvent) => void;
  saving: boolean;
  submitText: string;
  formError: string | null;
  onCancel: () => void;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate aria-label={label} className="grid max-w-2xl gap-4 sm:grid-cols-2">
          {children}
          {formError && (
            <p role="alert" className="text-sm text-destructive sm:col-span-2">
              {formError}
            </p>
          )}
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={saving}>
              {submitText}
            </Button>
            <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
