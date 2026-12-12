import { WorkerEntrypoint } from "cloudflare:workers";
import { decisions } from "./decisions.js";
export { default } from "./index.js";

// A named service binding, never routed through the public account site.
export class LogicMapDecisions extends WorkerEntrypoint {
  fetch(request) {
    // Finish recording the quota result even when the caller closes its tab.
    const response = decisions(request, this.env);
    this.ctx.waitUntil(response);
    return response;
  }
}
