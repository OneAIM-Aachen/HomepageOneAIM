// Answers of the edge functions: JSON that a page on any address may read.

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

/** The message of a caught error, cut to a length that fits a log column */
export const errText = (e: unknown, max = 500) => String(e instanceof Error ? e.message : e).slice(0, max);
