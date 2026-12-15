import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, expect } from "@playwright/test";
import * as schemas from "../src/schemas";
import { type Attendee } from "../src/schemas";
import { attendeeSeed, generateAttendeeSeed } from "../src/schemas/data/event-desk-attendees-seed";
import {
  AttendeeQueryError,
  attendeeSummary,
  countAttendees,
  insertAttendee,
  readAttendees,
  removeAttendee,
  updateAttendee,
} from "../src/storage/backend/attendees";
import { openDatabase, SCHEMA_VERSION, TEMPLATE_UID, type DemoStore } from "../src/storage/backend/sqlite";

/**
 * The Event Desk's attendees table with no server and no browser: the seed, the
 * table under the template visitor, and the first-write copy. Each test opens a
 * temp file of its own, as `storage-backend.spec.ts` does.
 */

function tempDatabase(): string {
  return path.join(os.tmpdir(), `sjs-demo-attendees-${randomUUID()}.db`);
}

function removeDatabase(file: string): void {
  for (const suffix of ["", "-wal", "-shm"]) rmSync(`${file}${suffix}`, { force: true });
}

function withStore(run: (store: DemoStore) => void): void {
  const file = tempDatabase();
  const store = openDatabase(file, 3);
  try {
    run(store);
  } finally {
    store.close();
    removeDatabase(file);
  }
}

function attendeeCount(store: DemoStore, uid: string): number {
  return (store.db.prepare("SELECT COUNT(*) AS n FROM attendees WHERE uid = ?").get(uid) as { n: number }).n;
}

const TICKETS = ["general", "vip", "speaker", "sponsor", "student"];
const RSVPS = ["invited", "confirmed", "declined", "waitlist"];
const DIETS = ["none", "vegetarian", "vegan", "gluten-free", "halal", "kosher"];

test("the seed is deterministic and shaped for the presets", () => {
  expect(attendeeSeed.length).toBe(2000);
  expect(attendeeSeed[0].id).toBe("ATT-0001");
  expect(attendeeSeed[1999].id).toBe("ATT-2000");
  expect(new Set(attendeeSeed.map((a) => a.id)).size).toBe(2000);
  expect(attendeeSeed.filter((a) => a.ticket === "speaker")).toHaveLength(40);

  const share = (rsvp: string) => (100 * attendeeSeed.filter((a) => a.rsvp === rsvp).length) / attendeeSeed.length;
  for (const [rsvp, expected] of [["confirmed", 70], ["invited", 15], ["waitlist", 8], ["declined", 7]] as const) {
    expect(Math.abs(share(rsvp) - expected), rsvp).toBeLessThanOrEqual(2);
  }
  const confirmed = attendeeSeed.filter((a) => a.rsvp === "confirmed");
  const unseated = confirmed.filter((a) => a.table === null).length / confirmed.length;
  expect(unseated).toBeGreaterThanOrEqual(0.15);
  expect(unseated).toBeLessThanOrEqual(0.25);

  for (const a of attendeeSeed) {
    expect(TICKETS, a.id).toContain(a.ticket);
    expect(RSVPS, a.id).toContain(a.rsvp);
    expect(a.diet === null || DIETS.includes(a.diet), a.id).toBe(true);
    expect(a.table === null || (Number.isInteger(a.table) && a.table >= 1 && a.table <= 40), a.id).toBe(true);
    expect(typeof a.checkedIn, a.id).toBe("boolean");
    expect(a.name.length, a.id).toBeGreaterThan(0);
  }

  // Review Focus 1 needs rows a quote or a LIKE wildcard would trip over.
  expect(attendeeSeed.some((a) => a.name.includes("O'Brien"))).toBe(true);
  expect(attendeeSeed.some((a) => a.company?.includes("%"))).toBe(true);
  expect(attendeeSeed.some((a) => a.company?.includes("_"))).toBe(true);

  expect(generateAttendeeSeed()).toEqual(attendeeSeed);
});

