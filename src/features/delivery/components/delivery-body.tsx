import type { ReactNode } from "react";

import { CopyButton } from "@/components/copy-button";
import { Badge } from "@/components/ui/badge";

export interface DeliveryBodyPanelProps {
  bodyText: string | null;
  bodyBase64?: string;
  isBinary: boolean;
}

const prettyJson = (text: string): string | null => {
  if (text.trim().length === 0) {
    return null;
  }
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return null;
  }
};

export const DeliveryBodyPanel = ({
  bodyText,
  bodyBase64,
  isBinary,
}: DeliveryBodyPanelProps): ReactNode => {
  if (isBinary) {
    const base64 = bodyBase64 ?? "";
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p className="text-muted-foreground text-sm leading-6">
            Binary payload. Showing base64 so the exact bytes stay readable.
          </p>
          <CopyButton value={base64} label="Base64 body" variant="outline" />
        </div>
        <pre className="bg-muted/40 overflow-x-auto rounded-lg border p-4 font-mono text-xs leading-6 break-all whitespace-pre-wrap">
          <code>{base64}</code>
        </pre>
      </div>
    );
  }

  const rawText = bodyText ?? "";
  const formatted = prettyJson(rawText);
  const displayed =
    formatted ?? (rawText.length === 0 ? "(empty body)" : rawText);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Badge variant="outline">
            {formatted !== null ? "JSON" : "Text"}
          </Badge>
          {formatted !== null ? (
            <span className="text-muted-foreground text-xs">
              Pretty-printed with 2 spaces
            </span>
          ) : null}
        </div>
        <CopyButton value={rawText} label="Body" variant="outline" />
      </div>
      <pre className="bg-muted/40 overflow-x-auto rounded-lg border p-4 font-mono text-xs leading-6 break-words whitespace-pre-wrap">
        <code>{displayed}</code>
      </pre>
    </div>
  );
};
