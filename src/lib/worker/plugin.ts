import { definePlugin } from "nitro";

import { startForwardWorker, stopForwardWorker } from "@/lib/forward/worker";

export default definePlugin((nitroApp): void => {
  startForwardWorker();
  nitroApp.hooks.hook("close", (): void => {
    stopForwardWorker();
  });
});
