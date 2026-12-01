import fs from "fs";
import path from "path";
import { parseAndValidateLeadCSV } from "../lib/csv-importer";

async function main() {
  const csvPath = path.join(process.cwd(), "sample-leads.csv");
  const content = fs.readFileSync(csvPath, "utf-8");

  console.log("=== INICIANDO TEST DEL VALIDADOR CSV ===");
  const result = await parseAndValidateLeadCSV(content);

  console.log("\n--- Resumen de la Importación ---");
  console.log(`Filas Totales: ${result.summary.totalRows}`);
  console.log(`Leads Válidos: ${result.summary.validCount}`);
  console.log(`Errores Detectados: ${result.summary.errorCount}`);
  console.log(`Duplicados Omitidos: ${result.summary.duplicateCount}`);

  console.log("\n--- Leads Válidos Parseados ---");
  result.validLeads.forEach((lead, i) => {
    console.log(`[${i + 1}] ${lead.first_name} ${lead.last_name} (${lead.email}) | Idioma: ${lead.preferred_language} | Intereses: [${lead.interests.join(", ")}]`);
  });

  console.log("\n--- Errores Detectados ---");
  result.errors.forEach((err) => {
    console.log(`- Fila ${err.row}: ${err.message} (${err.email || err.field || "N/A"})`);
  });

  // Validaciones de integridad
  if (result.summary.validCount !== 4) {
    throw new Error(`Se esperaban 4 leads válidos, pero se obtuvieron ${result.summary.validCount}`);
  }
  if (result.summary.duplicateCount !== 1) {
    throw new Error(`Se esperaba 1 duplicado omitido, pero se obtuvieron ${result.summary.duplicateCount}`);
  }
  if (result.summary.errorCount < 2) {
    throw new Error(`Se esperaban al menos 2 errores (1 formato inválido + 1 duplicado), se obtuvieron ${result.summary.errorCount}`);
  }

  console.log("\n>>> ¡TODOS LOS TESTS DE VALIDACIÓN PASARON EXITOSAMENTE! <<<");
}

main().catch((err) => {
  console.error("Test fallido:", err);
  process.exit(1);
});
