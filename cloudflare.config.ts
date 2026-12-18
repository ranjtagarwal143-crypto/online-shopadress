import fs from "node:fs";
import path from "node:path";
import { bindings, defineConfig } from "cf/config";

interface LocalDeployConfig {
  accountId?: string;
  workerName?: string;
  dbName?: string;
  dbId?: string;
  customDomain?: string;
}

function readLocalDeployConfig(): LocalDeployConfig {
  try {
    const p = path.resolve(import.meta.dirname, ".cloudflare", "deploy.json");
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, "utf8")) || {};
  } catch {
    // 忽略格式异常的本地配置
  }
  return {};
}

export default defineConfig(() => {
  const local = readLocalDeployConfig();
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || local.accountId || "").trim();
  const workerName = (process.env.CF_WORKER_NAME || local.workerName || "my-online-shop").trim();
  const dbName = (process.env.CF_D1_NAME || local.dbName || `${workerName}-db`).trim();
  const dbId = (process.env.CF_D1_ID || local.dbId || "").trim();
  const customDomain = (process.env.CF_CUSTOM_DOMAIN || local.customDomain || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "");
  const bindDomain = process.env.CF_BIND_DOMAIN === "1" && !!customDomain;

  const domains = bindDomain
    ? (customDomain.startsWith("www.") ? [customDomain] : [customDomain, `www.${customDomain}`])
    : undefined;

  return {
    ...(accountId ? { accountId } : {}),
    worker: {
      name: workerName,
      entrypoint: "./cloudflare/worker.mjs",
      compatibilityDate: "2026-12-07",
      compatibilityFlags: ["nodejs_compat"],
      workersDev: true,
      ...(domains ? { domains } : {}),
      observability: {
        enabled: true,
        logs: { enabled: true, headSamplingRate: 1 },
        traces: { enabled: true, headSamplingRate: 1 }
      },
      assets: {
        htmlHandling: "auto-trailing-slash",
        notFoundHandling: "none",
        runWorkerFirst: ["/api/*"]
      },
      env: {
        ASSETS: bindings.assets(),
        DB: bindings.d1(dbId ? { name: dbName, id: dbId } : { name: dbName })
      }
    }
  };
});
