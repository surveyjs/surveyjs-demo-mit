import { test, expect, type APIRequestContext } from "@playwright/test";
import { eventDeskJson } from "../src/schemas";
import { attendeeSeed } from "../src/schemas/data/event-desk-attendees-seed";
import { openDatabase, SCHEMA_VERSION, type DemoStore } from "../src/storage/backend/sqlite";
import { startSession } from "./session";

/**
 * The Event Desk's attendee routes through the API, with SQL underneath where a
 * response alone cannot prove what was stored.
 */

const BASE = "/api/event-desk/attendees";

const NEEDS_A_TABLE = "{rsvp} = 'confirmed' and {table} empty";

const NEW_ATTENDEE = {
  name: "New attendee",
  company: null,
  email: null,
  ticket: "general",
  rsvp: "invited",
  diet: null,
  table: null,
  checkedIn: false,
  registeredOn: "2026-12-15",
};

function withDatabase<T>(read: (store: DemoStore) => T): T {
  const store = openDatabase(process.env.DATABASE_PATH!, SCHEMA_VERSION);
  try {
    return read(store);
  } finally {
    store.close();
  }
}

async function visitorOf(request: APIRequestContext): Promise<string | undefined> {
  const { cookies } = await request.storageState();
  return cookies.find((cookie) => cookie.name === "demo_uid")?.value;
}

function hasVisitorRow(uid: string): boolean {
  return withDatabase((store) => store.visitorExists(uid));
}

async function read(request: APIRequestContext, body: Record<string, unknown>) {
  return request.post(`${BASE}/read`, { data: { skip: 0, take: 25, filter: "", sort: [], ...body } });
}

async function attendee(request: APIRequestContext, id: string) {
  const response = await read(request, { take: 0, filter: `{id} = '${id}'` });
  expect(response.status()).toBe(200);
  const { records } = await response.json();
  return records[0];
}

test("an anonymous visitor reads the template, page by page", async ({ request }) => {
  const first = await read(request, {});
  expect(first.status()).toBe(200);
  const body = await first.json();
  expect(body.records).toHaveLength(25);
  expect(body.records[0]).toEqual(attendeeSeed[0]);
  expect(body.total).toBe(2000);
  expect(body.query.range).toBe("LIMIT 25");

  const second = await (await read(request, { skip: 25 })).json();
  expect(second.records[0].id).toBe(attendeeSeed[25].id);
  expect(second.query.range).toBe("LIMIT 25 OFFSET 25");
});

test("a preset is answered with its SQL", async ({ request }) => {
  const body = await (await read(request, { filter: NEEDS_A_TABLE })).json();
  expect(body.query.where).toContain("table_no IS NULL");
  expect(body.query.params).toContain("confirmed");
  expect(body.total).toBe(attendeeSeed.filter((a) => a.rsvp === "confirmed" && a.table === null).length);

  const count = await request.post(`${BASE}/count`, { data: { filter: NEEDS_A_TABLE } });
  expect(count.status()).toBe(200);
  expect(await count.json()).toEqual({ count: body.total });
});

test("a bad filter is a 400 with the reason", async ({ request }) => {
  const unknown = await read(request, { filter: "{salary} > 5" });
  expect(unknown.status()).toBe(400);
  expect((await unknown.json()).error).toContain("salary");

  const injected = await request.post(`${BASE}/count`, { data: { filter: "{name} = 'x'; DROP TABLE attendees" } });
  expect(injected.status()).toBe(400);
  expect((await injected.json()).error).toContain("does not parse");

  for (const body of [{ skip: -1 }, { take: "25" }, { sort: "name" }, { filter: 5 }]) {
    expect((await read(request, body)).status(), JSON.stringify(body)).toBe(400);
  }
  const notJson = await request.post(`${BASE}/read`, { data: "nope", headers: { "content-type": "text/plain" } });
  expect(notJson.status()).toBe(400);
});

test("writes need a cookie", async ({ request }) => {
  expect((await request.post(BASE, { data: { record: NEW_ATTENDEE } })).status()).toBe(403);
  expect((await request.patch(`${BASE}/ATT-0001`, { data: { record: { table: 1 }, changedFields: ["table"] } })).status()).toBe(403);
  expect((await request.delete(`${BASE}/ATT-0001`)).status()).toBe(403);
});

