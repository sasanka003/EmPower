/**
 * Public contract of the files module. File rules are pure (also usable in
 * the browser and on mobile); storage access lives in @emlynk/files/system,
 * which only other modules' system code may import.
 */
export * from "./domain";
