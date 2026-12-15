import { test, expect, type Page } from "@playwright/test";
import { eventDeskJson } from "../src/schemas";
import { attendeeSeed } from "../src/schemas/data/event-desk-attendees-seed";
import { READ_ONLY_MESSAGE } from "../src/storage/access";
import { openDatabase, SCHEMA_VERSION } from "../src/storage/backend/sqlite";
import { DOCK_LABELS } from "../src/lib/site";
import { startSession } from "./session";

/**
 * `/event-desk` in a browser: 2,000 attendees read page by page from the
 * database, filtered and sorted there, edited in place; sessions filtered in
 * the form; the Review numbers; and the query strip that shows the SQL.
 */

const matrix = (page: Page) => page.locator('[data-name="attendees"]');
/** The matrix's `pageSize`. */
const PAGE = 10;
const rows = (page: Page) => matrix(page).locator("tbody tr.sd-table__row");
const cell = (page: Page, row: number, column: string) => rows(page).nth(row).locator(`td[title="${column}"]`);
const nameCell = (page: Page, row: number) => cell(page, row, "Name").locator("input");
const pager = (page: Page) => matrix(page).locator(".sd-pager");
const attendeeFilter = (page: Page) => page.locator('[data-name="attendeeFilter"]');
const strip = (page: Page) => page.getByTestId("query-strip");
const alert = (page: Page) => page.getByRole("alert").filter({ hasText: /\S/ });
const next = (page: Page) => page.locator(".sd-navigation__next-btn");
const previous = (page: Page) => page.locator(".sd-navigation__prev-btn");

const NEEDS_A_TABLE = attendeeSeed.filter((a) => a.rsvp === "confirmed" && a.table === null);
const SPEAKERS = attendeeSeed.filter((a) => a.ticket === "speaker");

/** The seed in the order a header sort on one text column gives: binary, then source order. */
function sortedBy(field: "name" | "company"): typeof attendeeSeed {
  return attendeeSeed
    .map((a, i) => ({ a, i }))
    .sort((x, y) => {
      const [p, q] = [x.a[field] ?? "", y.a[field] ?? ""];
      return p < q ? -1 : p > q ? 1 : x.i - y.i;
    })
    .map(({ a }) => a);
}

async function open(page: Page): Promise<void> {
  await startSession(page.request);
  await page.goto("/event-desk");
  await expect(rows(page)).toHaveCount(PAGE);
  await expect(nameCell(page, 0)).not.toHaveValue("");
}

/**
 * Open a SurveyJS popup and pick an item. survey-core closes an open popup when
 * the page scrolls, and Playwright scrolls the trigger into view as it clicks, so
 * the click is retried until the list stays open. A popup closed earlier keeps
 * its list in the DOM, inert: the open one is the visible one.
 */
