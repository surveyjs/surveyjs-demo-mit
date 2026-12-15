import type { Attendee } from "@/schemas/attendees";
import type { AttendeeReadRequest, AttendeeSummary, SqlTrace } from "./backend/attendees";
import { beforeWrite, storageError } from "./access";

/**
 * The fifth seam: the Event Desk's attendees, a typed table rather than JSON
 * documents. Browser only. The matrix on `/event-desk` reads it through a
 * `dataSource`, which survey-core calls from the client, so unlike the other
 * seams there is no server branch to render with: each function throws there.
 *
 * Point these at your own API and nothing else changes. The routes under
 * `src/app/api/event-desk/attendees/` turn each read into SQL with
 * `toSqlQuery` from `survey-core/query`, and every write is checked against the
 * visitor's own definition first. Only the types come from the backend modules.
 */

export type { AttendeeReadRequest, AttendeeSummary, SqlTrace };

const BASE = "/api/event-desk/attendees";

function browserOnly(what: string): void {
  if (typeof window === "undefined") {
    throw new Error(`${what} runs in the browser, through ${BASE}`);
  }
}

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const response = await fetch(`${BASE}${path}`, {
    method,
    cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw await storageError(response, `${method} ${BASE}${path}`);
  return response;
}

/** One page of attendees, the number that match, and the SQL the server ran. */
export async function readAttendeePage(
  request: AttendeeReadRequest,
): Promise<{ records: Attendee[]; total: number; query: SqlTrace }> {
  browserOnly("Reading attendees");
  return (await send("POST", "/read", request)).json();
}

/** How many attendees match `filter`: the Filter control's result count. */
export async function countMatchingAttendees(filter: string): Promise<number> {
  browserOnly("Counting attendees");
  return ((await (await send("POST", "/count", { filter })).json()) as { count: number }).count;
}

/** Store a new attendee; the server assigns its id. */
export async function addAttendee(record: Omit<Attendee, "id">): Promise<Attendee> {
  browserOnly("Adding an attendee");
  await beforeWrite();
  return ((await (await send("POST", "", { record })).json()) as { record: Attendee }).record;
}

/** Write `changedFields` of `record` onto the stored attendee. */
export async function changeAttendee(
  id: string,
  record: Partial<Attendee>,
  changedFields: string[],
): Promise<void> {
  browserOnly("Changing an attendee");
  await beforeWrite();
  await send("PATCH", `/${encodeURIComponent(id)}`, { record, changedFields });
}

export async function deleteAttendee(id: string): Promise<void> {
  browserOnly("Deleting an attendee");
  await beforeWrite();
  await send("DELETE", `/${encodeURIComponent(id)}`);
}

/** The Review page's numbers. */
export async function getAttendeeSummary(): Promise<AttendeeSummary> {
  browserOnly("Reading the attendee summary");
  return ((await (await send("GET", "/summary")).json()) as { summary: AttendeeSummary }).summary;
}
