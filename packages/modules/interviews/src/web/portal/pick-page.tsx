import { Suspense } from "react";
import { connection } from "next/server";
import { CalendarCheck, CalendarX } from "lucide-react";
import type { RoutePageProps } from "@emlynk/core";
import { Skeleton } from "@emlynk/ui/ui/skeleton";
import { readPick } from "../../server/system";
import { PickForm } from "./pick-form";

/** The candidate's personal pick-a-time page (no sign-in: the link is the key). */
export function PickPage(props: RoutePageProps<{ org: string; token: string }>) {
  return (
    <Suspense fallback={<PickSkeleton />}>
      <Pick {...props} />
    </Suspense>
  );
}

function PickSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-xl gap-3 py-10" aria-busy>
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-4 w-full" />
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}

async function Pick({ params }: RoutePageProps<{ org: string; token: string }>) {
  // A personal link is checked against the clock on every visit.
  await connection();
  const { org: slug, token } = await params;
  const page = await readPick(slug, token);
  if (!page) {
    return (
      <Message icon={<CalendarX className="size-6" aria-hidden />} title="This link doesn't work any more">
        It may have expired, been replaced by a newer one, or the interview was cancelled. Ask the team that sent it for a new link.
      </Message>
    );
  }
  if (page.interview.status === "scheduled" && page.when) {
    return (
      <Message icon={<CalendarCheck className="size-6" aria-hidden />} title="Your interview is booked">
        {page.when} ({page.org.timeZone}). The invitation is in your email.
      </Message>
    );
  }
  return (
    <div className="mx-auto grid w-full max-w-xl gap-6 py-10">
      <div className="grid gap-2">
        <h1 className="font-heading text-2xl font-semibold">Choose your interview time</h1>
        <p className="text-sm text-brand-muted">
          Hi {page.firstName}, pick the time that suits you best. Times are in {page.org.timeZone}.
        </p>
      </div>
      {page.slots.length === 0 ? (
        <p className="rounded-lg bg-brand-surface p-4 text-sm">There are no open times right now. {page.org.name} will open more soon; this link keeps working until then.</p>
      ) : (
        <PickForm slug={slug} token={token} slots={page.slots} />
      )}
    </div>
  );
}

function Message({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto grid w-full max-w-xl justify-items-center gap-3 py-16 text-center">
      {icon}
      <h1 className="font-heading text-2xl font-semibold">{title}</h1>
      <p className="text-sm text-brand-muted">{children}</p>
    </div>
  );
}