async function pick(page: Page, trigger: ReturnType<Page["locator"]>, item: ReturnType<Page["locator"]>): Promise<void> {
  await trigger.scrollIntoViewIfNeeded();
  await expect(async () => {
    if (!(await item.isVisible())) await trigger.click();
    await item.click({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
}

/** The presets chip is labelled "Filter Presets", and then with the active preset's title. */
async function preset(page: Page, title: string, filter = attendeeFilter(page)): Promise<void> {
  await pick(
    page,
    filter.locator("button.sd-filter__chip--preset"),
    page.getByRole("menuitemradio", { name: title, exact: true }).filter({ visible: true }),
  );
}

async function showQuery(page: Page): Promise<void> {
  if (!(await strip(page).evaluate((element) => (element as HTMLDetailsElement).open))) {
    await strip(page).locator("summary").click();
  }
}

/** The answer stored for this browser's visitor, straight out of SQL. */
async function storedName(page: Page, id: string): Promise<string | undefined> {
  const uid = (await page.context().cookies()).find((cookie) => cookie.name === "demo_uid")?.value;
  const store = openDatabase(process.env.DATABASE_PATH!, SCHEMA_VERSION);
  try {
    const row = store.db.prepare("SELECT name FROM attendees WHERE uid = ? AND id = ?").get(uid ?? "", id) as
      | { name: string }
      | undefined;
    return row?.name;
  } finally {
    store.close();
  }
}

async function submissions(page: Page): Promise<number> {
  const uid = (await page.context().cookies()).find((cookie) => cookie.name === "demo_uid")?.value;
  const store = openDatabase(process.env.DATABASE_PATH!, SCHEMA_VERSION);
  try {
    return (
      store.db
        .prepare("SELECT COUNT(*) AS n FROM data_records WHERE uid = ? AND form_id = 'event-desk'")
        .get(uid ?? "") as { n: number }
    ).n;
  } finally {
    store.close();
  }
}

test("the first page of attendees loads from the server", async ({ page }) => {
  await open(page);
  await expect(nameCell(page, 0)).toHaveValue(attendeeSeed[0].name);
  await expect(nameCell(page, PAGE - 1)).toHaveValue(attendeeSeed[PAGE - 1].name);
  await expect(pager(page).getByRole("button", { name: `Page 1 of ${2000 / PAGE}` })).toBeVisible();
  // Checked in is a checkbox, not survey-core's default switch.
  const checkedIn = cell(page, 0, "Checked in");
  await expect(checkedIn.locator(".sd-checkbox")).toHaveCount(1);
  await expect(checkedIn.locator(".sd-boolean__thumb")).toHaveCount(0);
  await expect(checkedIn.getByRole("checkbox")).toBeChecked({ checked: attendeeSeed[0].checkedIn });
  await showQuery(page);
  await expect(strip(page)).toContainText(`LIMIT ${PAGE}`);
});

test("each preset filters and the strip shows its SQL", async ({ page }) => {
  await open(page);
  const counted = await page.request.post("/api/event-desk/attendees/count", {
    data: { filter: "{rsvp} = 'confirmed' and {table} empty" },
  });
  const { count } = (await counted.json()) as { count: number };
  expect(count).toBe(NEEDS_A_TABLE.length);

  await preset(page, "Needs a table");
  await expect(nameCell(page, 0)).toHaveValue(NEEDS_A_TABLE[0].name);
  await expect(pager(page)).toContainText(`of ${Math.ceil(count / PAGE)}`);
  await showQuery(page);
  await expect(strip(page)).toContainText("table_no IS NULL");
  await expect(strip(page)).toContainText('"confirmed"');

  await preset(page, "Speakers");
  await expect(nameCell(page, 0)).toHaveValue(SPEAKERS[0].name);
  await expect(pager(page)).toContainText(`of ${Math.ceil(SPEAKERS.length / PAGE)}`);

  await preset(page, "Not confirmed");
  const unconfirmed = attendeeSeed.filter((a) => a.rsvp === "invited" || a.rsvp === "waitlist");
  await expect(nameCell(page, 0)).toHaveValue(unconfirmed[0].name);
  await expect(strip(page)).toContainText("IN (?, ?)");
});

test("search, header sort and paging", async ({ page }) => {
  await open(page);
  await attendeeFilter(page).getByRole("textbox", { name: "Search" }).fill("O'Brien");
  const matching = attendeeSeed.filter((a) => a.name.includes("O'Brien"));
  await expect(nameCell(page, 0)).toHaveValue(matching[0].name);
  await showQuery(page);
  await expect(strip(page)).toContainText("%o'brien%");
  await attendeeFilter(page).getByRole("textbox", { name: "Search" }).fill("");
  await expect(nameCell(page, 0)).toHaveValue(attendeeSeed[0].name);

  await matrix(page).getByRole("button", { name: "Sort by Name" }).click();
  const byName = sortedBy("name");
  await expect(nameCell(page, 0)).toHaveValue(byName[0].name);
  await expect(strip(page)).toContainText("ORDER BY name ASC, position");

  await pager(page).getByRole("button", { name: "Next" }).click();
  await expect(nameCell(page, 0)).toHaveValue(byName[PAGE].name);
  await expect(strip(page)).toContainText(`LIMIT ${PAGE} OFFSET ${PAGE}`);
});

test("a filter that shrinks the result lands on a valid page", async ({ page }) => {
  // Twelve reads, one page at a time.
  test.setTimeout(120_000);
  await open(page);
  for (let n = 2; n <= 13; n++) {
    await pager(page).getByRole("button", { name: "Next" }).click();
    await expect(pager(page).getByRole("button", { name: `Page ${n} of ${2000 / PAGE}` })).toBeVisible();
  }
  await expect(nameCell(page, 0)).toHaveValue(attendeeSeed[12 * PAGE].name);

  await preset(page, "Speakers");
  await expect(pager(page)).toContainText(`of ${Math.ceil(SPEAKERS.length / PAGE)}`);
  await expect(rows(page).first()).toBeVisible();
  const shown = await nameCell(page, 0).inputValue();
  expect(SPEAKERS.map((a) => a.name)).toContain(shown);
});

test("an edited cell is kept after reload", async ({ page }) => {
  await open(page);
  await nameCell(page, 0).fill("Ada Renamed");
  await nameCell(page, 0).press("Tab");
  await expect.poll(() => storedName(page, "ATT-0001")).toBe("Ada Renamed");
  await page.reload();
  await expect(nameCell(page, 0)).toHaveValue("Ada Renamed");
});

test("add, rename, reload, delete", async ({ page }) => {
  await open(page);
  await matrix(page).getByRole("button", { name: "Add attendee" }).click();
  await expect.poll(() => storedName(page, "ATT-2001")).toBe("New attendee");

  const added = matrix(page).locator('td[title="Name"] input').last();
  await expect(added).toHaveValue("New attendee");
  await added.fill("Pat Newcomer");
  await added.press("Tab");
  await expect.poll(() => storedName(page, "ATT-2001")).toBe("Pat Newcomer");

  await page.reload();
  await attendeeFilter(page).getByRole("textbox", { name: "Search" }).fill("Pat Newcomer");
  await expect(rows(page)).toHaveCount(1);
  await expect(nameCell(page, 0)).toHaveValue("Pat Newcomer");

  await rows(page).first().getByRole("button", { name: "Remove" }).click();
  // `confirmDelete` asks first.
  await page.getByRole("button", { name: /^(Yes|OK|Delete|Remove)$/ }).last().click();
  await expect.poll(() => storedName(page, "ATT-2001")).toBeUndefined();
  await expect(rows(page)).toHaveCount(0);
});

test("a refused edit shows the error and the cell shows the stored value", async ({ page }) => {
  await open(page);
  const message = "Not stored: Response required (attendees[0].name).";
  await page.route("**/api/event-desk/attendees/ATT-0001", (route) =>
    route.fulfill({
      status: 422,
      contentType: "application/json",
      body: JSON.stringify({
        error: message,
        check: "response",
        first: { kind: "validation", path: "attendees[0].name", name: "attendees", message: "Response required." },
        count: 1,
      }),
    }),
  );
  await nameCell(page, 0).fill("Refused Name");
  await nameCell(page, 0).press("Tab");
  await expect(alert(page)).toHaveText(message);
  await expect(nameCell(page, 0)).toHaveValue(attendeeSeed[0].name);
  expect(await storedName(page, "ATT-0001")).toBeUndefined();
});

test("the survey's own navigation has no PDF export: the rows are not in the form's data", async ({ page }) => {
  // The full edition defines `exportPdf`; a PDF of this form would print an empty attendee list.
  await open(page);
  await expect(page.locator(".sd-navigation__next-btn")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save as PDF" })).toHaveCount(0);
  await expect(page.locator('input[value="Save as PDF"]')).toHaveCount(0);
});

test("a matrix the visitor made read-only on /configure stays read-only", async ({ page }) => {
  await startSession(page.request);
  const json = structuredClone(eventDeskJson) as { pages: { elements: Record<string, unknown>[] }[] };
  json.pages[0].elements.find((element) => element.name === "attendees")!.readOnly = true;
  const saved = await page.request.put("/api/storage/definitions/event-desk", { data: { json } });
  expect(saved.status()).toBeLessThan(300);

  await page.goto("/event-desk");
  await expect(rows(page)).toHaveCount(PAGE);
  await expect(cell(page, 0, "Name")).toHaveText(attendeeSeed[0].name);
  await expect(cell(page, 0, "Name").getByRole("textbox")).toHaveCount(0);
});

test("sessions start collapsed and filter by day and room", async ({ page }) => {
  await open(page);
  await next(page).click();
  const filter = page.locator('[data-name="sessionFilter"]');
  const panels = page.locator('[data-name="sessions"] .sd-paneldynamic__panel-wrapper');
  const heading = (n: number) => panels.nth(n).locator(".sd-element__title").first();
  const editors = page.locator('[data-name="sessions"] [data-name="title"] input');
  await expect(panels).toHaveCount(6);
  // Collapsed: each session is its title until it is opened.
  await expect(editors).toHaveCount(0);
  await heading(0).click();
  await expect(editors).toHaveCount(1);

  await preset(page, "No room yet", filter);
  await expect(panels).toHaveCount(5);
  await expect(heading(0)).toHaveText("Discovery interviews without leading questions");

  await preset(page, "Day 2", filter);
  await expect(heading(0)).toHaveText("Keynote: shipping weekly for ten years");
});

test("review totals follow an edit and Send to venue stores a submission", async ({ page }) => {
  await open(page);
  await next(page).click();
  await next(page).click();
  // Read-only questions render their value as text.
  const unseated = page.locator('[data-name="unseatedCount"]');
  await expect(unseated).toHaveText(new RegExp(`\\D${NEEDS_A_TABLE.length}$`));
  await expect(page.locator('[data-name="sessionsWithoutRoom"]')).toHaveText(/\D5$/);

  await previous(page).click();
  await previous(page).click();
  await preset(page, "Needs a table");
  await expect(nameCell(page, 0)).toHaveValue(NEEDS_A_TABLE[0].name);
  const seated = page.waitForResponse((response) => response.request().method() === "PATCH");
  const table = cell(page, 0, "Table").locator("input");
  await table.fill("12");
  await table.press("Tab");
  const response = await seated;
  expect(response.status()).toBe(204);
  expect(response.request().postDataJSON()).toMatchObject({ record: { table: 12 }, changedFields: ["table"] });

  await next(page).click();
  await expect(page.locator('[data-name="sessionFilter"]')).toBeVisible();
  await next(page).click();
  await expect(unseated).toHaveText(new RegExp(`\\D${NEEDS_A_TABLE.length - 1}$`));
  await expect(page.locator('[data-name="cateringLine"]')).toContainText("Vegetarian");

  await page.locator(".sd-navigation__complete-btn").click();
  await expect(page.getByText("the final numbers are on their way to the venue")).toBeVisible();
  await expect.poll(() => submissions(page)).toBe(1);
});

test("with cookies blocked the matrix is read-only", async ({ browser, playwright, baseURL }) => {
  const context = await browser.newContext({ baseURL });
  // As `storage.spec.ts` does: the cookie routes answer, and lose `Set-Cookie` on the way back.
  for (const path of ["**/api/storage/session", "**/api/storage/reset"]) {
    await context.route(path, async (route) => {
      const isolated = await playwright.request.newContext();
      const response = await isolated.fetch(route.request());
      const headers = { ...response.headers() };
      delete headers["set-cookie"];
      await route.fulfill({ status: response.status(), headers, body: await response.body() });
      await isolated.dispose();
    });
  }
  const writes: string[] = [];
  context.on("request", (request) => {
    if (request.url().includes("/api/event-desk/attendees") && !/\/(read|count|summary)$/.test(request.url())) {
      writes.push(`${request.method()} ${request.url()}`);
    }
  });
  try {
    const page = await context.newPage();
    await page.goto("/event-desk");
    await expect(page.getByRole("status").filter({ hasText: READ_ONLY_MESSAGE })).toBeVisible();
    await expect(rows(page)).toHaveCount(PAGE);
    await expect(cell(page, 0, "Name")).toHaveText(attendeeSeed[0].name);
    await expect(matrix(page).getByRole("button", { name: "Add attendee" })).toHaveCount(0);
    // A read-only matrix renders its cells as text.
    await expect(cell(page, 0, "Name")).toHaveText(attendeeSeed[0].name);
    await expect(cell(page, 0, "Name").getByRole("textbox")).toHaveCount(0);
    await preset(page, "Speakers");
    await expect(cell(page, 0, "Name")).toHaveText(SPEAKERS[0].name);
    expect(writes).toEqual([]);
  } finally {
    await context.close();
  }
});

test("reset brings back the seed", async ({ page }) => {
  await open(page);
  await nameCell(page, 0).fill("Before Reset");
  await nameCell(page, 0).press("Tab");
  await expect.poll(() => storedName(page, "ATT-0001")).toBe("Before Reset");

  await page.getByRole("toolbar", { name: DOCK_LABELS.toolbar }).getByRole("button", { name: DOCK_LABELS.resetData }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reset demo data" }).click();
  // The page reloads, and the new visitor reads the template again.
  await expect(nameCell(page, 0)).toHaveValue(attendeeSeed[0].name, { timeout: 30_000 });
  await expect(nameCell(page, 0)).not.toHaveValue("Before Reset");
});
