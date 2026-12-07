import Link from "next/link";
import { SearchX } from "lucide-react";
import { EmptyState } from "@emlynk/ui/shell/empty-state";
import { Button } from "@emlynk/ui/ui/button";

export default function OrgNotFound() {
  return (
    <EmptyState
      icon={SearchX}
      title="Page not found"
      description="It may have moved, or your organization may not use this module."
      action={
        <Button asChild variant="outline">
          <Link href="/">Back to your organizations</Link>
        </Button>
      }
    />
  );
}
