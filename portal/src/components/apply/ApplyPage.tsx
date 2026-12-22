// The page of one application: title area with the dates, and the white card for the form.
// Used by the form page and by the team's preview.
import type { ComponentChildren } from "preact";
import { siteProgramHref } from "../../lib/areas";
import { appTitle, formatFee, isTba } from "../../lib/fields";
import type { PublicApplication } from "../../lib/public";
import type { FormOptions, ProgramDate } from "../../lib/types";
import { Frame } from "./ApplyFrame";
import { FormRenderer } from "./FormRenderer";

export const submitLabel = (app: PublicApplication) => (app.pipeline === "instant" ? "Register" : "Submit application");

/** The form (or a note) goes in `children` */
export function ApplyPage({ app, preview, children }: {
  app: PublicApplication; preview?: boolean; children: ComponentChildren;
}) {
  return (
    <div class="apply-narrow">
      <div class="apply-hero" style={app.image ? `background-image:url(${app.image})` : ""}>
        <p class="overline">{app.tags.location} · {app.tags.semester}</p>
        <h1>{appTitle(app)}</h1>
        {app.intro && <p>{app.intro}</p>}
        <Steps app={app} />
        <a class="apply-hero__more" href={siteProgramHref(app.locationId, app.programId)} target="_blank" rel="noopener"
          onClick={preview ? e => e.preventDefault() : undefined}>
          More about {app.tags.program} in {app.tags.location} ↗
        </a>
        <div style="height:30px" />
      </div>
      <div class="form-card">
        <ProgramLine app={app} />
        {children}
      </div>
    </div>
  );
}

export function FormHead({ app }: { app: PublicApplication }) {
  return (
    <div class="stack-s">
      <h2>{app.pipeline === "instant" ? "Register" : "Your application"}</h2>
      <p class="muted small">
        Fields marked <span style="color:var(--color-accent-pink)">*</span> are required.
      </p>
    </div>
  );
}

/** The team's preview: the whole page an applicant sees, with the form open (nothing is sent) */
export function ApplyPreview({ app, options }: { app: PublicApplication; options: FormOptions }) {
  return (
    <div class="apply-preview">
      <Frame preview>
        <ApplyPage app={app} preview>
          <FormHead app={app} />
          <FormRenderer fields={app.fields} preview options={options} submitLabel={submitLabel(app)} />
        </ApplyPage>
      </Frame>
    </div>
  );
}

// ── Dates ────────────────────────────────────────────────────────────────

const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const yearOf = (iso: string) => iso.slice(0, 4);

/** "22 Sep", "25–27 Sep", "28 Sep – 2 Oct"; with the year only when it isn't `usualYear`. No times. */
function shortDate(from: string, to: string | undefined, usualYear: string): string {
  // Non-breaking spaces: a long date may wrap at " – ", never between day, month and year
  const day = (iso: string) => (
    dayMonth.format(new Date(`${iso}T12:00:00`)).replace("Sept", "Sep").replace(" ", "\u00a0")
  );
  const year = (iso: string) => (yearOf(iso) === usualYear ? "" : `\u00a0${yearOf(iso)}`);

  if (!to || to === from) return day(from) + year(from);
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  if (sameMonth) return `${from.slice(8).replace(/^0/, "")}–${day(to)}${year(to)}`;
  const firstYear = yearOf(from) === yearOf(to) ? "" : year(from);
  return `${day(from)}${firstYear} – ${day(to)}${year(to)}`;
}

/** What an applicant has to know when: apply by, interviews, decision */
function applicationSteps(app: PublicApplication): { label: string; value: string }[] {
  const { opensAt, deadline, interviewsFrom, interviewsTo, decisionBy } = app.dates;
  const year = yearOf(deadline);
  const steps = [];
  if (app.phase === "upcoming") {
    steps.push({ label: "Opens", value: shortDate(opensAt, undefined, year) });
  }
  steps.push({
    label: app.pipeline === "instant" ? "Register by" : "Apply by",
    value: shortDate(deadline, undefined, year),
  });
  if (app.pipeline === "interview" && interviewsFrom) {
    steps.push({ label: "Interviews", value: shortDate(interviewsFrom, interviewsTo, year) });
  }
  if (app.pipeline !== "instant" && decisionBy) {
    steps.push({ label: "Decision", value: `by\u00a0${shortDate(decisionBy, undefined, year)}` });
  }
  return steps;
}

function Steps({ app }: { app: PublicApplication }) {
  return (
    <div class="stack-s">
      <ol class="apply-steps">
        {applicationSteps(app).map((step, i) => (
          <li class={i === 0 ? "is-first" : ""}><span>{step.label}</span><strong>{step.value}</strong></li>
        ))}
      </ol>
      {(app.spots || app.fee) && (
        <div class="facts">
          {app.spots && <div class="fact">Spots<strong>{app.spots}</strong></div>}
          {app.fee && <div class="fact">Participation fee<strong>{formatFee(app.fee)}</strong></div>}
        </div>
      )}
    </div>
  );
}

/** The program dates in one line: date and name, details on the city page */
function ProgramLine({ app }: { app: PublicApplication }) {
  if (!app.schedule.length) return null;
  const year = yearOf(app.dates.deadline);
  const when = (date: ProgramDate) => (
    date.from ? shortDate(date.from, date.to, year) : date.when?.trim() || "TBA"
  );
  return (
    <section class="program-line" aria-labelledby="program-line">
      <h2 id="program-line">Save the dates</h2>
      <ol>
        {app.schedule.map(date => <li><strong>{when(date)}</strong><span>{date.title}</span></li>)}
      </ol>
      {app.schedule.some(isTba) && (
        <p class="muted small">TBA: to be announced, we'll let you know as soon as it's fixed.</p>
      )}
    </section>
  );
}
