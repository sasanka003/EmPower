import { Suspense } from "react";
import Link from "next/link";
import { Logo } from "@emlynk/ui/brand/logo";
import { Button } from "@emlynk/ui/ui/button";
import { Toaster } from "@emlynk/ui/ui/sonner";
import { requireOperator } from "@/lib/operator";
import { signOut } from "../actions";

async function Operator() {
  const user = await requireOperator();
  return (
    <form action={signOut} className="flex items-center gap-3 text-sm text-brand-muted">
      <span className="hidden sm:inline">{user.email}</span>
      <Button type="submit" variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white">
        Sign out
      </Button>
    </form>
  );
}

export default function ConsoleLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="bg-brand-bg">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-4 px-4">
          <Link href="/" className="flex items-center gap-3">
            <Logo className="w-[92px]" priority />
            <span className="text-sm font-medium text-white">Console</span>
          </Link>
          <div className="ml-auto">
            <Suspense fallback={null}>
              <Operator />
            </Suspense>
          </div>
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-5xl gap-6 p-4 md:p-6">{children}</main>
      <Toaster richColors position="top-right" />
    </>
  );
}
