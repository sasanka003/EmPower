import { Suspense } from "react";
import type { Metadata } from "next";
import { PortalAssessmentSkeleton, PortalTakePage } from "@emlynk/assessments/web";

export const metadata: Metadata = { title: "Assessment in progress" };

export default function Page(props: PageProps<"/c/[org]/assessments/[assessmentId]/take">) {
  return (
    <Suspense fallback={<PortalAssessmentSkeleton />}>
      <PortalTakePage {...props} />
    </Suspense>
  );
}
