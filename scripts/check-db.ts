import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error("❌ Definí NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en .env.local");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey);

async function check() {
  console.log("Probando conexión a Supabase...");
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
  ];

  for (const table of tables) {
    const { data, error } = await supabase.from(table).select("*").limit(1);
    if (error) {
      console.log(`❌ Tabla '${table}': ${error.message} (Código: ${error.code})`);
    } else {
      console.log(`✅ Tabla '${table}': Conectada y accesible (filas: ${data.length})`);
    }
  }
}

check().catch(console.error);
