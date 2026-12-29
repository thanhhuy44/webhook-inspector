import type { ComponentProps, ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import type { Delivery, ForwardAttempt } from "@/db/schema";
import { cn } from "@/lib/utils";

type BadgeVariant = ComponentProps<typeof Badge>["variant"];

export type SignatureBadgeStatus = Delivery["signatureStatus"];
export type ForwardBadgeStatus = "not_forwarded" | ForwardAttempt["status"];

interface BadgeConfig {
  label: string;
  variant: BadgeVariant;
  className: string;
}

const signatureConfig: Record<SignatureBadgeStatus, BadgeConfig> = {
  valid: {
    label: "Valid",
    variant: "default",
    className: "bg-emerald-600/15 text-emerald-800 dark:text-emerald-400",
  },
  invalid: {
    label: "Invalid",
    variant: "destructive",
    className: "text-red-700 dark:text-red-400",
  },
  missing: {
    label: "Missing",
    variant: "outline",
    className: "text-muted-foreground",
  },
};

const forwardConfig: Record<ForwardBadgeStatus, BadgeConfig> = {
  succeeded: {
    label: "Succeeded",
    variant: "default",
    className: "bg-emerald-600/15 text-emerald-800 dark:text-emerald-400",
  },
  failed: {
    label: "Failed",
    variant: "destructive",
    className: "text-red-700 dark:text-red-400",
  },
  running: {
    label: "Running",
    variant: "default",
    className: "bg-blue-600/15 text-blue-700 dark:text-blue-400",
  },
  pending: {
    label: "Pending",
    variant: "default",
    className: "bg-amber-600/15 text-amber-800 dark:text-amber-400",
  },
  not_forwarded: {
    label: "Not forwarded",
    variant: "outline",
    className: "text-muted-foreground",
  },
};

export const SignatureBadge = ({
  status,
}: {
  status: SignatureBadgeStatus;
}): ReactNode => {
  const config = signatureConfig[status];
  return (
    <Badge variant={config.variant} className={cn(config.className)}>
      {config.label}
    </Badge>
  );
};

export const ForwardStatusBadge = ({
  status,
}: {
  status: ForwardBadgeStatus;
}): ReactNode => {
  const config = forwardConfig[status];
  return (
    <Badge variant={config.variant} className={cn(config.className)}>
      {config.label}
    </Badge>
  );
};
