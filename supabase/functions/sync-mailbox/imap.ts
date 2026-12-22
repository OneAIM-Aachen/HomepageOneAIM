// Minimal IMAP client: only what sync-mailbox needs to read the inbox.

/** One answer of the server; literals are longer parts such as a whole email */
export type ImapResponse = { line: string; literals: Uint8Array[] };

export class Imap {
  private buf = new Uint8Array(0);
  private tag = 0;
  private enc = new TextEncoder();
  private dec = new TextDecoder();
  private constructor(private conn: Deno.TlsConn) {}

  static async open(hostname: string): Promise<Imap> {
    const imap = new Imap(await Deno.connectTls({ hostname, port: 993 }));
    await imap.readResponse(); // greeting
    return imap;
  }

  private async fill() {
    const chunk = new Uint8Array(64 * 1024);
    const n = await this.conn.read(chunk);
    if (n === null) throw new Error("IMAP connection closed");
    const next = new Uint8Array(this.buf.length + n);
    next.set(this.buf);
    next.set(chunk.subarray(0, n), this.buf.length);
    this.buf = next;
  }

  private async readLine(): Promise<string> {
    for (;;) {
      const i = this.buf.findIndex((b, k) => b === 13 && this.buf[k + 1] === 10);
      if (i >= 0) {
        const line = this.dec.decode(this.buf.subarray(0, i));
        this.buf = this.buf.subarray(i + 2);
        return line;
      }
      await this.fill();
    }
  }

  private async readBytes(n: number): Promise<Uint8Array> {
    while (this.buf.length < n) await this.fill();
    const out = this.buf.slice(0, n);
    this.buf = this.buf.subarray(n);
    return out;
  }

  /** One response incl. literals ({N}\r\n + N bytes). */
  private async readResponse(): Promise<ImapResponse> {
    let line = "";
    const literals: Uint8Array[] = [];
    for (;;) {
      const part = await this.readLine();
      line += part;
      const m = part.match(/\{(\d+)\}$/);
      if (!m) return { line, literals };
      literals.push(await this.readBytes(Number(m[1])));
    }
  }

  private async write(s: string) {
    await this.conn.write(this.enc.encode(s));
  }

  /** Sends a command and returns the server's answers; `onContinue` is the text it may ask for in between */
  async command(cmd: string, onContinue?: () => string): Promise<ImapResponse[]> {
    const tag = `A${++this.tag}`;
    await this.write(`${tag} ${cmd}\r\n`);
    const untagged: ImapResponse[] = [];
    for (;;) {
      const r = await this.readResponse();
      if (r.line.startsWith("+") && onContinue) {
        await this.write(onContinue() + "\r\n");
        continue;
      }
      if (r.line.startsWith(`${tag} `)) {
        if (!r.line.startsWith(`${tag} OK`)) throw new Error(r.line.replace(/^A\d+ /, "IMAP: "));
        return untagged;
      }
      untagged.push(r);
    }
  }

  async login(user: string, pass: string) {
    const bytes = this.enc.encode(`\0${user}\0${pass}`);
    const b64 = btoa(Array.from(bytes, b => String.fromCharCode(b)).join(""));
    await this.command("AUTHENTICATE PLAIN", () => b64);
  }

  async close() {
    try { await this.command("LOGOUT"); } catch { /* ignore */ }
    try { this.conn.close(); } catch { /* ignore */ }
  }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** A date as IMAP searches want it: 5-Jan-2027 */
export const imapDate = (d: Date) => `${d.getUTCDate()}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()}`;

/** The first match in the server's answers, e.g. "7" for /UIDVALIDITY (\d+)/ */
export const findIn = (responses: ImapResponse[], pattern: RegExp) =>
  responses.map(r => r.line.match(pattern)?.[1]).find(Boolean);
