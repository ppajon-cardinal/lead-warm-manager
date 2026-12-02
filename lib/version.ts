import fs from "fs";
import path from "path";

const globalForVersion = globalThis as unknown as {
  __appBuildId?: string;
};

/**
 * Obtiene el BUILD_ID del despliegue actual (.next/BUILD_ID) y lo cachea por proceso.
 */
export function getServerBuildId(): string {
  if (globalForVersion.__appBuildId) {
    return globalForVersion.__appBuildId;
  }

  try {
    const buildIdPath = path.join(process.cwd(), ".next", "BUILD_ID");
    if (fs.existsSync(buildIdPath)) {
      const id = fs.readFileSync(buildIdPath, "utf8").trim();
      if (id) {
        globalForVersion.__appBuildId = id;
        return id;
      }
    }
  } catch {
    // Fallback en desarrollo
  }

  globalForVersion.__appBuildId = "dev";
  return globalForVersion.__appBuildId;
}
