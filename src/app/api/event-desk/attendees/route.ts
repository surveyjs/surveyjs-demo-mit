import { NextResponse } from "next/server";
import { type Attendee } from "@/schemas";
import { assertWithinValueLimit } from "@/storage/backend/sqlite";
import { insertAttendee } from "@/storage/backend/attendees";
import { asObject, readJsonObject, refusal, requireVisitor, writeAsVisitor } from "@/storage/backend/visitor";
import { checkWrite } from "./respond";

/**
 * `POST { record }` → 201 `{ record }`: a new attendee, stored at the end of the
 * visitor's list with the next `ATT-` id. survey-core calls this as soon as a row
 * is added, so the record is the matrix's column defaults.
 *
 * In the order every write route here keeps: the size cap, the cookie, the check
 * against the visitor's own definition, then the write. 413, 403 and 422 store
 * nothing.
 */
export const runtime = "nodejs";

export async function POST(request: Request) {
  const record = asObject((await readJsonObject(request))?.record);
  if (!record) {
    return NextResponse.json({ error: "Send { record } with a JSON object." }, { status: 400 });
  }
  try {
    assertWithinValueLimit(record);
    await requireVisitor();
  } catch (failure) {
    return refusal(failure);
  }

  // Every field the record carries is judged, and the ones the table cannot
  // store empty are judged even when it leaves them out.
  const refused = await checkWrite(record, [...new Set([...Object.keys(record), "name", "ticket", "rsvp"])]);
  if (refused) return refused;

  try {
    const stored = await writeAsVisitor((store, uid) =>
      insertAttendee(store, uid, record as unknown as Omit<Attendee, "id">),
    );
    return NextResponse.json({ record: stored }, { status: 201 });
  } catch (failure) {
    return refusal(failure);
  }
}
