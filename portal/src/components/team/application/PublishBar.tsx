import { useState } from "preact/hooks";
import { isDemoId } from "../../../lib/demoMode";
import { fmtDate, isAllCities, isTba } from "../../../lib/fields";
import { saveApplication } from "../../../lib/store";
import type { Application } from "../../../lib/types";
import { act, confirmDialog, toast } from "../../ui/Ui";
import { dateProblems } from "./dateProblems";

/** What changes with "Publish", and what is still open */
function publishMessage(app: Application): string {
  const { opensAt, deadline } = app.dates;
  const paragraphs = [
    `It becomes visible on the apply site and one-aim.org from ${fmtDate(opensAt)} (opening date) until the deadline `
      + `${fmtDate(deadline)}. Check form, dates and emails first.`,
  ];
  if (!app.announcedAt) {
    const city = isAllCities(app) ? "any city" : app.tags.location;
    paragraphs.push(`Everyone who asked to be kept posted about ${city} gets an email when applications open `
      + "(once per round).");
  }
  const withoutDate = app.schedule.filter(isTba).map(date => date.title);
  if (!app.schedule.length) {
    paragraphs.push("There are no program dates yet, so people won't know when it takes place.");
  } else if (withoutDate.length) {
    paragraphs.push(`Still without a date: ${withoutDate.join(", ")}. People see “TBA” there.`);
  }
  return paragraphs.join("\n\n");
}

const askPublish = (app: Application) => confirmDialog({
  title: "Publish this application?", confirmLabel: "Publish", message: publishMessage(app),
});
const askUnpublish = () => confirmDialog({
  title: "Take it offline?", confirmLabel: "Unpublish", danger: true,
  message: "The form disappears from the apply site and one-aim.org. Applications already submitted stay.",
});

function statusText(app: Application, datesMissing: boolean): string {
  if (app.published) {
    return `Visible on the apply site and one-aim.org from ${fmtDate(app.dates.opensAt)} to ${fmtDate(app.dates.deadline)}.`;
  }
  if (datesMissing) return "Only the team can see it. Fill in all dates under “Setup & dates” before publishing.";
  return "Only the team can see it. Publish when form, dates and emails are ready.";
}

/** Public or not: switched right at the top of the application, saved immediately */
export function PublishBar({ app }: { app: Application }) {
  const [busy, setBusy] = useState(false);
  const datesMissing = Object.keys(dateProblems(app)).length > 0;

  const toggle = async () => {
    const publish = !app.published;
    if (publish && datesMissing) {
      toast("Fill in all dates under “Setup & dates” first (final decision, interviews).");
      return;
    }
    const ok = await (publish ? askPublish(app) : askUnpublish());
    if (!ok) return;
    setBusy(true);
    await act(() => saveApplication({ ...app, published: publish }), publish ? "Published" : "Taken offline");
    setBusy(false);
  };

  return (
    <div class={`publish-bar ${app.published ? "is-on" : ""}`}>
      <label class="demo-switch publish-switch" style="margin:0">
        {/* The switch only moves once the change is confirmed and saved */}
        <input type="checkbox" role="switch" checked={app.published} disabled={busy || isDemoId(app.id)}
          onClick={e => { e.preventDefault(); toggle(); }} />
        <span class="demo-switch__track" aria-hidden="true"><span /></span>
        <strong>{app.published ? "Public" : "Not public (draft)"}</strong>
      </label>
      <span class="muted small">{statusText(app, datesMissing)}</span>
    </div>
  );
}
