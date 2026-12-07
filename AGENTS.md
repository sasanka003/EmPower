# Working in EMPOWER

Read [docs/architecture.md](docs/architecture.md) before changing code, and [docs/adding-a-module.md](docs/adding-a-module.md) before adding a module.

## Next.js 16 is not the Next.js you know

APIs and conventions differ from older versions. Read the guide in `apps/web/node_modules/next/dist/docs/` before using an API, and heed deprecation notices. Here, that means:

- **`proxy.ts`**, not middleware. It only routes and refreshes the session: no database calls, no authorization.
- **`params` and `searchParams` are Promises.** Pages take `PageProps<"/route">`; module pages take `RoutePageProps` from `@emlynk/core`.
- **Cache Components are on.** Request-bound content sits inside `<Suspense>` or under a `loading.tsx`.
- **Supabase clients** come from `getDb()` (request-time) or the auth helpers (inside `'use cache: private'`). Don't create them anywhere else in pages.
- **After a mutation,** `updateTag` and `refresh()` (done for you by `defineAction`). Never `revalidatePath` or `router.refresh()`.
- **Error boundaries** get `retry`, not `reset`.

## Rules the tooling enforces

`pnpm check` must pass. It runs:
- lint, including module boundaries, the service-role restriction and the `select('*')` ban;
- `check:modules`;
- typecheck;
- unit tests.

`pnpm db:test` must pass after any migration.

## Rules it can't enforce

- **Services authorize themselves.** Take `ctx: AuthContext` first and call `requirePermission`. A page check alone is never enough.
- **Every tenant table** has `organization_id`, RLS on, and policies through `private.orgs_where(...)`. Index every foreign key.
- **Lists are paginated** (`pageFromSearch`, `toPage`). Name the columns you select.
- **Business rules go in `domain/`** with a unit test. Multi-table invariants go in one SQL function.
- **Never log or put in cache keys or tags:** emails, names or tokens. Use ids.
- **Keep files under about 300 lines.** Split by use case.
- **Never edit generated files:**
  - `packages/auth/src/generated.ts` and `supabase/seed/00_catalogue.sql`: run `pnpm catalogue:sync`.
  - `packages/db/src/database.types.ts`: run `pnpm db:types`.

## Design (EMLYNK design system)

The kit is `@emlynk/ui`. Use its components and shell; don't rebuild them.

1. **Decide the surface:**
   - **workspace:** light, staff (`WorkspaceShell`);
   - **brand:** dark slate, for outside people (`BrandShell`);
   - **auth:** a white card on slate (`AuthShell`).
2. **Colour:**
   - Neutral greys everywhere. Slate is `#1f242b`; the one accent is `brand-accent` (`#ef4444`).
   - Use tokens, never raw hex.
   - In the workspace, red is a signal only (overdue, urgent). Primary buttons there are the default near-black `Button`.
   - On brand surfaces, red is the one primary action.
3. **Surfaces:** the page is `bg-background`; cards, the top bar and menus are `bg-card`. Hover and inset blocks use `bg-muted`. Never put white on white. Cards use a ring, not a shadow.
4. **Statuses** use `StatusBadge` with a role. Never pick a new colour.
5. **Type:**
   - Montserrat (`font-heading`) for titles and large numbers, Inter for the rest.
   - Body `text-sm`, captions `text-xs`.
   - Page titles go through `PageHeader`.
6. **Layout:**
   - Workspace pages fill the width beside the sidebar. No `max-w-*` on a page root.
   - 4px grid with `gap`: `gap-2` by default, `gap-4` for card grids, `gap-6` between sections.
7. **Icons:** Lucide, 16px. Icon-only buttons need an `aria-label`. Nav icons are named in manifests (`NAV_ICONS`).
8. **Every feature includes:**
   - an `EmptyState`;
   - a skeleton shaped like the content;
   - pending, success and failure feedback (`useActionForm` / `useAction`);
   - a layout that works at 390px.
9. **Copy:**
   - Sentence case, plain words, verb-first buttons, no exclamation marks.
   - Pending labels use a real ellipsis ("Saving…").
   - Errors say what happened, then what to do.
   - Write EMLYNK in capitals.
10. **Dates and times:** show them in the **organization's** time zone and locale (`ctx.org.timeZone`, `ctx.org.locale`), 24-hour.
11. **Don't add:**
    - solid red delete buttons (`destructive` is a tint);
    - a theme switch;
    - gradients or decorative animation;
    - analytics on candidate-facing pages.
