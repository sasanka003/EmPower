import { Suspense } from "react";
import type { Metadata } from "next";
import { PortalAssessmentsPage, PortalListSkeleton } from "@emlynk/assessments/web";

export const metadata: Metadata = { title: "Assessments" };

export default function Page(props: PageProps<"/c/[org]/assessments">) {
  return (
    <Suspense fallback={<PortalListSkeleton />}>
      <PortalAssessmentsPage {...props} />
    </Suspense>
  );
}
