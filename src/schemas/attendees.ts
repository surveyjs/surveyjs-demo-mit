import type { ISqlQueryOptions } from "survey-core/query";

/**
 * One attendee of the Event Desk, as the `attendees` table stores it and the
 * matrix on `/event-desk` shows it. Declared here, beside the definition, so the
 * seed, the storage backend and the browser's data source share one shape.
 */
export interface Attendee {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  ticket: string;
  rsvp: string;
  diet: string | null;
  table: number | null;
  checkedIn: boolean;
  registeredOn: string | null;
}

export type AttendeeField = keyof Attendee;

/** The SQL column behind each field: the field list `toSqlQuery` gets, and the only names that ever reach SQL. */
export const ATTENDEE_COLUMNS: Readonly<Record<AttendeeField, string>> = {
  id: "id",
  name: "name",
  company: "company",
  email: "email",
  ticket: "ticket",
  rsvp: "rsvp",
  diet: "diet",
  table: "table_no",
  checkedIn: "checked_in",
  registeredOn: "registered_on",
};

/**
 * The allowlist `toSqlQuery` turns a filter, a sort and a page into SQL with. A
 * field that is not here is refused, so a filter can only ever name these columns.
 */
export const ATTENDEE_QUERY_OPTIONS: ISqlQueryOptions = {
  dialect: "sqlite",
  fields: {
    id: { type: "string", column: ATTENDEE_COLUMNS.id },
    name: { type: "string", column: ATTENDEE_COLUMNS.name },
    company: { type: "string", column: ATTENDEE_COLUMNS.company },
    email: { type: "string", column: ATTENDEE_COLUMNS.email },
    ticket: { type: "string", column: ATTENDEE_COLUMNS.ticket },
    rsvp: { type: "string", column: ATTENDEE_COLUMNS.rsvp },
    diet: { type: "string", column: ATTENDEE_COLUMNS.diet },
    table: { type: "number", column: ATTENDEE_COLUMNS.table },
    checkedIn: { type: "boolean", column: ATTENDEE_COLUMNS.checkedIn },
    registeredOn: { type: "date", column: ATTENDEE_COLUMNS.registeredOn },
  },
};

export const ATTENDEE_FIELDS = Object.keys(ATTENDEE_COLUMNS) as AttendeeField[];

export function isAttendeeField(name: string): name is AttendeeField {
  return Object.prototype.hasOwnProperty.call(ATTENDEE_COLUMNS, name);
}

/** A stored row, keyed by column, back into an attendee. */
export function attendeeFromRow(row: Record<string, unknown>): Attendee {
  const text = (value: unknown) => (value === null || value === undefined ? null : String(value));
  return {
    id: String(row.id),
    name: String(row.name),
    company: text(row.company),
    email: text(row.email),
    ticket: String(row.ticket),
    rsvp: String(row.rsvp),
    diet: text(row.diet),
    table: row.table_no === null || row.table_no === undefined ? null : Number(row.table_no),
    checkedIn: Number(row.checked_in) === 1,
    registeredOn: text(row.registered_on),
  };
}

/** An attendee keyed by column, `checked_in` as 0 or 1. */
export function attendeeToRow(a: Attendee): Record<string, unknown> {
  return {
    id: a.id,
    name: a.name,
    company: a.company,
    email: a.email,
    ticket: a.ticket,
    rsvp: a.rsvp,
    diet: a.diet,
    table_no: a.table,
    checked_in: a.checkedIn ? 1 : 0,
    registered_on: a.registeredOn,
  };
}
