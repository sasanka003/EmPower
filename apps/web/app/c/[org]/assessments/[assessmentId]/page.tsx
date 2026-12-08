import { Suspense } from "react";
import type { Metadata } from "next";
import { PortalAssessmentPage, PortalAssessmentSkeleton } from "@emlynk/assessments/web";

export const metadata: Metadata = { title: "Assessment" };

export default function Page(props: PageProps<"/c/[org]/assessments/[assessmentId]">) {
  return (
    <Suspense fallback={<PortalAssessmentSkeleton />}>
      <PortalAssessmentPage {...props} />
    </Suspense>
  );
}
