"use client";

import { useCallback, useEffect, useState } from "react";
import type { Model, QuestionMatrixDynamicModel } from "survey-core";
import { eventDeskSessions, getFormNavItem, type SurveyData, type SurveyJSON } from "@/schemas";
import { configureHref } from "@/lib/routes";
import { DOCK_LABELS } from "@/lib/site";
import { DemoDock } from "@/components/dock/DemoDock";
import { useStorageAccess } from "@/components/StorageAccess";
import { SurveyForm } from "@/components/SurveyForm";
import { SurveyOutline } from "@/components/survey-outline/SurveyOutline";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getAttendeeSummary, type AttendeeSummary } from "@/storage/attendees";
import { resetDemoData } from "@/storage/survey-results";
import { createAttendeeSource } from "./attendeeSource";
import { QueryStrip, type QueryTrace } from "./QueryStrip";

const nav = getFormNavItem("eventDesk");

/**
 * The Event Desk: the form, the data source behind its attendees matrix, the
 * Review numbers and the query strip.
 *
 * All the JavaScript the form needs is here, and it is two things: assign the
 * `dataSource`, and read the summary when Review opens. The columns, the
 * filters and the presets are JSON. The rows stay in the database — the browser
 * holds the page on screen and nothing more.
 */
export function EventDeskDemo({ schema }: { schema: SurveyJSON }) {
  const { readOnly } = useStorageAccess();
  // The sessions are the form's own data. A stable object: a new one rebuilds the model.
  const [data] = useState<SurveyData>(() => structuredClone(eventDeskSessions));
  const [model, setModel] = useState<Model | null>(null);
  const [trace, setTrace] = useState<QueryTrace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const onModelReady = useCallback((ready: Model) => setModel(ready), []);

  useEffect(() => {
    if (!model) return;
    const matrix = model.getQuestionByName("attendees") as QuestionMatrixDynamicModel | null;
    // A visitor who removed the matrix on /configure gets the rest of the form.
    if (!matrix) return;

    matrix.dataSource = createAttendeeSource({
      readOnly,
      onRead: setTrace,
      // survey-core keeps a refused change on screen and never rolls it back;
      // re-reading the page shows what is actually stored.
      onWriteFailed: () => void matrix.refreshDataSource(),
    });
    // Without write methods survey-core offers no add or remove; the cells go
    // read-only too. Only ever set, never cleared: a matrix the visitor made
    // read-only on /configure stays read-only.
    if (readOnly) matrix.readOnly = true;

    const showError = (_: Model, options: { error: unknown }) => setError(messageOf(options.error));
    const clearError = (_: Model, options: { question: { name: string } }) => {
      if (options.question.name === "attendees") setError(null);
    };
    const onPageChanged = (sender: Model) => {
      if (sender.currentPage?.name !== "reviewPage") return;
      getAttendeeSummary().then(
        (summary) => applySummary(sender, summary),
        (failure: unknown) => setError(messageOf(failure)),
      );
    };
    model.onDataSourceError.add(showError);
    model.onMatrixRowAdded.add(clearError);
    model.onMatrixCellValueChanged.add(clearError);
    model.onCurrentPageChanged.add(onPageChanged);
    return () => {
      model.onDataSourceError.remove(showError);
      model.onMatrixRowAdded.remove(clearError);
      model.onMatrixCellValueChanged.remove(clearError);
      model.onCurrentPageChanged.remove(onPageChanged);
    };
  }, [model, readOnly]);

  const resetData = useCallback(async () => {
    setConfirmReset(false);
    try {
      await resetDemoData();
    } catch (failure) {
      setError(messageOf(failure));
      return;
    }
    window.location.reload();
  }, []);

  return (
    <>
      <main className="mx-auto w-full max-w-[96rem] px-4 pt-6 pb-28 sm:px-6">
        <p className="text-muted-foreground mb-3 text-sm">
          Changes to attendees are saved as you make them. Sessions and the review are sent when you
          press Send to venue.
        </p>
        {error && (
          <div
            role="alert"
            className="border-destructive/40 bg-destructive/5 text-destructive mb-3 rounded-md border px-3 py-2 text-sm"
          >
            {error}
          </div>
        )}
        <SurveyOutline activate>
          <SurveyForm
            schema={schema}
            schemaId={nav.schemaId}
            finish={nav.finish}
            data={data}
            completeText="Send to venue"
            // The attendee rows live in the data source, not in the form's data:
            // a PDF of the form (the full edition has one) would list none of them.
            pdfInNavigation={false}
            onModelReady={onModelReady}
          />
        </SurveyOutline>
        <QueryStrip trace={trace} />
      </main>

      <Dialog open={confirmReset} onOpenChange={setConfirmReset}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset demo data?</DialogTitle>
            <DialogDescription>
              This deletes everything you changed in this demo: every record, every edited form,
              every uploaded document and every attendee, on every page. The page then reloads with
              the data that ships with the template.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmReset(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={resetData}>
              Reset demo data
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DemoDock
        exampleId={nav.id}
        configureHref={configureHref(nav.schemaId)}
        onReset={() => setConfirmReset(true)}
        resetDisabled={readOnly}
        resetLabel={DOCK_LABELS.resetData}
        resetTitle="Reset All Demo Data"
      />
    </>
  );
}

/**
 * The Review page's attendee numbers, written into its read-only questions so
 * the submission keeps a snapshot of what was sent to the venue.
 */
function applySummary(model: Model, summary: AttendeeSummary): void {
  model.setValue("confirmedCount", summary.confirmed);
  model.setValue("invitedCount", summary.invited);
  model.setValue("waitlistCount", summary.waitlist);
  model.setValue("declinedCount", summary.declined);
  model.setValue("unseatedCount", summary.confirmedWithoutTable);
  const label = dietLabel(model);
  model.setValue(
    "catering",
    summary.diets.map(({ diet, count }) => ({ diet: label(diet), count })),
  );
  model.setValue(
    "cateringLine",
    summary.diets.map(({ diet, count }) => `${label(diet)} ${count}`).join(", "),
  );
}

/** A stored diet as the visitor's own definition names it; a value it does not list, as stored. */
function dietLabel(model: Model): (diet: string) => string {
  const matrix = model.getQuestionByName("attendees") as QuestionMatrixDynamicModel | null;
  const column = matrix?.columns.find((item) => item.name === "diet");
  const choices = (column?.choices ?? []) as { value: unknown; text: string }[];
  return (diet) => choices.find((choice) => choice.value === diet)?.text ?? diet;
}

function messageOf(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}
