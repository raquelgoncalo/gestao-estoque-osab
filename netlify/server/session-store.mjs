import connectPgSimple from "connect-pg-simple";
import session from "express-session";
import pg from "pg";

const PgStore = connectPgSimple(session);

export function createPostgresStore(pool) {
  return new PgStore({
    pool,
    schemaName: "osab_private",
    tableName: "web_sessions",
    createTableIfMissing: false,
    errorLog: (error) => {
      console.error("[OSAB] Limpeza de sessões indisponível.", error.code ?? error.name);
    },
  });
}

export function sessionStoreFromEnvironment() {
  const connectionString = process.env.OSAB_SESSION_DATABASE_URL;
  if (!connectionString) {
    throw new Error("OSAB_SESSION_DATABASE_URL deve ser configurada no Netlify.");
  }

  const url = new URL(connectionString);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || url.search) {
    throw new Error("Use uma URL PostgreSQL sem parâmetros para as sessões do OSAB.");
  }

  const ca = process.env.OSAB_SESSION_DATABASE_CA_BASE64;
  const pool = new pg.Pool({
    connectionString,
    ssl: {
      rejectUnauthorized: true,
      ...(ca ? { ca: Buffer.from(ca, "base64").toString("utf8") } : {}),
    },
    max: 2,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
    allowExitOnIdle: true,
  });

  pool.on("error", (error) => {
    console.error("[OSAB] Conexão de sessão indisponível.", error.code ?? error.name);
  });

  return createPostgresStore(pool);
}
