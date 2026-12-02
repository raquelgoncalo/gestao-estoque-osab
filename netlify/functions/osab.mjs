import { resolve } from "node:path";
import serverless from "serverless-http";
import { createApp } from "../server/app.mjs";
import { sessionStoreFromEnvironment } from "../server/session-store.mjs";

let handleRequest;

export async function handler(event, context) {
  if (!handleRequest) {
    try {
      const app = createApp({
        templateDirectory: resolve(
          process.env.LAMBDA_TASK_ROOT ?? process.cwd(),
          "app/templates",
        ),
        store: sessionStoreFromEnvironment(),
        secureCookies: true,
      });
      handleRequest = serverless(app, { basePath: "/.netlify/functions/osab" });
    } catch (error) {
      console.error("[OSAB] Não foi possível iniciar a função.", error.code ?? error.name);
      return {
        statusCode: 503,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
        },
        body: "Configuração do OSAB indisponível. Confira as variáveis de ambiente.",
      };
    }
  }

  return handleRequest(event, context);
}
