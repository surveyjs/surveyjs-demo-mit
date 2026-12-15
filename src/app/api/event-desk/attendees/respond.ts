import { NextResponse } from "next/server";
import { checkAttendeeWrite } from "@/lib/checks/check-attendee";
import { NOT_STORED, refusalMessage } from "@/lib/checks/messages";
import { AttendeeQueryError, type AttendeeReadRequest } from "@/storage/backend/attendees";
import { definitionFor } from "@/storage/backend/visitor";

/**
 * What the Event Desk's attendee routes share: reading a read request out of a
 * body, and turning a refusal into the response every write route in this app
 * gives. Not a route: Next.js serves only `route.ts` files.
 */

/** The form whose `attendees` matrix decides what a write may store. */
export const EVENT_DESK_SCHEMA = "event-desk";

/** A read request with every field the shape survey-core sends, or `null`. */
export function parseReadRequest(body: Record<string, unknown> | null): AttendeeReadRequest | null {
  if (!body) return null;
  const { skip = 0, take = 0, filter = "", sort = [] } = body;
  const count = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value >= 0;
  if (!count(skip) || !count(take) || typeof filter !== "string" || !Array.isArray(sort)) return null;
  const criteria = sort.every(
    (item) =>
      typeof item === "object" &&
      item !== null &&
      typeof (item as { field?: unknown }).field === "string" &&
      [undefined, "asc", "desc"].includes((item as { direction?: unknown }).direction as string | undefined),
  );
  if (!criteria) return null;
  return { skip: skip as number, take: take as number, filter, sort: sort as AttendeeReadRequest["sort"] };
}

/** A filter or sort `toSqlQuery` refused is the client's mistake: 400 with the reason. */
export function queryRefusal(failure: unknown): NextResponse {
  if (failure instanceof AttendeeQueryError) {
    return NextResponse.json({ error: failure.message }, { status: 400 });
  }
  throw failure;
}

/**
 * The write check against the visitor's own definition. `null` when the write
 * may go ahead, otherwise the 422 every write route answers a refusal with.
 */
export async function checkWrite(
  record: Record<string, unknown>,
  fields: readonly string[],
): Promise<NextResponse | null> {
  const verdict = checkAttendeeWrite(await definitionFor(EVENT_DESK_SCHEMA), record, fields);
  if (verdict.ok || !verdict.first) return null;
  return NextResponse.json(
    {
      error: refusalMessage(NOT_STORED, { message: verdict.first.message, where: verdict.first.path }, verdict.count),
      check: "response",
      first: verdict.first,
      count: verdict.count,
    },
    { status: 422 },
  );
}
