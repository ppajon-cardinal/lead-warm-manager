import { ensureMigrated, getPool, query } from "../lib/db";

async function check() {
  if (!process.env.DATABASE_URL) {
    console.error("❌ Definí DATABASE_URL en .env.local");
    process.exit(1);
  }

  console.log("Probando conexión y migraciones en PostgreSQL...");
  await ensureMigrated();

  const tables = [
    "companies",
    "resources",
    "leads",
    "cadences",
    "cadence_steps",
    "cadence_enrollments",
    "outreach_logs",
    "domain_warmup_settings",
    "lead_sources",
    "import_batches",
    "suppression_list",
    "lead_replies",
  ];

  for (const table of tables) {
    try {
      const { rows } = await query(`SELECT COUNT(*)::int AS count FROM ${table}`);
      console.log(`✅ Tabla '${table}': Conectada y accesible (filas: ${rows[0]?.count ?? 0})`);
    } catch (err: any) {
      console.log(`❌ Tabla '${table}': ${err?.message} (Código: ${err?.code})`);
    }
  }

  await getPool().end();
}

check().catch((err) => {
  console.error(err);
  process.exit(1);
});
