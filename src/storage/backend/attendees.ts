import type { ISortCriterion } from "survey-core";
import { toSqlQuery, type ISqlQuery } from "survey-core/query";
import {
  ATTENDEE_COLUMNS,
  ATTENDEE_QUERY_OPTIONS,
  attendeeFromRow,
  attendeeToRow,
  type Attendee,
  type AttendeeField,
} from "@/schemas";
import type { SQLInputValue } from "node:sqlite";
import type { DemoStore } from "./sqlite";

/**
 * The Event Desk's attendees, read and written for one visitor. The only code
 * that touches the `attendees` table besides the template copy in `sqlite.ts`.
 *
 * **No SQL is built from request text.** A read's filter, sort and page go through
 * `toSqlQuery` with `ATTENDEE_QUERY_OPTIONS`, the field allowlist, and come back
 * as a `WHERE`, an `ORDER BY` and a range over known columns plus bound
 * parameters. Writes name their columns from `ATTENDEE_COLUMNS`, never from the
 * body. The visitor's uid is always the first parameter.
 */

/** What the matrix asks for: survey-core's `IDataSourceReadRequest`. */
export interface AttendeeReadRequest {
  skip: number;
  take: number;
  filter: string;
  sort: ISortCriterion[];
}

/** The query `toSqlQuery` built for a read, as the page's "Show the query" strip shows it. */
export type SqlTrace = ISqlQuery;

/** A filter or sort `toSqlQuery` refused: an unknown field or text that does not parse. The route answers 400. */
export class AttendeeQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AttendeeQueryError";
  }
}

export interface AttendeeSummary {
  confirmed: number;
  invited: number;
  waitlist: number;
  declined: number;
  confirmedWithoutTable: number;
  /** Confirmed guests per stored diet (`none` for none stored), most first. */
  diets: { diet: string; count: number }[];
}

const COLUMN_LIST = Object.values(ATTENDEE_COLUMNS).join(", ");

function buildQuery(request: Partial<AttendeeReadRequest>): ISqlQuery {
  try {
    return toSqlQuery(request, ATTENDEE_QUERY_OPTIONS);
  } catch (failure) {
    throw new AttendeeQueryError((failure as Error).message);
  }
}

function whereClause(query: ISqlQuery): string {
  return `WHERE uid = ?${query.where ? ` AND (${query.where})` : ""}`;
}

/** One page of the visitor's attendees, the total that match, and the query that ran. */
export function readAttendees(
  store: DemoStore,
  uid: string,
  request: AttendeeReadRequest,
): { records: Attendee[]; total: number; query: SqlTrace } {
  const query = buildQuery(request);
  const where = whereClause(query);
  const params = [uid, ...query.params] as SQLInputValue[];
  const orderBy = `ORDER BY ${query.orderBy ? `${query.orderBy}, position` : "position"}`;
  const range = query.range ? ` ${query.range}` : "";
  const rows = store.db
    .prepare(`SELECT ${COLUMN_LIST} FROM attendees ${where} ${orderBy}${range}`)
    .all(...params) as Record<string, unknown>[];
  const { total } = store.db.prepare(`SELECT COUNT(*) AS total FROM attendees ${where}`).get(...params) as {
    total: number;
  };
  return { records: rows.map(attendeeFromRow), total: Number(total), query };
}

/** How many of the visitor's attendees match `filter`: the same `WHERE` as a read. */
export function countAttendees(store: DemoStore, uid: string, filter: string): number {
  const query = buildQuery({ filter });
  const { total } = store.db
    .prepare(`SELECT COUNT(*) AS total FROM attendees ${whereClause(query)}`)
    .get(uid, ...(query.params as SQLInputValue[])) as { total: number };
  return Number(total);
}

/**
 * Store a new attendee at the end of source order and return it with its id:
 * `ATT-` and one more than the highest number this visitor has now. Deleting
 * the highest id and adding again reuses it. survey-core's `insertIndex`
 * is a position in the filtered, sorted view, so it is not where the row is kept.
 * Inside `store.write` only.
 */
