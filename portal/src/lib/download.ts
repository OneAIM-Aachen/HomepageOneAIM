// Files the browser creates itself: spreadsheets (CSV), contacts, bank transfers.

export function downloadFile(name: string, content: string, type: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = name;
  link.click();
  // Saving can start a little later (e.g. when the browser asks where to put the file)
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

interface CsvOptions {
  /** "," for Excel in English and most tools, ";" for Excel in German */
  separator?: "," | ";";
  newline?: "\r\n" | "\n";
  /** Mark at the start of the file: Excel then shows umlauts correctly */
  bom?: boolean;
  /** Cells that start like a formula (=, +, -, @) stay plain text; for values typed in by strangers */
  guardFormulas?: boolean;
}

/** Rows (the first one with the column names) → text of a CSV file */
export function toCsv(rows: (string | number)[][], options: CsvOptions = {}): string {
  const { separator = ",", newline = "\r\n", bom = true, guardFormulas = false } = options;
  const cell = (value: string | number) => {
    const text = String(value);
    const safe = guardFormulas && /^[=+\-@\t]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return (bom ? "\uFEFF" : "") + rows.map(row => row.map(cell).join(separator)).join(newline);
}
