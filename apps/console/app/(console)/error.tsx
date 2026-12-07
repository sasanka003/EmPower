"use client";

import { TriangleAlert } from "lucide-react";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { Button } from "@emlynk/ui/ui/button";

export default function ConsoleError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <EmptyState
      icon={TriangleAlert}
      title="Something went wrong"
      description="This page couldn't load. Try again; the server log has the details."
      action={<Button onClick={() => retry()}>Try again</Button>}
    />
  );
}
