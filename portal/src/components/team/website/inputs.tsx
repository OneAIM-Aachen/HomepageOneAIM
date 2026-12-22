// Inputs that come up in several forms of the Website page.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { IMAGE_ACCEPT, imageUrl } from "../../../lib/images";
import { toast } from "../../ui/Ui";

export function linkProblem(link: string | null): string | undefined {
  const text = link?.trim();
  if (!text || /^https?:\/\/[^\s]+\.[^\s]+$/.test(text)) return undefined;
  return "Please enter a full link (https://…).";
}

/** Address to show a chosen file before it is uploaded */
export function useFileUrl(file: File | null): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file) {
      setUrl(undefined);
      return;
    }
    const fileUrl = URL.createObjectURL(file);
    setUrl(fileUrl);
    return () => URL.revokeObjectURL(fileUrl);
  }, [file]);
  return url;
}

/** `url`: the saved image, `file`: a newly chosen one */
export function ImageField({ label, help, url, file, onFile, onRemove, logo }: {
  label: string; help?: string; url: string | null; file: File | null;
  onFile: (file: File | null) => void; onRemove: () => void; logo?: boolean;
}) {
  const shown = useFileUrl(file) ?? imageUrl(url);
  const choose = (chosen?: File) => {
    if (!chosen) return;
    if (!IMAGE_ACCEPT.split(",").includes(chosen.type)) {
      toast("Please use a JPG, PNG, WebP or SVG image.");
      return;
    }
    onFile(chosen);
  };
  const remove = () => {
    onFile(null);
    onRemove();
  };
  return (
    <div class="field">
      <span class="field__label">{label}</span>
      {help && <span class="field__help">{help}</span>}
      <div class="row">
        {shown && <img class={`web-image ${logo ? "web-image--logo" : ""}`} src={shown} alt="" />}
        <label class="btn btn--secondary btn--sm" style="cursor:pointer">
          {shown ? "Change image" : "Choose image"}
          <input type="file" accept={IMAGE_ACCEPT} style="display:none" onChange={e => {
            const chosen = e.currentTarget.files?.[0];
            e.currentTarget.value = "";   // so the same file can be chosen again
            choose(chosen);
          }} />
        </label>
        {shown && <button type="button" class="btn btn--ghost btn--sm" onClick={remove}>Remove</button>}
      </div>
    </div>
  );
}

/** Buttons to switch on and off (or one of several), with a label like a form field */
export function ChipField({ label, help, children }: { label: string; help?: string; children: ComponentChildren }) {
  return (
    <div class="field">
      <span class="field__label">{label}</span>
      {help && <span class="field__help">{help}</span>}
      <div class="row" style="gap:6px" role="group" aria-label={label}>{children}</div>
    </div>
  );
}

export function ChipButton({ active, onClick, children }: {
  active: boolean; onClick: () => void; children: ComponentChildren;
}) {
  return (
    <button type="button" aria-pressed={active} class={`chip-btn ${active ? "is-active" : ""}`} onClick={onClick}>
      {children}
    </button>
  );
}

/** One button per city, program, …; any number can be chosen */
export function Choices({ options, chosen, onChange }: {
  options: { id: string; name: string }[]; chosen: string[]; onChange: (chosen: string[]) => void;
}) {
  const toggle = (id: string) => onChange(chosen.includes(id) ? chosen.filter(x => x !== id) : [...chosen, id]);
  return (
    <>{options.map(o => <ChipButton active={chosen.includes(o.id)} onClick={() => toggle(o.id)}>{o.name}</ChipButton>)}</>
  );
}

/** Comma-separated list that can be typed freely */
export function ListInput({ value, onChange, placeholder }: {
  value: string[]; onChange: (list: string[]) => void; placeholder: string;
}) {
  const [text, setText] = useState(value.join(", "));
  const type = (typed: string) => {
    setText(typed);
    onChange(typed.split(",").map(x => x.trim()).filter(Boolean));
  };
  return <input class="input" value={text} placeholder={placeholder} onInput={e => type(e.currentTarget.value)} />;
}
