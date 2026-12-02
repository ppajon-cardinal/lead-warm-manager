import { NextResponse } from "next/server";
import { getServerBuildId } from "@/lib/version";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    { version: getServerBuildId() },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    }
  );
}
