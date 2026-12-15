import { ImageUp } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * The page header's Import button: shows or hides the page's screenshot reader. Every page that reads screenshots
 * puts it at the top right, so importing works the same way everywhere.
 */
export function ImportButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <Button
      variant={open ? "secondary" : "default"}
      aria-expanded={open}
      title="Read screenshots of this page's statistics"
      onClick={onClick}
    >
      <ImageUp />
      Import
    </Button>
  );
}
