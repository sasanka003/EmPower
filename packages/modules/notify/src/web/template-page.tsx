import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requirePagePermission } from "@emlynk/auth/next";
import { uuidSchema, type RoutePageProps } from "@emlynk/core";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { getTemplate } from "../server/templates";
import { TemplateEditor } from "./template-editor";

/** `templateId` "new" starts a blank template. */
export async function EmailTemplatePage({ params }: RoutePageProps<{ org: string; templateId: string }>) {
  const { org, templateId } = await params;
  const ctx = await requirePagePermission(org, "notify.templates.manage");
  const isNew = templateId === "new";
  if (!isNew && !uuidSchema.safeParse(templateId).success) notFound();
  const template = isNew ? null : await getTemplate(ctx, templateId);
  if (!isNew && !template) notFound();
  return (
    <>
      <Link href={`/${ctx.org.slug}/email-templates`} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" />
        Email templates
      </Link>
      <PageHeader title={template?.name ?? "New template"} />
      <TemplateEditor org={ctx.org.slug} orgName={ctx.org.name} template={template} />
    </>
  );
}
