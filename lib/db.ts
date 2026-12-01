import fs from "fs";
import path from "path";
import { Pool, types, type PoolClient, type QueryResult, type QueryResultRow } from "pg";

// Normalizar tipos de PostgreSQL para serialización limpia en Next.js Server Actions
// 1184 = TIMESTAMPTZ, 1114 = TIMESTAMP -> ISO string
types.setTypeParser(1184, (val) => (val ? new Date(val).toISOString() : null));
types.setTypeParser(1114, (val) => (val ? new Date(val).toISOString() : null));
// 1700 = NUMERIC -> number
types.setTypeParser(1700, (val) => (val === null ? null : parseFloat(val)));

const MIGRATION_LOCK_ID = 84729103;

const globalForPg = globalThis as unknown as {
  __pgPool?: Pool;
  __pgMigratePromise?: Promise<void>;
  __pgMigrated?: boolean;
};

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "[PostgreSQL] DATABASE_URL no está definido en las variables de entorno."
    );
  }

  const useSsl =
    process.env.DATABASE_SSL === "true" ||
    connectionString.includes("sslmode=require");

  return new Pool({
    connectionString,
    max: parseInt(process.env.PG_POOL_MAX || "10", 10),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
  });
}

export function getPool(): Pool {
  if (!globalForPg.__pgPool) {
    globalForPg.__pgPool = createPool();
  }
  return globalForPg.__pgPool;
}

function getMigrationsDir(): string {
  const dbDir = path.join(process.cwd(), "db", "migrations");
  if (fs.existsSync(dbDir)) return dbDir;
  const legacyDir = path.join(process.cwd(), "supabase", "migrations");
  if (fs.existsSync(legacyDir)) return legacyDir;
  throw new Error(
    `[PostgreSQL] No se encontró la carpeta de migraciones en ${dbDir}`
  );
}

/**
 * Ejecuta automáticamente todas las migraciones SQL pendientes una sola vez
 * usando un advisory lock para evitar colisiones entre réplicas al arrancar.
 */
export async function ensureMigrated(): Promise<void> {
  if (globalForPg.__pgMigrated) return;

  if (!globalForPg.__pgMigratePromise) {
    globalForPg.__pgMigratePromise = (async () => {
      const pool = getPool();
      const client = await pool.connect();
      try {
        await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);

        await client.query(`
          CREATE TABLE IF NOT EXISTS schema_migrations (
            version TEXT PRIMARY KEY,
            applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
          );
        `);

        const { rows: appliedRows } = await client.query<{ version: string }>(
          "SELECT version FROM schema_migrations"
        );
        const applied = new Set(appliedRows.map((r) => r.version));

        const migrationsDir = getMigrationsDir();
        const files = fs
          .readdirSync(migrationsDir)
          .filter((f) => f.endsWith(".sql"))
          .sort();

        for (const file of files) {
          if (applied.has(file)) continue;

          const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
          console.log(`[PostgreSQL] Aplicando migración ${file}...`);

          await client.query("BEGIN");
          try {
            await client.query(sql);
            await client.query(
              "INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING",
              [file]
            );
            await client.query("COMMIT");
            console.log(`[PostgreSQL] Migración ${file} aplicada.`);
          } catch (err) {
            await client.query("ROLLBACK");
            throw err;
          }
        }

        globalForPg.__pgMigrated = true;
      } catch (err) {
        globalForPg.__pgMigratePromise = undefined;
        throw err;
      } finally {
        try {
          await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]);
        } catch {
          // Ignorar error de unlock si la conexión se cerró
        }
        client.release();
      }
    })();
  }

  return globalForPg.__pgMigratePromise;
}

/**
 * Ejecuta una consulta SQL parametrizada asegurando que las migraciones estén aplicadas.
 */
export async function query<T extends QueryResultRow = any>(
  text: string,
  params?: any[]
): Promise<QueryResult<T>> {
  await ensureMigrated();
  return getPool().query<T>(text, params);
}

/**
 * Ejecuta múltiples operaciones dentro de una transacción PostgreSQL.
 */
export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  await ensureMigrated();
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
