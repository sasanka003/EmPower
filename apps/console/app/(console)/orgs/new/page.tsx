import type { Metadata } from "next";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { CreateOrgForm } from "@/components/create-org-form";
import { requireOperator } from "@/lib/operator";

export const metadata: Metadata = { title: "New organization" };

export default async function NewOrganizationPage() {
  await requireOperator();
  const zones = Intl.supportedValuesOf("timeZone");
  return (
    <>
      <PageHeader title="New organization" description="Creates the Owner, Admin and Employee roles and switches on the core modules." />
      <CreateOrgForm zones={zones} />
    </>
  );
}
