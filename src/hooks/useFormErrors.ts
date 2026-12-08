import { useState } from "react";

import { CommandError } from "@/services/tauri";

/** Messages from the backend, put next to the field they name when there is one. */
export function useFormErrors() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  return {
    errors,
    formError,
    clear: () => {
      setErrors({});
      setFormError(null);
    },
    show: (e: unknown, fields: string[]) => {
      const field = e instanceof CommandError ? e.field : undefined;
      if (field && fields.includes(field)) setErrors({ [field]: (e as Error).message });
      else setFormError((e as Error).message);
    },
  };
}
