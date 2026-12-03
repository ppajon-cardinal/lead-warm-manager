import React from "react";
import { HandoffFeedbackClient } from "./HandoffFeedbackClient";

export const dynamic = "force-dynamic";

export default async function HandoffPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; preset?: string }>;
}) {
  const params = await searchParams;
  return (
    <HandoffFeedbackClient
      token={params.token || ""}
      preset={params.preset || undefined}
    />
  );
}
