import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "account",
    entrypoint: "./src/index.js",
    compatibilityDate: "2026-12-12",
    domains: ["account.thanejoss.com"],
    workersDev: false,
    observability: {
      enabled: true, redactQueryString: true,
      logs: { enabled: true, invocationLogs: false },
      traces: { enabled: true, headSamplingRate: 0.01 }
    },
    env: {
      LOGIN: bindings.worker({ worker: "login" }),
      FILE: bindings.worker({ worker: "file-transfer" }),
      LOGICMAP: bindings.worker({ worker: "logicmap" })
    }
  }
});
