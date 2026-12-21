import { useRef, useState, type ReactNode } from "react";
import { localKV } from "../../adapters/chromeStorage";
import { send } from "../../adapters/messaging";
import { aiConfigProblem, PROVIDER_INFO } from "../../core/llm/providerInfo";
import { CLEAR_DATA, errorMessage, EXPORT_DATA, IMPORT_DATA, TEST_AI } from "../../core/messages";
import { PROVIDERS } from "../../core/schemas";
import { validateSettings } from "../../core/settings";
import { createStore } from "../../core/storage";
import type { ProviderId, Settings } from "../../core/types";
import { useSettings } from "../shared/hooks";
import { Button, Notice } from "../shared/ui";

const store = createStore(localKV);

function Group({
  title,
  intro,
  children,
  id,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
  id: string;
}) {
  return (
    <section className="py-7 border-t border-rule first:border-t-0" aria-labelledby={id}>
      <h2 id={id} className="font-serif text-[20px] font-semibold">
        {title}
      </h2>
      {intro && <p className="mt-1 text-pencil leading-relaxed max-w-[60ch]">{intro}</p>}
      <div className="mt-4 grid gap-4">{children}</div>
    </section>
  );
}

function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: ReactNode;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5 max-w-[60ch]">
      <label htmlFor={htmlFor} className="font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="text-[12.5px] text-pencil leading-snug">{hint}</p>}
    </div>
  );
}

function Toggle({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start gap-3 max-w-[60ch]">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => {
          onChange(e.target.checked);
        }}
        className="mt-0.5 size-4 accent-ink"
      />
      <label htmlFor={id} className="leading-snug">
        <span className="font-medium">{label}</span>
        {hint && <span className="block text-[12.5px] text-pencil mt-0.5">{hint}</span>}
      </label>
    </div>
  );
}

const field = "rounded-md bg-sheet ring-1 ring-rule px-2.5 py-1.5 focus:ring-ink outline-none";
const input = `${field} w-full`;

export function App() {
  const stored = useSettings();
  // Bumped after an import so the editor remounts with the imported settings.
  const [generation, setGeneration] = useState(0);
  if (!stored) return <main className="p-8" data-testid="options" />;
  return (
    <Editor
      key={generation}
      initial={stored}
      onReload={() => {
        setGeneration((g) => g + 1);
      }}
    />
  );
}

