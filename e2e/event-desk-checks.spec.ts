import { test, expect } from "@playwright/test";
import { toSqlQuery } from "survey-core/query";
import { ATTENDEE_QUERY_OPTIONS, eventDeskJson, eventDeskSessions, type SurveyJSON } from "../src/schemas";
import { attendeeSeed } from "../src/schemas/data/event-desk-attendees-seed";
import { checkAttendeeWrite } from "../src/lib/checks/check-attendee";
import { checkResponse } from "../src/lib/checks/check-response";
import { lintSurveyJson } from "../src/lib/lint/lint-survey";

/**
 * The Event Desk's definition and the check every attendee write runs, with no
 * server and no browser.
 */

type Element = Record<string, unknown> & { name?: string; elements?: Element[] };

function findElement(json: SurveyJSON, name: string): Element {
  const walk = (elements: Element[] | undefined): Element | undefined => {
    for (const element of elements ?? []) {
      if (element.name === name) return element;
      const nested = walk(element.elements) ?? walk(element.templateElements as Element[] | undefined);
      if (nested) return nested;
    }
    return undefined;
  };
  for (const page of (json.pages as Element[]) ?? []) {
    const found = walk(page.elements);
    if (found) return found;
  }
  throw new Error(`No element named ${name}`);
}

const seeded = attendeeSeed[0];
const edit = { ...seeded, table: 12 };

test("the definition lints clean", () => {
  const verdict = lintSurveyJson(eventDeskJson);
  expect(verdict.findings).toEqual([]);
});

test("a new row's defaults make a record the filters agree on", () => {
  // survey-core inserts a row as soon as it is added: the defaults alone are the record.
  const columns = findElement(eventDeskJson, "attendees").columns as Element[];
  const defaults = Object.fromEntries(columns.map((column) => [column.name, column.defaultValue]));
  expect(defaults).toMatchObject({ name: "New attendee", ticket: "general", rsvp: "invited", checkedIn: false });
  // Stored NULL, a diet would count as "None" in Review but not match the Diet chip's None.
  expect(defaults.diet).toBe("none");
});

test("every preset converts to SQL", () => {
  const filter = findElement(eventDeskJson, "attendeeFilter");
  const presets = filter.presets as { title: string; expression: string }[];
  expect(presets.map((p) => p.title)).toEqual(["Not confirmed", "Needs a table", "Speakers"]);
  for (const { expression } of presets) {
    expect(() => toSqlQuery({ filter: expression }, ATTENDEE_QUERY_OPTIONS), expression).not.toThrow();
  }
});

test("a valid edit passes", () => {
  expect(checkAttendeeWrite(eventDeskJson, edit, ["table"])).toEqual({ ok: true, count: 0 });
  const { id: _id, ...fresh } = seeded;
  expect(checkAttendeeWrite(eventDeskJson, fresh, Object.keys(fresh))).toEqual({ ok: true, count: 0 });
});

test("a value the column does not offer is refused at its cell", () => {
  const result = checkAttendeeWrite(eventDeskJson, { ...seeded, ticket: "platinum" }, ["ticket"]);
  expect(result.ok).toBe(false);
  expect(result.first?.path).toBe("attendees[0].ticket");
  // A field that was not written is not judged, even when its stored value is odd.
  expect(checkAttendeeWrite(eventDeskJson, { ...seeded, ticket: "platinum" }, ["table"]).ok).toBe(true);
  const table = checkAttendeeWrite(eventDeskJson, { ...seeded, table: 41 }, ["table"]);
  expect(table.first?.path).toBe("attendees[0].table");
});

test("a table is a whole number from 1 to 40, refused at its cell otherwise", () => {
  for (const table of [0, 41, 2.5, "abc", "7"]) {
    const result = checkAttendeeWrite(eventDeskJson, { ...seeded, table }, ["table"]);
    expect(result.ok, String(table)).toBe(false);
    expect(result.first?.path).toBe("attendees[0].table");
  }
  for (const table of [1, 40, null]) {
    expect(checkAttendeeWrite(eventDeskJson, { ...seeded, table }, ["table"]).ok, String(table)).toBe(true);
  }
});

