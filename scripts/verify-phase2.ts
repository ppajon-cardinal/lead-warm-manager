import fs from "fs";
import path from "path";
import { parseAndValidateLeadCSV } from "../lib/csv-importer";
import { importLeadsBatch, getLeads } from "../app/actions/leads";
import { createResource, getResources } from "../app/actions/resources";
import { createCadenceWithSteps, getCadences } from "../app/actions/cadences";
import { getDashboardStats } from "../app/actions/stats";

async function main() {
  console.log("=== INICIANDO VERIFICACIÓN DE LA FASE 2 EN POSTGRESQL ===");

  // 1. Verificar Recursos
  console.log("\n1. Verificando / Creando Recursos de Valor en PostgreSQL...");
  let currentResources = await getResources();
  if (currentResources.length === 0) {
    console.log("-> Insertando recursos iniciales de turismo receptivo...");
    await createResource({
      title: "Itinerario Patagonia & Glaciares 10D (B2B Confidential)",
      category: "Itinerarios",
      resource_url: "https://latincoming.com/resources/patagonia-10d.pdf",
      description: "Programa completo para FITs y grupos pequeños con El Calafate, Chaltén y Ushuaia.",
    });

    await createResource({
      title: "Ruta de Bodegas & Lujo Mendoza 5D",
      category: "Gastronomía & Vino",
      resource_url: "https://latincoming.com/resources/mendoza-wine-luxury.pdf",
      description: "Experiencias exclusivas en Valle de Uco, cabalgatas y maridajes en bodegas boutique.",
    });

    currentResources = await getResources();
  }
  console.log(`✅ Recursos en base de datos: ${currentResources.length}`);

  // 2. Verificar Cadencias
  console.log("\n2. Verificando / Creando Cadencias de Calentamiento...");
  let currentCadences = await getCadences();
  if (currentCadences.length === 0) {
    console.log("-> Insertando cadencia modelo de bienvenida...");
    await createCadenceWithSteps({
      name: "Secuencia Agencias US & Europa - High-End Latin America",
      description: "Cadencia de 3 pasos para operadoras con interés en programas de alta gama.",
      steps: [
        {
          step_order: 1,
          delay_days: 0,
          channel: "email",
          template_subject: "Oportunidad de colaboración DMC en Sudamérica para {{company_name}}",
          template_body:
            "Hola {{first_name}},\n\nVi el catálogo de viajes que operan en {{company_name}}. Desde Latincoming coordinamos la operación receptiva con foco en itinerarios a medida y soporte 24/7.\n\nTe dejo nuestro último programa:\n{{resource_url}}\n\n¿Tendrías 10 minutos para una breve videollamada?",
          resource_id: currentResources[0]?.id,
        },
        {
          step_order: 2,
          delay_days: 3,
          channel: "linkedin_manual",
          template_body:
            "Conectar por LinkedIn con {{first_name}} de {{company_name}} y enviar saludo cordial.",
        },
        {
          step_order: 3,
          delay_days: 4,
          channel: "email",
          template_subject: "¿Pudiste revisar el itinerario de Patagonia, {{first_name}}?",
          template_body:
            "Hola {{first_name}},\n\nTe escribo rápidamente para saber si tuviste ocasión de ojear el material. Estamos abriendo cupos para la próxima temporada de primavera/verano.\n\nQuedo a tu disposición.",
        },
      ],
    });
    currentCadences = await getCadences();
  }
  console.log(`✅ Cadencias en base de datos: ${currentCadences.length}`);

  // 3. Probar importación de Leads desde CSV
  console.log("\n3. Probando importación de leads desde sample-leads.csv...");
  const csvPath = path.join(process.cwd(), "sample-leads.csv");
  const content = fs.readFileSync(csvPath, "utf-8");
  const parseResult = await parseAndValidateLeadCSV(content);

  console.log(`-> Leads válidos en CSV: ${parseResult.validLeads.length}`);
  const importRes = await importLeadsBatch(parseResult.validLeads);
  console.log("-> Resultado de la importación a PostgreSQL:", importRes);

  // 4. Consultar Leads en PostgreSQL
  const allLeads = await getLeads();
  console.log(`✅ Total de leads guardados en PostgreSQL: ${allLeads.length}`);
  allLeads.forEach((l) => {
    console.log(`   - ${l.first_name} ${l.last_name || ""} | ${l.email} | Empresa: ${l.company?.name || "N/A"} | Estado: ${l.status}`);
  });

  // 5. Estadísticas finales
  const stats = await getDashboardStats();
  console.log("\n--- Estadísticas Finales del Dashboard ---");
  console.log(`Leads Totales: ${stats.totalLeads}`);
  console.log(`Empresas Vinculadas: ${stats.totalCompanies}`);
  console.log(`Recursos: ${stats.totalResources}`);
  console.log(`Cadencias: ${stats.totalCadences}`);
  console.log(`Emails enviados hoy: ${stats.quota.emailsSentToday}/${stats.quota.dailyLimit}`);

  console.log("\n>>> ¡FASE 2 VERIFICADA EXITOSAMENTE EN POSTGRESQL! <<<");
}

main().catch((err) => {
  console.error("Error en verificación:", err);
  process.exit(1);
});