function Editor({ initial, onReload }: { initial: Settings; onReload: () => void }) {
  const [draft, setDraft] = useState<Settings>(initial);
  const [status, setStatus] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [test, setTest] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Every change saves straight away, so there's no Save button to forget.
  const update = (patch: Partial<Settings>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    const v = validateSettings(next);
    if (!v.ok) {
      setStatus({ tone: "error", text: `Not saved: ${v.error}` });
      return;
    }
    store.saveSettings(v.settings).then(
      () => {
        setStatus({ tone: "info", text: "Saved" });
      },
      (e: unknown) => {
        setStatus({ tone: "error", text: `Couldn't save: ${errorMessage(e)}` });
      },
    );
  };

  const info = PROVIDER_INFO[draft.provider];
  const problem = draft.aiEnabled ? aiConfigProblem(draft) : null;

  const testConnection = () => {
    setTesting(true);
    setTest(null);
    send(TEST_AI, { settings: { ...draft, aiEnabled: true } })
      .then(
        (r) => {
          setTest(
            r.ok
              ? { tone: "info", text: "Connected. The model answered correctly." }
              : { tone: "error", text: r.error ?? "The test failed." },
          );
        },
        (e: unknown) => {
          setTest({ tone: "error", text: errorMessage(e) });
        },
      )
      .finally(() => {
        setTesting(false);
      });
  };

  const exportData = () => {
    send(EXPORT_DATA, {}).then(
      (bundle) => {
        const url = URL.createObjectURL(
          new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = `fineprint-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        setStatus({ tone: "info", text: "Exported. Your API key isn't included in the file." });
      },
      (e: unknown) => {
        setStatus({ tone: "error", text: `Couldn't export: ${errorMessage(e)}` });
      },
    );
  };

  const importData = async (file: File) => {
    try {
      const bundle: unknown = JSON.parse(await file.text());
      await send(IMPORT_DATA, { bundle });
      onReload();
    } catch (e) {
      setStatus({
        tone: "error",
        text: `Couldn't import ${file.name}: ${e instanceof SyntaxError ? "it isn't valid JSON" : errorMessage(e)}`,
      });
    }
  };

  const clear = (what: "cache" | "all") => {
    send(CLEAR_DATA, { what }).then(
      () => {
        setStatus({
          tone: "info",
          text: what === "all" ? "Saved reports and history cleared." : "Saved reports cleared.",
        });
      },
      (e: unknown) => {
        setStatus({ tone: "error", text: errorMessage(e) });
      },
    );
  };

  return (
    <main className="max-w-[760px] mx-auto px-6 py-10" data-testid="options">
      <header className="flex items-baseline gap-4">
        <h1 className="font-serif text-[30px] font-semibold">Fineprint settings</h1>
        {status && (
          <p
            role="status"
            className={`ml-auto text-[13px] ${status.tone === "error" ? "text-redline" : "text-pencil"}`}
            data-testid="save-status"
          >
            {status.text}
          </p>
        )}
      </header>

      <Group
        id="g-you"
        title="About you"
        intro="A sentence about your situation helps the AI explain what each clause means for you. It's only used for AI reviews."
      >
        <Field
          label="About you"
          htmlFor="profile"
          hint="For example: freelance photographer in Lagos, uploads client work, pays yearly."
        >
          <textarea
            id="profile"
            rows={3}
            maxLength={1000}
            className={input}
            value={draft.profile}
            onChange={(e) => {
              update({ profile: e.target.value });
            }}
          />
        </Field>
      </Group>

      <Group
        id="g-ai"
        title="AI review"
        intro="Optional. The offline check works without it. With AI on, only the text of the legal documents and your About you note are sent to the provider you pick."
      >
        <Toggle
          id="aiEnabled"
          label="Use AI for deeper reviews"
          checked={draft.aiEnabled}
          onChange={(v) => {
            update({ aiEnabled: v });
          }}
        />
        <Field label="Provider" htmlFor="provider" hint={info.help}>
          <select
            id="provider"
            className={input}
            value={draft.provider}
            onChange={(e) => {
              update({ provider: e.target.value as ProviderId, model: "", baseUrl: "" });
            }}
          >
            {PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {PROVIDER_INFO[p].label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={info.needsKey ? "API key" : "API key (optional)"}
          htmlFor="apiKey"
          hint="Stored only on this device, never synced."
        >
          <div className="flex gap-2">
            <input
              id="apiKey"
              type={showKey ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              className={input}
              value={draft.apiKey}
              onChange={(e) => {
                update({ apiKey: e.target.value.trim() });
              }}
            />
            <Button
              onClick={() => {
                setShowKey(!showKey);
              }}
              aria-pressed={showKey}
            >
              {showKey ? "Hide" : "Show"}
            </Button>
          </div>
        </Field>
        <Field
          label="Model"
          htmlFor="model"
          hint={info.model ? `Leave empty for ${info.model}.` : undefined}
        >
          <input
            id="model"
            className={input}
            placeholder={info.model}
            value={draft.model}
            onChange={(e) => {
              update({ model: e.target.value });
            }}
          />
        </Field>
        <Field
          label="Base URL"
          htmlFor="baseUrl"
          hint={info.baseUrl ? `Leave empty for ${info.baseUrl}.` : "Required for other providers."}
        >
          <input
            id="baseUrl"
            className={input}
            placeholder={info.baseUrl || "https://…/v1"}
            value={draft.baseUrl}
            onChange={(e) => {
              update({ baseUrl: e.target.value });
            }}
          />
        </Field>
        {problem && <Notice tone="warn">{problem}</Notice>}
        <div className="flex items-center gap-3">
          <Button
            variant="primary"
            onClick={testConnection}
            disabled={testing || !!aiConfigProblem(draft)}
          >
            {testing ? "Testing…" : "Test connection"}
          </Button>
        </div>
        {test && (
          <div data-testid="test-result">
            <Notice tone={test.tone === "error" ? "error" : "info"}>{test.text}</Notice>
          </div>
        )}
      </Group>

      <Group id="g-behaviour" title="On sign-up pages">
        <Toggle
          id="showChip"
          label="Show the Fineprint chip on pages with terms"
          checked={draft.showChip}
          onChange={(v) => update({ showChip: v })}
        />
        <Toggle
          id="autoAnalyze"
          label="Check terms automatically"
          hint="Runs the free offline check as soon as a page asks you to agree."
          checked={draft.autoAnalyze}
          onChange={(v) => update({ autoAnalyze: v })}
        />
        <Toggle
          id="autoAi"
          label="Include the AI review in automatic checks"
          hint="Only when AI review is set up."
          checked={draft.autoAi}
          onChange={(v) => update({ autoAi: v })}
        />
        <Toggle
          id="gateCheckboxes"
          label="Pause before I tick an “I agree” box"
          checked={draft.gateCheckboxes}
          onChange={(v) => update({ gateCheckboxes: v })}
        />
        <Toggle
          id="gateClickwrap"
          label="Also pause on “By signing up you agree” buttons"
          hint="Off by default: intercepting sign-up buttons can upset some sites."
          checked={draft.gateClickwrap}
          onChange={(v) => update({ gateClickwrap: v })}
        />
        <Field label="Pause when the risk is" htmlFor="gateLevel">
          <select
            id="gateLevel"
            className={input}
            value={draft.gateLevel}
            onChange={(e) => update({ gateLevel: e.target.value as Settings["gateLevel"] })}
          >
            <option value="low">Any risk</option>
            <option value="medium">Some risk or higher</option>
            <option value="high">High risk only</option>
          </select>
        </Field>
        <Field
          label="Documents to read per site"
          htmlFor="maxDocs"
          hint="More documents give a fuller picture but take longer."
        >
          <input
            id="maxDocs"
            type="number"
            min={1}
            max={8}
            className={`${field} w-24`}
            value={draft.maxDocs}
            onChange={(e) => update({ maxDocs: Number(e.target.value) })}
          />
        </Field>
      </Group>

      <Group
        id="g-alerts"
        title="Alerts"
        intro="Fineprint watches the terms of sites you accept and tells you when they change."
      >
        <Field label="Check accepted terms for changes" htmlFor="watchFrequency">
          <select
            id="watchFrequency"
            className={input}
            value={draft.watchFrequency}
            onChange={(e) =>
              update({ watchFrequency: e.target.value as Settings["watchFrequency"] })
            }
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="off">Never</option>
          </select>
        </Field>
        <Field label="Tell me about" htmlFor="notifyOn">
          <select
            id="notifyOn"
            className={input}
            value={draft.notifyOn}
            onChange={(e) => update({ notifyOn: e.target.value as Settings["notifyOn"] })}
          >
            <option value="any">Any meaningful change</option>
            <option value="worse">Only changes that are worse for me</option>
          </select>
        </Field>
        <Toggle
          id="highRiskNotify"
          label="Notify me about high-risk sign-ups"
          hint="A system notification when a page you're signing up on is high risk and the chip is hidden."
          checked={draft.highRiskNotify}
          onChange={(v) => update({ highRiskNotify: v })}
        />
        <Toggle
          id="weeklyDigest"
          label="Weekly summary"
          hint="One notification a week with changes, upcoming reminders and new sites."
          checked={draft.weeklyDigest}
          onChange={(v) => update({ weeklyDigest: v })}
        />
        <Toggle
          id="quiet"
          label="Quiet hours"
          hint="Notifications that arrive during quiet hours wait until they end."
          checked={!!draft.quietHours}
          onChange={(v) => {
            if (v) update({ quietHours: { start: "22:00", end: "07:00" } });
            else update({ quietHours: undefined });
          }}
        />
        {draft.quietHours && (
          <div className="flex gap-4 pl-7">
            <Field label="From" htmlFor="qStart">
              <input
                id="qStart"
                type="time"
                className={input}
                value={draft.quietHours.start}
                onChange={(e) =>
                  update({
                    quietHours: { start: e.target.value, end: draft.quietHours?.end ?? "07:00" },
                  })
                }
              />
            </Field>
            <Field label="Until" htmlFor="qEnd">
              <input
                id="qEnd"
                type="time"
                className={input}
                value={draft.quietHours.end}
                onChange={(e) =>
                  update({
                    quietHours: { start: draft.quietHours?.start ?? "22:00", end: e.target.value },
                  })
                }
              />
            </Field>
          </div>
        )}
      </Group>

      <Group id="g-data" title="Your data" intro="Everything Fineprint keeps stays on this device.">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => clear("cache")}>Clear saved reports</Button>
          <Button onClick={() => clear("all")}>Clear reports and history</Button>
          <Button onClick={exportData}>Export data</Button>
          <Button onClick={() => fileRef.current?.click()}>Import data</Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Choose a Fineprint export to import"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importData(f);
              e.target.value = "";
            }}
          />
        </div>
      </Group>
    </main>
  );
}
