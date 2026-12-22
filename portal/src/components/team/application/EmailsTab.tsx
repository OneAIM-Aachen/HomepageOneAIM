// Tab "Emails": the texts of the automatic emails, with a preview.
import { useState } from "preact/hooks";
import { TEMPLATE_LABEL, templatesFor } from "../../../lib/fields";
import { same } from "../../../lib/same";
import { saveApplication } from "../../../lib/store";
import type { Application, EmailTemplate, TemplateKey } from "../../../lib/types";
import { actOk, Field, SaveBar } from "../../ui/Ui";
import { TemplatePreview } from "../EmailPreview";
import { PlaceholderChips } from "./PlaceholderChips";

const SENT_WHEN: Partial<Record<TemplateKey, string>> = {
  confirmation: "right after an applicant submits.",
  invite: "when you invite someone to an interview.",
  acceptance: "when you accept someone.",
};

export function EmailsTab({ app }: { app: Application }) {
  const keys = templatesFor(app.pipeline);
  const [key, setKey] = useState<TemplateKey>(keys[0]!);
  const [drafts, setDrafts] = useState(structuredClone(app.templates));
  const template = drafts[key];
  const change = (patch: Partial<EmailTemplate>) => setDrafts({ ...drafts, [key]: { ...template, ...patch } });

  return (
    <div class="stack">
      <div class="row">
        {keys.map(k => (
          <button class={`chip-btn ${key === k ? "is-active" : ""}`} onClick={() => setKey(k)}>{TEMPLATE_LABEL[k]}</button>
        ))}
      </div>
      <div class="grid-2" style="align-items:start">
        <div class="card stack">
          <Field label="Subject">
            <input class="input" value={template.subject} onInput={e => change({ subject: e.currentTarget.value })} />
          </Field>
          <Field label="Message">
            <textarea class="input" style="min-height:260px" value={template.body}
              onInput={e => change({ body: e.currentTarget.value })} />
          </Field>
          <div class="stack-s">
            <span class="field__help">Placeholders, click to insert:</span>
            <PlaceholderChips template={key} onInsert={p => change({ body: template.body + p })} />
          </div>
        </div>
        <div class="stack-s">
          <TemplatePreview app={app} template={template} person={{ name: "Alex Example" }}
            to="Alex Example <alex@example.com>" />
          <p class="muted small">Sent automatically: {SENT_WHEN[key] ?? "when you reject someone."}</p>
        </div>
      </div>
      <SaveBar dirty={!same(drafts, app.templates)} label="Unsaved email changes" saveLabel="Save emails"
        onSave={() => actOk(() => saveApplication({ ...app, templates: drafts }), "Emails saved")}
        onDiscard={() => setDrafts(structuredClone(app.templates))} />
    </div>
  );
}
