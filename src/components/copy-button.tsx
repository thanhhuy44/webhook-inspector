import type { ReactNode } from "react";

import { CopyIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { copyToClipboard } from "@/lib/clipboard";
import { cn } from "@/lib/utils";

export interface CopyButtonProps {
  value: string;
  label: string;
  className?: string;
  variant?: "ghost" | "outline" | "secondary";
}

export const CopyButton = ({
  value,
  label,
  className,
  variant = "ghost",
}: CopyButtonProps): ReactNode => {
  const handleCopy = async (): Promise<void> => {
    const copied = await copyToClipboard(value);
    if (copied) {
      toast.success(`${label} copied.`);
    } else {
      toast.error(`Could not copy ${label}.`);
    }
  };

  return (
    <Button
      type="button"
      variant={variant}
      size="icon"
      className={cn("size-11 shrink-0 sm:size-9", className)}
      aria-label={`Copy ${label}`}
      title={`Copy ${label}`}
      onClick={(): void => {
        void handleCopy();
      }}
    >
      <CopyIcon className="size-4" aria-hidden="true" />
    </Button>
  );
};