test("edit, add and delete persist for this visitor only", async ({ request, playwright, baseURL }) => {
  await startSession(request);

  const patched = await request.patch(`${BASE}/ATT-0001`, {
    data: { record: { ...attendeeSeed[0], table: 7 }, changedFields: ["table"] },
  });
  expect(patched.status()).toBe(204);
  expect(await attendee(request, "ATT-0001")).toEqual({ ...attendeeSeed[0], table: 7 });

  const added = await request.post(BASE, { data: { record: NEW_ATTENDEE } });
  expect(added.status()).toBe(201);
  const { record } = await added.json();
  expect(record).toEqual({ ...NEW_ATTENDEE, id: "ATT-2001" });
  expect(await attendee(request, "ATT-2001")).toEqual(record);

  expect((await request.delete(`${BASE}/ATT-2001`)).status()).toBe(204);
  expect(await attendee(request, "ATT-2001")).toBeUndefined();
  // Deleting what is not there is not an error.
  expect((await request.delete(`${BASE}/ATT-2001`)).status()).toBe(204);

  const stranger = await playwright.request.newContext({ baseURL });
  try {
    expect(await attendee(stranger, "ATT-0001")).toEqual(attendeeSeed[0]);
  } finally {
    await stranger.dispose();
  }
});

test("a refused write stores nothing", async ({ request }) => {
  await startSession(request);
  const uid = (await visitorOf(request))!;
  expect(hasVisitorRow(uid)).toBe(false);

  const refused = await request.patch(`${BASE}/ATT-0001`, {
    data: { record: { ...attendeeSeed[0], ticket: "platinum" }, changedFields: ["ticket"] },
  });
  expect(refused.status()).toBe(422);
  const body = await refused.json();
  expect(body).toMatchObject({ check: "response", count: 1, first: { path: "attendees[0].ticket" } });
  expect(body.error).toMatch(/^Not stored: /);
  expect(hasVisitorRow(uid)).toBe(false);
  expect(await attendee(request, "ATT-0001")).toEqual(attendeeSeed[0]);

  const insert = await request.post(BASE, { data: { record: { ...NEW_ATTENDEE, name: "" } } });
  expect(insert.status()).toBe(422);
  expect((await insert.json()).first.path).toBe("attendees[0].name");
  expect(hasVisitorRow(uid)).toBe(false);

  const id = await request.patch(`${BASE}/ATT-0001`, { data: { record: { id: "ATT-0002" }, changedFields: ["id"] } });
  expect(id.status()).toBe(422);

  const malformed = await request.patch(`${BASE}/ATT-0001`, { data: { record: { table: 1 }, changedFields: "table" } });
  expect(malformed.status()).toBe(400);
  expect(hasVisitorRow(uid)).toBe(false);
});

test("a diet the visitor added on /configure can be stored, through their own definition", async ({ request }) => {
  await startSession(request);
  const json = structuredClone(eventDeskJson) as { pages: { elements: { name: string; columns?: { name: string; choices?: unknown[] }[] }[] }[] };
  const matrix = json.pages.flatMap((page) => page.elements).find((element) => element.name === "attendees")!;
  const diet = matrix.columns!.find((column) => column.name === "diet")!;

  const before = await request.patch(`${BASE}/ATT-0001`, {
    data: { record: { ...attendeeSeed[0], diet: "pescatarian" }, changedFields: ["diet"] },
  });
  expect(before.status()).toBe(422);

  diet.choices = [...diet.choices!, { value: "pescatarian", text: "Pescatarian" }];
  const saved = await request.put("/api/storage/definitions/event-desk", { data: { json } });
  expect(saved.status()).toBeLessThan(300);

  const after = await request.patch(`${BASE}/ATT-0001`, {
    data: { record: { ...attendeeSeed[0], diet: "pescatarian" }, changedFields: ["diet"] },
  });
  expect(after.status()).toBe(204);
  expect(await attendee(request, "ATT-0001")).toEqual({ ...attendeeSeed[0], diet: "pescatarian" });
});

test("an edit to a deleted row is a 404", async ({ request }) => {
  await startSession(request);
  expect((await request.delete(`${BASE}/ATT-0003`)).status()).toBe(204);
  const edit = await request.patch(`${BASE}/ATT-0003`, {
    data: { record: { ...attendeeSeed[2], table: 3 }, changedFields: ["table"] },
  });
  expect(edit.status()).toBe(404);
  expect((await edit.json()).error).toBeTruthy();
  expect(await attendee(request, "ATT-0003")).toBeUndefined();
});

test("the summary follows the visitor's edits", async ({ request }) => {
  const before = await request.get(`${BASE}/summary`);
  expect(before.status()).toBe(200);
  const { summary } = await before.json();
  const unseated = attendeeSeed.filter((a) => a.rsvp === "confirmed" && a.table === null);
  expect(summary.confirmedWithoutTable).toBe(unseated.length);

  await startSession(request);
  await request.patch(`${BASE}/${unseated[0].id}`, {
    data: { record: { ...unseated[0], table: 5 }, changedFields: ["table"] },
  });
  const after = (await (await request.get(`${BASE}/summary`)).json()).summary;
  expect(after.confirmedWithoutTable).toBe(unseated.length - 1);
  expect(after.confirmed).toBe(summary.confirmed);
});
