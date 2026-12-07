"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Field, SubmitButton, useAction, useActionForm } from "@emlynk/ui/forms";
import { Button } from "@emlynk/ui/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@emlynk/ui/ui/card";
import { Checkbox } from "@emlynk/ui/ui/checkbox";
import { Input } from "@emlynk/ui/ui/input";
import { Textarea } from "@emlynk/ui/ui/textarea";
import { withImplied } from "../domain";
import { deleteRoleAction, saveRoleAction } from "./actions";

type PermissionOption = { key: string; label: string; description: string; implies: string[]; allowed: boolean };
type Group = { module: string; permissions: PermissionOption[] };

export function RoleEditor({
  org,
  role,
  groups,
}: {
  org: string;
  role: { id: string; name: string; description: string; permissions: string[] } | null;
  groups: Group[];
}) {
  const router = useRouter();
  const catalogue = useMemo(() => groups.flatMap((g) => g.permissions), [groups]);
  const [chosen, setChosen] = useState(() => new Set(role?.permissions ?? []));
  // What ticking a box also switches on ("manage" includes "view"), shown as locked ticks.
  const implied = useMemo(() => {
    const all = new Set(withImplied(catalogue, chosen));
    for (const p of chosen) all.delete(p);
    return all;
  }, [catalogue, chosen]);

  const form = useActionForm(saveRoleAction, org, {
    success: role ? "Role saved" : "Role created",
    onSuccess: () => router.push(`/${org}/roles`),
  });
  const remove = useAction(deleteRoleAction, org);

  function toggle(key: string, on: boolean) {
    setChosen((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  return (
    <form action={form.submit} className="grid gap-6">
      {role && <input type="hidden" name="id" value={role.id} />}
      {[...chosen].map((p) => (
        <input key={p} type="hidden" name="permissions" value={p} />
      ))}
      <Card>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="Name" name="name" errors={form.fieldErrors}>
            <Input id="name" name="name" defaultValue={role?.name} required maxLength={60} placeholder="e.g. Recruiter" />
          </Field>
          <Field label="Description" name="description" errors={form.fieldErrors} hint="Who this role is for, in a sentence.">
            <Textarea id="description" name="description" defaultValue={role?.description} maxLength={500} rows={2} />
          </Field>
        </CardContent>
      </Card>

      {groups.map((g) => (
        <Card key={g.module}>
          <CardHeader>
            <CardTitle>{g.module}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {g.permissions.map((p) => {
              const isImplied = implied.has(p.key);
              const checked = chosen.has(p.key) || isImplied;
              return (
                <label key={p.key} className="flex items-start gap-3 rounded-lg p-2 hover:bg-muted has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
                  <Checkbox
                    checked={checked}
                    disabled={!p.allowed || isImplied}
                    onCheckedChange={(v) => toggle(p.key, v === true)}
                    aria-describedby={`${p.key}-desc`}
                    className="mt-0.5"
                  />
                  <span className="grid gap-0.5">
                    <span className="text-sm font-medium">{p.label}</span>
                    <span id={`${p.key}-desc`} className="text-xs text-muted-foreground">
                      {p.description}
                      {isImplied && " Included by another permission you ticked."}
                      {!p.allowed && " You don't have this permission, so you can't give it."}
                    </span>
                  </span>
                </label>
              );
            })}
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardHeader>
          <CardDescription>People with this role see changes the next time they open a page.</CardDescription>
          <CardTitle className="sr-only">Save</CardTitle>
        </CardHeader>
        <CardFooter className="flex flex-wrap justify-between gap-2">
          <SubmitButton pending={form.pending} pendingLabel="Saving…">
            {role ? "Save role" : "Create role"}
          </SubmitButton>
          {role && (
            <Button
              type="button"
              variant="destructive"
              disabled={remove.pending}
              onClick={() => {
                if (confirm(`Delete the ${role.name} role? People who have it must be given another role first.`)) {
                  remove.run({ id: role.id }, { success: "Role deleted", onSuccess: () => router.push(`/${org}/roles`) });
                }
              }}
            >
              {remove.pending ? "Deleting…" : "Delete role"}
            </Button>
          )}
        </CardFooter>
      </Card>
    </form>
  );
}
