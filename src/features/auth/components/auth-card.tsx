import type { ReactNode } from "react";

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export interface AuthCardProps {
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
}

export const AuthCard = ({
  title,
  description,
  children,
  footer,
}: AuthCardProps): ReactNode => {
  return (
    <div className="bg-background flex min-h-svh flex-col items-center justify-center gap-5 p-4">
      <a
        href="/"
        className="focus-visible:ring-ring inline-flex min-h-11 items-center rounded-md px-1 text-base font-semibold tracking-tight outline-none focus-visible:ring-2"
      >
        Webhook Inspector
      </a>
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
        <CardFooter>{footer}</CardFooter>
      </Card>
    </div>
  );
};
