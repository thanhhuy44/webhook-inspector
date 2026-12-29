import type { ReactNode } from "react";

import { LandingNavbar } from "./navbar";

export const HomeContent = (): ReactNode => {
  return (
    <div className="min-h-svh">
      <LandingNavbar />
      <main className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-16 md:grid-cols-2 md:py-24">
        <div>
          <h1 className="max-w-lg text-4xl leading-tight font-semibold tracking-tight text-balance sm:text-5xl">
            See exactly what arrived.
          </h1>
          <p className="text-muted-foreground mt-6 max-w-lg text-base leading-7">
            Capture webhook requests, check their signatures, and follow every
            forwarding attempt. Replay the original payload when you need to try
            again.
          </p>
        </div>
        <figure className="min-w-0 overflow-hidden rounded-xl border">
          <figcaption className="bg-muted/50 border-b px-5 py-4 text-sm font-medium">
            Example delivery
          </figcaption>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 text-sm">
            <code>POST /hooks/your-endpoint</code>
            <span className="text-muted-foreground">Raw request body</span>
          </div>
          <pre className="overflow-x-auto p-5 text-sm leading-7">
            <code>{`{
  "event": "order.created",
  "id": "ord_1001",
  "amount": 4200
}`}</code>
          </pre>
          <p className="text-muted-foreground border-t px-5 py-4 text-sm">
            Inspect the body, headers, signature, and attempt history in one
            place.
          </p>
        </figure>
      </main>
    </div>
  );
};
