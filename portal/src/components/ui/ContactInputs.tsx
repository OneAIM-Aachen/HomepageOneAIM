// Email and phone fields with checks (see lib/contact.ts), used in the application
// forms, "My profile" on the network site and the team area's profile window.
import { useEffect, useState } from "preact/hooks";
import type { CountryCode } from "libphonenumber-js/max";
import { emailProblem, emailSuggestion, joinPhone, PHONE_COUNTRIES, phoneProblem, splitPhone } from "../../lib/contact";

/** Email field: typo suggestion while typing, domain check when leaving the field */
export function EmailInput({ value, onChange, invalid, placeholder }: {
  value: string; onChange: (v: string) => void; invalid?: boolean; placeholder?: string;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const suggestion = value ? emailSuggestion(value.trim()) : undefined;
  const change = (email: string) => {
    onChange(email);
    setProblem(null);
  };
  const check = async () => setProblem(value.trim() ? await emailProblem(value) : null);
  return (
    <div class="stack-s" style="gap:6px">
      <input class={`input ${invalid || problem ? "input--invalid" : ""}`} type="email" autoComplete="email"
        placeholder={placeholder} value={value} onInput={e => change(e.currentTarget.value)} onBlur={check} />
      {suggestion && (
        <span class="field__hint">
          Did you mean <button type="button" class="link-btn" onClick={() => change(suggestion)}>{suggestion}</button>?
        </span>
      )}
      {problem && !invalid && <span class="field__error">{problem}</span>}
    </div>
  );
}

/** Phone field: country prefix selection + the rest of the number; stores "+49 176 12345678" */
export function PhoneInput({ value, onChange, invalid }: {
  value: string; onChange: (v: string) => void; invalid?: boolean;
}) {
  const initial = splitPhone(value);
  const [country, setCountry] = useState<CountryCode>(initial.country);
  const [national, setNational] = useState(initial.national);
  const [touched, setTouched] = useState(false);
  // value changed from outside (e.g. form reset)
  useEffect(() => {
    if (value === joinPhone(country, national)) return;
    const outside = splitPhone(value, country);
    setCountry(outside.country);
    setNational(outside.national);
  }, [value]);
  const update = (c: CountryCode, n: string) => {
    setCountry(c);
    setNational(n);
    onChange(joinPhone(c, n));
  };
  const problem = touched ? phoneProblem(country, national) : null;
  return (
    <div class="stack-s" style="gap:6px">
      <div class="phone-input">
        <select class={`input ${invalid || problem ? "input--invalid" : ""}`} aria-label="Country code" value={country}
          onChange={e => update(e.currentTarget.value as CountryCode, national)}>
          {PHONE_COUNTRIES.map(c => <option value={c.code}>{c.label}</option>)}
        </select>
        <input class={`input ${invalid || problem ? "input--invalid" : ""}`} type="tel" inputMode="tel"
          autoComplete="tel-national" placeholder={country === "DE" ? "176 12345678" : "Number without country code"}
          value={national} onInput={e => update(country, e.currentTarget.value)}
          onBlur={() => setTouched(true)} />
      </div>
      {problem && !invalid && <span class="field__error">{problem}</span>}
    </div>
  );
}
