import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getServerBuildId } from "@/lib/version";
import { DashboardClient } from "@/app/components/DashboardClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  return <DashboardClient initialUser={user} initialBuildId={getServerBuildId()} />;
}
