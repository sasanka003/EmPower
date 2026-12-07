import { requirePagePermission } from "@emlynk/auth/next";
import { PageHeader } from "@emlynk/ui/shell/page-header";
import { brandSchema } from "../domain";
import { SettingsForm } from "./settings-form";

export async function SettingsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requirePagePermission(org, "platform.settings.manage");
  const brand = brandSchema.safeParse(ctx.org.brand).data ?? {};
  // Computed here, not in the browser, so server and client render the same list.
  const zones = [...new Set([ctx.org.timeZone, ...Intl.supportedValuesOf("timeZone")])];

  return (
    <>
      <PageHeader title="Settings" description="Your organization's name, time zone and branding." />
      <SettingsForm
        org={ctx.org.slug}
        zones={zones}
        initial={{
          name: ctx.org.name,
          timeZone: ctx.org.timeZone,
          locale: ctx.org.locale,
          accent: brand.accent ?? "",
          logoOnDarkUrl: brand.logoOnDarkUrl ?? "",
          emailFooter: brand.emailFooter ?? "",
        }}
      />
    </>
  );
}
