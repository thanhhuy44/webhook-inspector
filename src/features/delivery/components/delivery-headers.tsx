import type { ReactNode } from "react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export interface DeliveryHeadersPanelProps {
  headers: Record<string, string>;
}

export const DeliveryHeadersPanel = ({
  headers,
}: DeliveryHeadersPanelProps): ReactNode => {
  const entries = Object.entries(headers).sort(
    ([left]: [string, string], [right]: [string, string]): number =>
      left.localeCompare(right),
  );

  if (entries.length === 0) {
    return (
      <p className="text-muted-foreground rounded-lg border border-dashed p-6 text-center text-sm">
        No headers were captured.
      </p>
    );
  }

  return (
    <div className="bg-card overflow-hidden rounded-xl border">
      <Table aria-label="Request headers">
        <TableHeader>
          <TableRow>
            <TableHead className="w-1/3 min-w-40">Header</TableHead>
            <TableHead>Value</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map(([name, value]: [string, string]) => (
            <TableRow key={name}>
              <TableCell className="align-top font-mono text-xs font-medium">
                {name}
              </TableCell>
              <TableCell className="align-top font-mono text-xs break-all whitespace-pre-wrap">
                {value}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};
