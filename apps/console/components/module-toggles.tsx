"use client";

import { useAction } from "@emlynk/ui/forms";
import { Switch } from "@emlynk/ui/ui/switch";
import { setModuleAction } from "@/app/actions";

type Module = { key: string; name: string; description: string; kernel: boolean; dependsOn: string[]; enabled: boolean };

export function ModuleToggles({ orgId, modules }: { orgId: string; modules: Module[] }) {
  const { run, pending } = useAction(setModuleAction, orgId);
  return (
    <ul className="divide-y">
      {modules.map((m) => (
        <li key={m.key} className="flex items-center gap-4 py-3">
          <div className="grid flex-1 gap-0.5">
            <label htmlFor={`module-${m.key}`} className="text-sm font-medium">
              {m.name}
              {m.kernel && <span className="ml-2 text-xs font-normal text-muted-foreground">Core</span>}
            </label>
            <p className="text-xs text-muted-foreground">
              {m.description}
              {m.dependsOn.length > 0 && ` Needs: ${m.dependsOn.join(", ")}.`}
            </p>
          </div>
          <Switch
            id={`module-${m.key}`}
            checked={m.enabled}
            disabled={m.kernel || pending}
            onCheckedChange={(enabled) => run({ moduleKey: m.key, enabled }, { success: `${m.name} ${enabled ? "switched on" : "switched off"}` })}
          />
        </li>
      ))}
    </ul>
  );
}
