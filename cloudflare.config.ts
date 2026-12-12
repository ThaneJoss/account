import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "account",
    entrypoint: "./src/worker.js",
    compatibilityDate: "2026-12-12",
    domains: ["account.thanejoss.com"],
    workersDev: false,
    observability: {
      enabled: true, redactQueryString: true,
      logs: { enabled: true, invocationLogs: false },
      traces: { enabled: false }
    },
    env: {
      VAULT: bindings.d1({ name: "thanejoss-account-keys", id: "15a599af-882c-447b-8f75-4f46767c77b1" }),
      KEY_ENCRYPTION_SECRET: bindings.secret(),
      LOGIN: bindings.worker({ worker: "login" }),
      FILE: bindings.worker({ worker: "file-transfer" }),
      LOGICMAP: bindings.worker({ worker: "logicmap" })
    }
  }
});
