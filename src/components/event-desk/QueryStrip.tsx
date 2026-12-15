"use client";

import type { AttendeeReadRequest, SqlTrace } from "@/storage/attendees";

export interface QueryTrace {
  request: AttendeeReadRequest;
  query: SqlTrace;
}

/**
 * "Show the query": the last read the attendees matrix sent, and the SQL the
 * server ran for it. Outside the SurveyJS outline, because it is the application
 * talking, not the form: survey-core sent an expression, `toSqlQuery` turned it
 * into a parameterized `WHERE`, and nothing was concatenated on the way.
 */
export function QueryStrip({ trace }: { trace: QueryTrace | null }) {
  return (
    <details data-testid="query-strip" className="bg-muted/40 mt-4 rounded-md border text-sm">
      <summary className="cursor-pointer px-4 py-2 font-medium select-none">Show the query</summary>
      <div className="border-t px-4 py-3">
        {trace ? <TraceView trace={trace} /> : <p className="text-muted-foreground">No query yet.</p>}
      </div>
    </details>
  );
}

function TraceView({ trace: { request, query } }: { trace: QueryTrace }) {
  const sort = request.sort.map((item) => `${item.field} ${item.direction ?? "asc"}`).join(", ");
  const statement = [
    "SELECT … FROM attendees",
    `WHERE uid = ?${query.where ? ` AND (${query.where})` : ""}`,
    `ORDER BY ${query.orderBy ? `${query.orderBy}, position` : "position"}`,
    query.range,
  ]
    .filter(Boolean)
    .join("\n");
  const params = ["<visitor id>", ...query.params.map((value) => JSON.stringify(value))].join(", ");

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section aria-label="What the matrix asked for">
        <h3 className="text-muted-foreground mb-1 text-xs font-semibold tracking-wide uppercase">
          What the matrix asked for
        </h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-xs">
          <dt className="text-muted-foreground">filter</dt>
          <dd className="break-all">{request.filter || "(none)"}</dd>
          <dt className="text-muted-foreground">sort</dt>
          <dd>{sort || "(source order)"}</dd>
          <dt className="text-muted-foreground">skip</dt>
          <dd>{request.skip}</dd>
          <dt className="text-muted-foreground">take</dt>
          <dd>{request.take === 0 ? "0 (all)" : request.take}</dd>
        </dl>
      </section>
      <section aria-label="The SQL the server ran">
        <h3 className="text-muted-foreground mb-1 text-xs font-semibold tracking-wide uppercase">
          The SQL the server ran
        </h3>
        <pre className="bg-background overflow-x-auto rounded border p-2 font-mono text-xs whitespace-pre-wrap">
          {statement}
        </pre>
        <p className="mt-1 font-mono text-xs break-all">
          <span className="text-muted-foreground">params </span>[{params}]
        </p>
      </section>
    </div>
  );
}