export function insertAttendee(store: DemoStore, uid: string, record: Omit<Attendee, "id">): Attendee {
  const { next, position } = store.db
    .prepare(
      `SELECT COALESCE(MAX(CAST(substr(id, 5) AS INTEGER)), 0) + 1 AS next,
              COALESCE(MAX(position), -1) + 1 AS position
       FROM attendees WHERE uid = ?`,
    )
    .get(uid) as { next: number; position: number };
  const attendee: Attendee = {
    name: record.name,
    company: record.company ?? null,
    email: record.email ?? null,
    ticket: record.ticket,
    rsvp: record.rsvp,
    diet: record.diet ?? null,
    table: record.table ?? null,
    checkedIn: record.checkedIn ?? false,
    registeredOn: record.registeredOn ?? null,
    id: `ATT-${String(next).padStart(4, "0")}`,
  };
  const row = attendeeToRow(attendee);
  const columns = [...Object.keys(row), "uid", "position"];
  store.db
    .prepare(`INSERT INTO attendees (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`)
    .run(...(Object.values(row) as SQLInputValue[]), uid, position);
  return attendee;
}

/**
 * Write only `changedFields` of `record` onto the stored row. `false` when the
 * visitor has no attendee with that id. `id` is never one of them.
 * Inside `store.write` only.
 */
export function updateAttendee(
  store: DemoStore,
  uid: string,
  id: string,
  record: Partial<Attendee>,
  changedFields: readonly AttendeeField[],
): boolean {
  const fields = changedFields.filter((field) => field !== "id");
  if (fields.some((field) => !Object.prototype.hasOwnProperty.call(ATTENDEE_COLUMNS, field))) {
    throw new Error("Only attendee fields are written.");
  }
  if (fields.length === 0) {
    return store.db.prepare("SELECT 1 FROM attendees WHERE uid = ? AND id = ?").get(uid, id) !== undefined;
  }
  const values = fields.map((field) => {
    const value = record[field];
    if (field === "checkedIn") return value ? 1 : 0;
    return (value ?? null) as SQLInputValue;
  });
  const assignments = fields.map((field) => `${ATTENDEE_COLUMNS[field]} = ?`).join(", ");
  const { changes } = store.db
    .prepare(`UPDATE attendees SET ${assignments} WHERE uid = ? AND id = ?`)
    .run(...values, uid, id);
  return Number(changes) > 0;
}

/** Delete one attendee; an unknown id deletes nothing. Inside `store.write` only. */
export function removeAttendee(store: DemoStore, uid: string, id: string): void {
  store.db.prepare("DELETE FROM attendees WHERE uid = ? AND id = ?").run(uid, id);
}

/** The Review page's numbers from the database. */
export function attendeeSummary(store: DemoStore, uid: string): AttendeeSummary {
  const counts = store.db
    .prepare(
      `SELECT
         SUM(rsvp = 'confirmed') AS confirmed,
         SUM(rsvp = 'invited') AS invited,
         SUM(rsvp = 'waitlist') AS waitlist,
         SUM(rsvp = 'declined') AS declined,
         SUM(rsvp = 'confirmed' AND table_no IS NULL) AS confirmedWithoutTable
       FROM attendees WHERE uid = ?`,
    )
    .get(uid) as Record<string, number | null>;
  const diets = store.db
    .prepare(
      `SELECT COALESCE(diet, 'none') AS diet, COUNT(*) AS count
       FROM attendees WHERE uid = ? AND rsvp = 'confirmed'
       GROUP BY COALESCE(diet, 'none')
       ORDER BY count DESC, diet ASC`,
    )
    .all(uid) as { diet: string; count: number }[];
  const n = (key: string) => Number(counts[key] ?? 0);
  return {
    confirmed: n("confirmed"),
    invited: n("invited"),
    waitlist: n("waitlist"),
    declined: n("declined"),
    confirmedWithoutTable: n("confirmedWithoutTable"),
    diets: diets.map((row) => ({ diet: row.diet, count: Number(row.count) })),
  };
}
