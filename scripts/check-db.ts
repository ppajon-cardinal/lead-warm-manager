import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://nxonmtjmxzrpoqokleha.supabase.co";
const serviceRoleKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im54b25tdGpteHpycG9xb2tsZWhhIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4OTg1NTA1MywiZXhwIjoyMTA1NDMxMDUzfQ.I1kCg8VwKZBC4TXpS4JSse3edyd93aH9nHjDxfPwr-4";

const supabase = createClient(supabaseUrl, serviceRoleKey);

async function check() {
  console.log("Probando conexión a Supabase...");
  const tables = ["companies", "resources", "leads", "cadences", "cadence_steps", "cadence_enrollments", "outreach_logs", "domain_warmup_settings"];
  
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
