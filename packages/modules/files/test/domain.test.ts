import { describe, expect, it } from "vitest";
import { acceptAttribute, canonicalMime, kindForFile, matchesSignature, objectPath, safeFileName, uploadProblem } from "../src/domain";

const bytes = (...b: number[]) => new Uint8Array(b);

describe("file kinds", () => {
  it("decides the kind by extension, case-insensitively", () => {
    expect(kindForFile("Report.PDF")?.id).toBe("pdf");
    expect(kindForFile("notes.md")?.id).toBe("text");
    expect(kindForFile("page.html")).toBeUndefined();
    expect(kindForFile("logo.svg")).toBeUndefined();
  });

  it("stores a canonical MIME type", () => {
    expect(canonicalMime("a.docx")).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(canonicalMime("main.py")).toBe("text/plain");
  });

  it("builds the accept attribute from allowed kinds", () => {
    expect(acceptAttribute(["pdf", "png"])).toBe(".pdf,.png");
    expect(acceptAttribute([])).toContain(".docx");
  });
});

describe("signatures", () => {
  it("accepts real headers and refuses disguised files", () => {
    expect(matchesSignature(kindForFile("a.pdf")!, bytes(0x25, 0x50, 0x44, 0x46, 0x2d))).toBe(true);
    expect(matchesSignature(kindForFile("a.pdf")!, bytes(0x50, 0x4b, 0x03, 0x04))).toBe(false);
    expect(matchesSignature(kindForFile("a.txt")!, bytes(0x68, 0x00, 0x69))).toBe(false);
    expect(matchesSignature(kindForFile("a.webp")!, bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50))).toBe(true);
  });
});

describe("upload rules", () => {
  const policy = { allowedKinds: ["pdf"], maxBytes: 1024 * 1024 };

  it("refuses kinds the policy doesn't allow", () => {
    expect(uploadProblem({ fileName: "a.png", sizeBytes: 10 }, policy)).toMatch(/isn't accepted/);
  });

  it("refuses files over the limit", () => {
    expect(uploadProblem({ fileName: "a.pdf", sizeBytes: 2 * 1024 * 1024 }, policy)).toMatch(/1\.0 MB or smaller/);
  });

  it("allows a file that fits", () => {
    expect(uploadProblem({ fileName: "a.pdf", sizeBytes: 1000 }, policy)).toBeNull();
  });
});

describe("storage paths", () => {
  const orgId = "0b9a3a9e-2c3f-4f0e-9a51-6f7a3c1d2e4f";

  it("lays files out by org and module", () => {
    expect(objectPath({ orgId, module: "assessments", scope: ["materials"], uniqueId: "u1", fileName: "Brief v2.pdf" })).toBe(
      `org/${orgId}/assessments/materials/u1-Brief_v2.pdf`,
    );
  });

  it("refuses segments that could escape their scope", () => {
    expect(() => objectPath({ orgId, module: "assessments", scope: [".."], uniqueId: "u", fileName: "a.pdf" })).toThrow();
    expect(() => objectPath({ orgId: "../x", module: "assessments", scope: [], uniqueId: "u", fileName: "a.pdf" })).toThrow();
  });

  it("keeps names readable but safe", () => {
    expect(safeFileName("../../etc/passwd")).toBe("passwd");
    expect(safeFileName("résumé (final).pdf")).toBe("resume_final_.pdf");
  });
});
