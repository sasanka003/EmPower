import { describe, expect, it } from "vitest";
import { buildIcs, escapeIcsText, foldIcsLine, formatSlot, slotsInput, slotTimes, zonedToUtc } from "../src/domain";

describe("time zones", () => {
  it("turns wall-clock time in a zone into UTC", () => {
    expect(zonedToUtc("2026-12-09", "14:30", "Asia/Colombo").toISOString()).toBe("2026-12-09T09:00:00.000Z");
    expect(zonedToUtc("2026-07-01", "09:00", "Europe/London").toISOString()).toBe("2026-07-01T08:00:00.000Z");
    expect(zonedToUtc("2026-01-15", "09:00", "Europe/London").toISOString()).toBe("2026-01-15T09:00:00.000Z");
  });

  it("makes back-to-back slots with a gap", () => {
    const times = slotTimes({ date: "2026-12-09", start: "09:00", durationMinutes: 45, gapMinutes: 15, count: 3 }, "Asia/Colombo");
    expect(times.map((t) => t.startsAt)).toEqual(["2026-12-09T03:30:00.000Z", "2026-12-09T04:30:00.000Z", "2026-12-09T05:30:00.000Z"]);
    expect(times[0]!.endsAt).toBe("2026-12-09T04:15:00.000Z");
  });

  it("shows a slot in 24-hour time in the organization's zone", () => {
    expect(formatSlot("2026-12-09T09:00:00Z", "2026-12-09T09:45:00Z", { locale: "en-GB", timeZone: "Asia/Colombo" })).toBe("Wed, 9 Dec 2026, 14:30–15:15");
  });
});

describe("slots", () => {
  const base = { jobId: "11111111-1111-4111-8111-111111111111", date: "2026-12-09", start: "09:00", durationMinutes: 45, count: 2 };
  it("needs a place for in-person slots and an https link for online ones", () => {
    expect(slotsInput.safeParse({ ...base, mode: "in_person" }).success).toBe(false);
    expect(slotsInput.safeParse({ ...base, mode: "online", meetingUrl: "http://x.test" }).success).toBe(false);
    expect(slotsInput.parse({ ...base, mode: "online", meetingUrl: "https://meet.test/a", panel: "22222222-2222-4222-8222-222222222222" }).panel).toHaveLength(1);
  });
});

describe("calendar invitations", () => {
  it("escapes text and folds long lines", () => {
    expect(escapeIcsText("a;b,c\nd\\e")).toBe("a\\;b\\,c\\nd\\\\e");
    const folded = foldIcsLine(`DESCRIPTION:${"x".repeat(200)}`);
    expect(folded.split("\r\n ").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });

  it("writes a request with a stable uid and sequence, and a cancellation", () => {
    const event = {
      uid: "i-1@empower",
      sequence: 2,
      method: "REQUEST" as const,
      start: new Date("2026-12-09T09:00:00Z"),
      end: new Date("2026-12-09T09:45:00Z"),
      summary: "Interview: QA Engineer",
      description: "With EMLYNK",
      location: "Colombo, Sri Lanka",
      organizer: { name: "EMLYNK", email: "no-reply@empower.test" },
      attendee: { name: "Jane Perera", email: "jane@example.com" },
      now: new Date("2026-12-08T00:00:00Z"),
    };
    const ics = buildIcs(event);
    expect(ics).toContain("METHOD:REQUEST\r\n");
    expect(ics).toContain("DTSTART:20261209T090000Z\r\n");
    expect(ics).toContain("SEQUENCE:2\r\n");
    expect(ics).toContain("LOCATION:Colombo\\, Sri Lanka\r\n");
    expect(buildIcs({ ...event, method: "CANCEL", sequence: 3 })).toContain("STATUS:CANCELLED");
  });
});