test("the attendees matrix and the sessions list are laid out for the page", () => {
  const matrix = findElement(eventDeskJson, "attendees");
  expect(matrix.pageSize).toBe(10);
  const columns = new Map((matrix.columns as Element[]).map((column) => [column.name as string, column]));
  for (const name of ["ticket", "rsvp", "diet"]) expect(columns.get(name)?.allowClear, name).toBe(false);
  expect(columns.get("table")).toMatchObject({ cellType: "text", inputType: "number", min: 1, max: 40 });
  expect(columns.get("checkedIn")).toMatchObject({ cellType: "boolean", renderAs: "checkbox" });
  const filter = findElement(eventDeskJson, "attendeeFilter");
  const table = (filter.fields as Element[]).find((field) => field.name === "table");
  expect(table?.operators).toEqual(["equal"]);
  expect(findElement(eventDeskJson, "sessions").panelsState).toBe("collapsed");
});

test("a choice the visitor added is accepted", () => {
  const json = structuredClone(eventDeskJson);
  const matrix = findElement(json, "attendees");
  const diet = (matrix.columns as Element[]).find((column) => column.name === "diet")!;
  (diet.choices as unknown[]).push({ value: "pescatarian", text: "Pescatarian" });
  expect(checkAttendeeWrite(eventDeskJson, { ...seeded, diet: "pescatarian" }, ["diet"]).ok).toBe(false);
  expect(checkAttendeeWrite(json, { ...seeded, diet: "pescatarian" }, ["diet"])).toEqual({ ok: true, count: 0 });
});

test("id, an unknown field and an empty name are refused", () => {
  const id = checkAttendeeWrite(eventDeskJson, { ...seeded, id: "ATT-9999" }, ["id"]);
  expect(id.first?.path).toBe("attendees[0].id");
  const unknown = checkAttendeeWrite(eventDeskJson, { ...seeded, salary: 5 }, ["salary"]);
  expect(unknown.first?.path).toBe("attendees[0].salary");
  const empty = checkAttendeeWrite(eventDeskJson, { ...seeded, name: "" }, ["name"]);
  expect(empty.ok).toBe(false);
  expect(empty.first).toMatchObject({ path: "attendees[0].name", message: "Response required." });
});

test("a field the table stores as NOT NULL may not be emptied", () => {
  for (const field of ["ticket", "rsvp"]) {
    const result = checkAttendeeWrite(eventDeskJson, { ...seeded, [field]: null }, [field]);
    expect(result.first, field).toMatchObject({ path: `attendees[0].${field}`, message: "Response required." });
  }
  // A new record that leaves one out is refused the same way.
  const { id: _id, ticket: _ticket, ...noTicket } = seeded;
  expect(checkAttendeeWrite(eventDeskJson, noTicket, [...Object.keys(noTicket), "ticket"]).first?.path).toBe(
    "attendees[0].ticket",
  );
  expect(checkAttendeeWrite(eventDeskJson, { ...seeded, diet: null }, ["diet"]).ok).toBe(true);
});

test("a column the visitor removed refuses its field", () => {
  const json = structuredClone(eventDeskJson);
  const matrix = findElement(json, "attendees");
  matrix.columns = (matrix.columns as Element[]).filter((column) => column.name !== "diet");
  const result = checkAttendeeWrite(json, { ...seeded, diet: "vegan" }, ["diet"]);
  expect(result.ok).toBe(false);
  expect(result.first?.path).toBe("attendees[0].diet");
  expect(result.first?.message).toContain("is not a column of this form");
  expect(checkAttendeeWrite(json, edit, ["table"]).ok).toBe(true);
});

test("the sessions seed fits the definition", async () => {
  expect(await checkResponse(eventDeskJson, eventDeskSessions)).toEqual({ ok: true, count: 0 });
  const sessions = eventDeskSessions.sessions as { room?: string; day: string }[];
  expect(sessions).toHaveLength(30);
  expect(sessions.filter((s) => !s.room).length).toBeGreaterThanOrEqual(4);
  expect(sessions.filter((s) => s.day === "day2").length).toBeGreaterThanOrEqual(8);
});
