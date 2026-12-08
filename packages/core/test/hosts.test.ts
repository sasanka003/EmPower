import { describe, expect, it } from "vitest";
import { portalOrigin, requestHost, resolveSurface, safeNext } from "../src/hosts";

const env = {
  APP_URL: "https://app.empower.example.com",
  PORTAL_HOST_SUFFIX: "careers.empower.example.com",
  PORTAL_DOMAINS: "candidate.emlynk.com=emlynk, jobs.acme.com=acme",
};

describe("resolveSurface", () => {
  it("maps custom domains and suffix hosts to portals", () => {
    expect(resolveSurface("candidate.emlynk.com", env)).toEqual({ kind: "portal", org: "emlynk" });
    expect(resolveSurface("acme.careers.empower.example.com", env)).toEqual({ kind: "portal", org: "acme" });
  });

  it("ignores ports on the host and in the configured suffix", () => {
    const local = { PORTAL_HOST_SUFFIX: "careers.localhost:3000" };
    expect(resolveSurface("acme.careers.localhost:3000", local)).toEqual({ kind: "portal", org: "acme" });
    expect(resolveSurface("acme.careers.localhost:3000", { PORTAL_HOST_SUFFIX: "careers.localhost" })).toEqual({ kind: "portal", org: "acme" });
    expect(portalOrigin("acme", { ...local, APP_URL: "http://app.localhost:3000" })).toBe("http://acme.careers.localhost:3000");
  });

  it("treats everything else as the staff app", () => {
    expect(resolveSurface("app.empower.example.com", env)).toEqual({ kind: "staff" });
    expect(resolveSurface("x.y.careers.empower.example.com", env)).toEqual({ kind: "staff" });
    expect(resolveSurface(null, env)).toEqual({ kind: "staff" });
  });
});

describe("portalOrigin", () => {
  it("prefers the custom domain", () => {
    expect(portalOrigin("emlynk", env)).toBe("https://candidate.emlynk.com");
  });

  it("falls back to the suffix host, keeping the local port", () => {
    expect(portalOrigin("globex", env)).toBe("https://globex.careers.empower.example.com");
    expect(portalOrigin("acme", { APP_URL: "http://app.localhost:3000", PORTAL_HOST_SUFFIX: "careers.localhost" })).toBe(
      "http://acme.careers.localhost:3000",
    );
  });
});

describe("safeNext", () => {
  it("only allows same-site paths", () => {
    expect(safeNext("/emlynk/team")).toBe("/emlynk/team");
    expect(safeNext("//evil.com")).toBe("/");
    expect(safeNext("https://evil.com")).toBe("/");
    expect(safeNext("/\\evil.com")).toBe("/");
  });
});

describe("requestHost", () => {
  it("prefers the first forwarded host", () => {
    expect(requestHost(new Headers({ host: "localhost:3000", "x-forwarded-host": "acme.careers.localhost:3000, proxy" }))).toBe("acme.careers.localhost:3000");
    expect(requestHost(new Headers({ host: "app.localhost:3000" }))).toBe("app.localhost:3000");
  });
});