test("the template holds the attendees and a first write copies them", () => {
  withStore((store) => {
    expect(attendeeCount(store, TEMPLATE_UID)).toBe(2000);

    const uid = randomUUID();
    store.write(uid, () => {});
    expect(attendeeCount(store, uid)).toBe(2000);
    const order = (owner: string) =>
      (store.db.prepare("SELECT id FROM attendees WHERE uid = ? ORDER BY position").all(owner) as { id: string }[]).map(
        (row) => row.id,
      );
    expect(order(uid)).toEqual(order(TEMPLATE_UID));

    const withAttendees = store.totalBytes(uid);
    store.db.prepare("DELETE FROM attendees WHERE uid = ?").run(uid);
    expect(withAttendees - store.totalBytes(uid)).toBeGreaterThan(100_000);

    const other = randomUUID();
    store.write(other, () => {});
    store.deleteVisitor(other);
    expect(attendeeCount(store, other)).toBe(0);
  });
});

test("the seed stays out of the @/schemas barrel, which client components import", () => {
  // Re-exported there, the 2,000-row generator would ship in, and run in, every page's bundle.
  expect(Object.keys(schemas)).not.toContain("attendeeSeed");
  expect(Object.keys(schemas)).not.toContain("generateAttendeeSeed");
});

test("SCHEMA_VERSION is 3", () => {
  expect(SCHEMA_VERSION).toBe(3);
});

/* ── queries ─────────────────────────────────────────────────────────────── */

const PRESETS: { filter: string; matches: (a: Attendee) => boolean }[] = [
  { filter: "{rsvp} anyof ['invited', 'waitlist']", matches: (a) => a.rsvp === "invited" || a.rsvp === "waitlist" },
  { filter: "{rsvp} = 'confirmed' and {table} empty", matches: (a) => a.rsvp === "confirmed" && a.table === null },
  { filter: "{ticket} = 'speaker'", matches: (a) => a.ticket === "speaker" },
];

const everything = (filter: string) => ({ skip: 0, take: 0, filter, sort: [] });

test("each preset returns what the seed says", () => {
  withStore((store) => {
    for (const { filter, matches } of PRESETS) {
      const expected = attendeeSeed.filter(matches);
      const result = readAttendees(store, TEMPLATE_UID, everything(filter));
      expect(result.total, filter).toBe(expected.length);
      expect(result.records.map((a) => a.id), filter).toEqual(expected.map((a) => a.id));
      expect(countAttendees(store, TEMPLATE_UID, filter), filter).toBe(expected.length);
      expect(result.query.params.length, filter).toBeGreaterThan(0);
    }
  });
});

test("search is case-insensitive over name and company and survives quotes and wildcards", () => {
  withStore((store) => {
    const has = (text: string | null, part: string) => (text ?? "").toLowerCase().includes(part.toLowerCase());
    const cases = [
      { filter: "{name} contains 'ANN' or {company} contains 'ANN'", matches: (a: Attendee) => has(a.name, "ann") || has(a.company, "ann") },
      { filter: "{name} contains 'O\\'Brien'", matches: (a: Attendee) => has(a.name, "O'Brien") },
      { filter: "{company} contains '%'", matches: (a: Attendee) => has(a.company, "%") },
      { filter: "{company} contains '_'", matches: (a: Attendee) => has(a.company, "_") },
      { filter: "{company} contains '100%'", matches: (a: Attendee) => has(a.company, "100%") },
    ];
    for (const { filter, matches } of cases) {
      const expected = attendeeSeed.filter(matches).length;
      expect(expected, filter).toBeGreaterThan(0);
      expect(expected, filter).toBeLessThan(attendeeSeed.length);
      expect(readAttendees(store, TEMPLATE_UID, everything(filter)).total, filter).toBe(expected);
    }
  });
});

test("a two-level sort pages stably", () => {
  withStore((store) => {
    const sorted = attendeeSeed
      .map((a, position) => ({ a, position }))
      .sort((x, y) => {
        const company = (x.a.company ?? "") < (y.a.company ?? "") ? -1 : (x.a.company ?? "") > (y.a.company ?? "") ? 1 : 0;
        if (company) return company;
        const name = x.a.name < y.a.name ? 1 : x.a.name > y.a.name ? -1 : 0;
        return name || x.position - y.position;
      })
      .map(({ a }) => a.id);
    const result = readAttendees(store, TEMPLATE_UID, {
      skip: 25,
      take: 25,
      filter: "",
      sort: [
        { field: "company", direction: "asc" },
        { field: "name", direction: "desc" },
      ],
    });
    expect(result.records.map((a) => a.id)).toEqual(sorted.slice(25, 50));
    expect(result.total).toBe(2000);
  });
});

