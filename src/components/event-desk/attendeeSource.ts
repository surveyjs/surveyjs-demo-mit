import type { IDataSource, IDataSourceReadRequest } from "survey-core";
import { ATTENDEE_FIELDS, type Attendee } from "@/schemas/attendees";
import {
  addAttendee,
  changeAttendee,
  countMatchingAttendees,
  deleteAttendee,
  readAttendeePage,
  type AttendeeReadRequest,
  type SqlTrace,
} from "@/storage/attendees";

/**
 * The `IDataSource` the Event Desk's `attendees` matrix reads and writes through.
 *
 * Paging, filtering and sorting are all the server's (`capabilities`), so the
 * browser only ever holds the page on screen: survey-core sends the filter the
 * visitor built as an expression, and the route turns it into SQL. `keyField`
 * is the attendee id, which the server assigns on insert.
 *
 * Read-only (a browser that blocks cookies) leaves the write methods out, and
 * survey-core then offers no add, edit or remove. A write that fails calls
 * `onWriteFailed` — the page re-reads, because survey-core keeps a refused
 * change on screen and there is no Save to press again — and then rethrows, so
 * survey-core still reports it through `onDataSourceError`.
 */
export function createAttendeeSource(options: {
  readOnly: boolean;
  onRead(trace: { request: AttendeeReadRequest; query: SqlTrace }): void;
  onWriteFailed(): void;
}): IDataSource {
  const { readOnly, onRead, onWriteFailed } = options;

  const reportingFailure = async <T>(write: () => Promise<T>): Promise<T> => {
    try {
      return await write();
    } catch (failure) {
      onWriteFailed();
      throw failure;
    }
  };

  const source: IDataSource = {
    capabilities: { paging: true, filtering: true, sorting: true },
    keyField: "id",
    async read(request: IDataSourceReadRequest) {
      const asked: AttendeeReadRequest = {
        skip: request.skip,
        take: request.take,
        filter: request.filter ?? "",
        sort: request.sort ?? [],
      };
      const { records, total, query } = await readAttendeePage(asked);
      onRead({ request: asked, query });
      return { records, total };
    },
    count: (filter: string) => countMatchingAttendees(filter),
  };
  if (readOnly) return source;

  return {
    ...source,
    // The source decides where a record is stored: at the end of the list.
    // `insertIndex` is a position in the filtered, sorted view, so it is ignored.
    insert: (record: Record<string, unknown>) =>
      reportingFailure(() => addAttendee(toAttendee(record) as Omit<Attendee, "id">)),
    update: (key: string, record: Record<string, unknown>, changedFields: string[]) =>
      reportingFailure(() => changeAttendee(String(key), toAttendee(record), changedFields)),
    remove: (key: string) => reportingFailure(() => deleteAttendee(String(key))),
  };
}

/**
 * The matrix's copy of a row, as the routes take it: attendee fields only, the
 * key left to the server, and a date as `YYYY-MM-DD` (`today()` gives a `Date`).
 */
function toAttendee(record: Record<string, unknown>): Partial<Attendee> {
  const result: Record<string, unknown> = {};
  for (const field of ATTENDEE_FIELDS) {
    if (field === "id" || !(field in record)) continue;
    const value = record[field];
    result[field] = field === "registeredOn" ? toDay(value) : value === undefined ? null : value;
  }
  return result as Partial<Attendee>;
}

function toDay(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  return value === undefined || value === "" ? null : (value as string | null);
}
