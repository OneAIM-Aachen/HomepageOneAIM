// Checks for email addresses and phone numbers entered by people.
// • Email: format, typo suggestions for common providers ("gmial.com" → "gmail.com"),
//   and whether the domain exists and receives email (DNS lookup of the domain only,
//   via Cloudflare's public DNS; the address itself is never sent anywhere).
// • Phone: country prefix + number, checked with Google's phone number rules
//   (libphonenumber); stored in international form, e.g. "+49 176 12345678".
import {
  getCountries, getCountryCallingCode, parsePhoneNumberFromString, validatePhoneNumberLength, type CountryCode,
} from "libphonenumber-js/max";
import { EMAIL_RE } from "./fields";

const COMMON_DOMAINS = [
  "gmail.com", "googlemail.com", "gmx.de", "gmx.net", "gmx.at", "gmx.ch", "web.de", "t-online.de", "freenet.de",
  "posteo.de", "mail.de", "yahoo.com", "yahoo.de", "hotmail.com", "hotmail.de", "outlook.com", "outlook.de",
  "live.com", "live.de", "icloud.com", "me.com", "mac.com", "protonmail.com", "proton.me",
  "rwth-aachen.de", "tum.de", "campus.lmu.de", "lmu.de", "stud.uni-frankfurt.de", "uni-frankfurt.de",
];

/** How many letters differ (added, left out, changed or two swapped) */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const changed = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + changed);
      const swapped = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      if (swapped) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  }
  return d[a.length]![b.length]!;
}

/** "lucas@gmial.con" → "lucas@gmail.com"; undefined when nothing looks mistyped */
export function emailSuggestion(email: string): string | undefined {
  const at = email.lastIndexOf("@");
  if (at < 1) return undefined;
  const domain = email.slice(at + 1).toLowerCase();
  if (!domain || COMMON_DOMAINS.includes(domain)) return undefined;
  let best: string | undefined, bestD = 3;
  for (const c of COMMON_DOMAINS) {
    const dd = distance(domain, c);
    if (dd > 0 && dd < bestD && dd <= (c.length >= 8 ? 2 : 1)) {
      best = c;
      bestD = dd;
    }
  }
  return best ? `${email.slice(0, at)}@${best}` : undefined;
}

const domainCache = new Map<string, Promise<"ok" | "missing" | "no_mail" | "unknown">>();

async function dns(name: string, type: "MX" | "A" | "AAAA"): Promise<{ Status: number; Answer?: unknown[] }> {
  const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, {
    headers: { Accept: "application/dns-json" }, signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error("dns");
  return res.json();
}

/** Whether the email's domain exists and can receive email. "unknown" when the check itself failed. */
export function checkEmailDomain(email: string): Promise<"ok" | "missing" | "no_mail" | "unknown"> {
  const domain = email.slice(email.lastIndexOf("@") + 1).trim().toLowerCase();
  if (!domain || !domain.includes(".")) return Promise.resolve("unknown");
  if (!domainCache.has(domain)) {
    domainCache.set(domain, (async () => {
      try {
        const mx = await dns(domain, "MX");
        if (mx.Status === 3) return "missing";                     // NXDOMAIN: the domain doesn't exist
        if (mx.Status !== 0) return "unknown";
        if (mx.Answer?.length) return "ok";
        const a = await dns(domain, "A");                          // no MX: mail goes to the domain itself, if it exists
        if (a.Answer?.length) return "ok";
        const aaaa = await dns(domain, "AAAA");
        return aaaa.Answer?.length ? "ok" : "no_mail";
      } catch {
        return "unknown";
      }
    })());
  }
  return domainCache.get(domain)!;
}

/** Error text for an email address (format + domain), or null when it's fine or couldn't be checked */
export async function emailProblem(email: string): Promise<string | null> {
  const e = email.trim();
  if (!EMAIL_RE.test(e)) return "Please enter a valid email address.";
  const domain = e.slice(e.lastIndexOf("@") + 1);
  const result = await checkEmailDomain(e);
  if (result === "missing") return `The domain “${domain}” doesn't exist. Please check the part after the @.`;
  if (result === "no_mail") return `“${domain}” can't receive emails. Please check the address.`;
  return null;
}

// ── Phone ──────────────────────────────────────────────────────────────────

const regionNames = "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
const countryName = (c: CountryCode) => regionNames?.of(c) ?? c;
const FIRST: CountryCode[] = ["DE", "AT", "CH", "NL", "BE", "FR", "LU", "IT", "ES", "GB", "PL", "US"];

/** Country options for the prefix selection: frequent ones first, then A–Z */
export const PHONE_COUNTRIES: { code: CountryCode; label: string }[] = (() => {
  const option = (c: CountryCode) => ({ code: c, label: `${countryName(c)} (+${getCountryCallingCode(c)})` });
  const rest = getCountries().filter(c => !FIRST.includes(c)).map(option);
  return [...FIRST.map(option), ...rest.sort((a, b) => a.label.localeCompare(b.label))];
})();

/** Splits a stored number ("+49 176 …") into country and the rest; unknown formats keep their text */
export function splitPhone(value: string | undefined, fallback: CountryCode = "DE"): { country: CountryCode; national: string } {
  const v = (value ?? "").trim();
  if (!v) return { country: fallback, national: "" };
  const p = parsePhoneNumberFromString(v, fallback);
  if (p?.country) return { country: p.country, national: p.formatInternational().replace(/^\+\d+\s*/, "") };
  return { country: fallback, national: v.replace(/^\+\d+\s*/, "") };
}

/** Country + rest → international form for storing ("+49 176 12345678"), or the raw text if it can't be parsed */
export function joinPhone(country: CountryCode, national: string): string {
  const n = national.trim();
  if (!n) return "";
  const p = parsePhoneNumberFromString(n, country);
  return p ? p.formatInternational() : `+${getCountryCallingCode(country)} ${n}`;
}

/** A stored number for display: German mobile numbers as "+49 151 12345678" (the library writes "+49 1511 2345678"),
 *  others in the library's international grouping; unknown formats keep their text */
export function formatPhone(value: string | undefined): string | undefined {
  const p = value?.trim() ? parsePhoneNumberFromString(value.trim()) : undefined;
  if (!p?.isValid()) return value;
  const nsn = p.nationalNumber;
  return p.country === "DE" && /^1[5-7]/.test(nsn) ? `+49 ${nsn.slice(0, 3)} ${nsn.slice(3)}` : p.formatInternational();
}

/** Error text for a phone number, or null when it's valid (or empty) */
export function phoneProblem(country: CountryCode, national: string): string | null {
  const n = national.trim();
  if (!n) return null;
  if (/[^\d\s()+\-./]/.test(n)) return "Please use digits only.";
  const len = validatePhoneNumberLength(n, country);
  if (len === "TOO_SHORT") return "This number looks too short. Please check it.";
  if (len === "TOO_LONG") return "This number looks too long. Please check it.";
  const p = parsePhoneNumberFromString(n, country);
  if (!p?.isValid()) {
    return `This doesn't look like a valid number for ${countryName(country)}. Please check the country and the number.`;
  }
  return null;
}

/** Same check for a stored international number ("+49 …") */
export function storedPhoneProblem(value: string | undefined): string | null {
  const { country, national } = splitPhone(value);
  return phoneProblem(country, national);
}
