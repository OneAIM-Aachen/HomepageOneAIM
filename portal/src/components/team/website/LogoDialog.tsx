// Logo of an AIM Connect partner: upload one or take one we already have.
import { useEffect, useState } from "preact/hooks";
import { IMAGE_ACCEPT, uploadImage } from "../../../lib/images";
import type { WebsiteData } from "../../../lib/website";
import { act, Modal } from "../../ui/Ui";

interface Logo { name: string; url: string }

/** `wide`: the name written out, not a symbol. `folder`: where an uploaded logo goes. */
export function LogoDialog({ data, name, url, wide: savedWide, folder, onClose, onSave }: {
  data: WebsiteData; name: string; url: string | null; wide: boolean; folder: string;
  onClose: () => void; onSave: (url: string | null, wide: boolean) => void;
}) {
  const [wide, setWide] = useState(savedWide);
  const [busy, setBusy] = useState(false);
  const known: Logo[] = [...data.website_partners, ...data.website_batch_partners]
    .filter(p => p.logo_url)
    .map(p => ({ name: p.name.trim(), url: p.logo_url! }));

  const upload = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    const uploaded = await act(() => uploadImage(file, folder, name || "logo"));
    setBusy(false);
    if (uploaded) onSave(uploaded, wide);
  };
  const changeWide = (checked: boolean) => {
    setWide(checked);
    if (url) onSave(url, checked);
  };
  return (
    <Modal title="Logo" onClose={onClose} wide>
      <div class="row" style="gap:12px; flex-wrap:wrap">
        <label class="btn btn--secondary btn--sm">
          {busy ? "Uploading…" : "Upload a logo"}
          <input type="file" accept={IMAGE_ACCEPT} hidden disabled={busy} onChange={e => upload(e.currentTarget.files?.[0])} />
        </label>
        {url && (
          <button type="button" class="btn btn--ghost btn--sm" onClick={() => onSave(null, wide)}>Remove logo</button>
        )}
        <label class="check">
          <input type="checkbox" checked={wide} onChange={e => changeWide(e.currentTarget.checked)} />
          <span>Wide logo (the name written out, not a symbol)</span>
        </label>
      </div>
      <span class="field__help">
        SVG or PNG with a transparent or white background. Or take one we already have:
      </span>
      <LogoPicker logos={known} value={url} onPick={picked => onSave(picked, wide)} />
    </Modal>
  );
}

/** Equal for copies of the same file; the address itself when the file can't be loaded */
async function fingerprint(url: string): Promise<string> {
  try {
    const file = await (await fetch(url)).arrayBuffer();
    const hash = await crypto.subtle.digest("SHA-1", file);
    return Array.from(new Uint8Array(hash), byte => byte.toString(16)).join("");
  } catch {
    return url;
  }
}

/** Finds copies: address of a logo → address of the first logo with the same file */
function useFirstCopies(urls: string[]): Map<string, string> {
  const [firstCopyOf, setFirstCopyOf] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    let closed = false;
    Promise.all(urls.map(fingerprint)).then(prints => {
      if (!closed) setFirstCopyOf(new Map(urls.map((url, i) => [url, urls[prints.indexOf(prints[i]!)]!])));
    });
    return () => { closed = true; };
  }, []);
  return firstCopyOf;
}

/** Logos we already have: each company once, really different versions side by side */
function LogoPicker({ logos, value, onPick }: { logos: Logo[]; value: string | null; onPick: (url: string) => void }) {
  const [search, setSearch] = useState("");
  const firstCopyOf = useFirstCopies([...new Set(logos.map(l => l.url))]);
  const withoutCopies = (url: string) => firstCopyOf.get(url) ?? url;

  const companies = new Map<string, { name: string; urls: Set<string> }>();
  for (const { name, url } of logos) {
    const key = name.toLowerCase();
    if (!companies.has(key)) companies.set(key, { name, urls: new Set() });
    companies.get(key)!.urls.add(withoutCopies(url));
  }
  const shown = [...companies.values()]
    .filter(c => c.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  const isChosen = (url: string) => !!value && withoutCopies(value) === url;
  return (
    <div class="logo-picker stack-s">
      <input class="input" style="max-width:340px" placeholder="Search by name…" value={search}
        onInput={e => setSearch(e.currentTarget.value)} autoFocus />
      <div class="logo-picker__grid">
        {shown.flatMap(({ name, urls }) => [...urls].map((url, i) => (
          <button type="button" class={`logo-version ${isChosen(url) ? "is-active" : ""}`} title={name}
            onClick={() => onPick(url)}>
            <img src={url} alt="" loading="lazy" />
            <span>{name}{urls.size > 1 ? ` (${i + 1})` : ""}</span>
          </button>
        )))}
        {!shown.length && <span class="muted small">No logo with this name.</span>}
      </div>
    </div>
  );
}