test("take 0 returns everything from skip", () => {
  withStore((store) => {
    const result = readAttendees(store, TEMPLATE_UID, { skip: 1990, take: 0, filter: "", sort: [] });
    expect(result.records.map((a) => a.id)).toEqual(attendeeSeed.slice(1990).map((a) => a.id));
    expect(result.total).toBe(2000);
    expect(result.records[0]).toEqual(attendeeSeed[1990]);
  });
});

test("an unknown field, unparseable text or an injection is refused and changes nothing", () => {
  withStore((store) => {
    for (const filter of ["{salary} > 5", "{name} =", "{name} = 'x'; DROP TABLE attendees"]) {
      expect(() => readAttendees(store, TEMPLATE_UID, everything(filter)), filter).toThrow(AttendeeQueryError);
      expect(() => countAttendees(store, TEMPLATE_UID, filter), filter).toThrow(AttendeeQueryError);
    }
    expect(() =>
      readAttendees(store, TEMPLATE_UID, { skip: 0, take: 25, filter: "", sort: [{ field: "salary", direction: "asc" }] }),
    ).toThrow(AttendeeQueryError);
    expect(attendeeCount(store, TEMPLATE_UID)).toBe(2000);
  });
});

test("writes belong to their visitor", () => {
  withStore((store) => {
    const [a, b] = [randomUUID(), randomUUID()];
    const added = store.write(a, () => {
      const record = insertAttendee(store, a, {
        name: "New attendee",
        company: null,
        email: null,
        ticket: "general",
        rsvp: "invited",
        diet: null,
        table: null,
        checkedIn: false,
        registeredOn: "2026-12-15",
      });
      expect(updateAttendee(store, a, "ATT-0001", { table: 7, name: "ignored" }, ["table"])).toBe(true);
      removeAttendee(store, a, "ATT-0002");
      return record;
    });
    expect(added.id).toBe("ATT-2001");

    const mine = readAttendees(store, a, everything(""));
    expect(mine.total).toBe(2000);
    expect(mine.records.at(-1)).toEqual(added);
    expect(mine.records.find((r) => r.id === "ATT-0001")).toEqual({ ...attendeeSeed[0], table: 7 });
    expect(mine.records.some((r) => r.id === "ATT-0002")).toBe(false);

    store.write(b, () => {});
    for (const uid of [b, TEMPLATE_UID]) {
      const theirs = readAttendees(store, uid, everything(""));
      expect(theirs.records, uid).toEqual(attendeeSeed);
    }
    expect(store.write(a, () => updateAttendee(store, a, "ATT-9999", { table: 1 }, ["table"]))).toBe(false);
  });
});

test("the summary matches the seed", () => {
  withStore((store) => {
    const count = (rsvp: string) => attendeeSeed.filter((a) => a.rsvp === rsvp).length;
    const confirmed = attendeeSeed.filter((a) => a.rsvp === "confirmed");
    const diets = new Map<string, number>();
    for (const a of confirmed) diets.set(a.diet ?? "none", (diets.get(a.diet ?? "none") ?? 0) + 1);
    const expectedDiets = [...diets]
      .map(([diet, n]) => ({ diet, count: n }))
      .sort((x, y) => y.count - x.count || (x.diet < y.diet ? -1 : 1));

    expect(attendeeSummary(store, TEMPLATE_UID)).toEqual({
      confirmed: count("confirmed"),
      invited: count("invited"),
      waitlist: count("waitlist"),
      declined: count("declined"),
      confirmedWithoutTable: confirmed.filter((a) => a.table === null).length,
      diets: expectedDiets,
    });

    const uid = randomUUID();
    store.write(uid, () =>
      insertAttendee(store, uid, {
        name: "Pat Fisher",
        company: null,
        email: null,
        ticket: "general",
        rsvp: "confirmed",
        diet: "pescatarian",
        table: null,
        checkedIn: false,
        registeredOn: null,
      }),
    );
    const after = attendeeSummary(store, uid);
    expect(after.diets).toContainEqual({ diet: "pescatarian", count: 1 });
    expect(after.confirmed).toBe(count("confirmed") + 1);
    expect(after.confirmedWithoutTable).toBe(confirmed.filter((a) => a.table === null).length + 1);
  });
});
