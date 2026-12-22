// What someone studies and where, as shown in the tables with applicants.
import type { Person } from "../../../lib/types";

/** "3. sem."; empty for "Not applicable" or if nothing is given */
export function semesterText(person: Pick<Person, "semester">, unit = "sem."): string {
  const { semester } = person;
  return semester && /^\d/.test(semester) ? `${semester}. ${unit}` : "";
}

/** Content of the table cell. `details`: with semester and degree */
export function StudyCell({ person, details }: { person: Person; details?: boolean }) {
  const universities = person.universities.join(", ");
  // The universities come first even if there are none, so the line starts with " · 3. sem."
  const line = details ? [universities, ...semesterAndDegree(person)].join(" · ") : universities;
  return (
    <>
      <span style="color:var(--color-text-heading)">{person.studyPrograms.join(", ") || "–"}</span>
      <br />
      <span class="muted small">{line}</span>
    </>
  );
}

const semesterAndDegree = (person: Person): string[] =>
  [semesterText(person), person.degree ?? ""].filter(Boolean);
