// Brevo, the service that delivers our emails.

const BREVO_URL = "https://api.brevo.com/v3/smtp/email";

/** Sends one email; `message` is Brevo's own format (sender, to, subject, htmlContent, …) */
export const postToBrevo = (apiKey: string, message: Record<string, unknown>) =>
  fetch(BREVO_URL, {
    method: "POST",
    headers: { "api-key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(message),
  });
