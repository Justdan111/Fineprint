import { useCallback, useEffect, useState, type FormEvent } from "react";
import { send } from "../../../adapters/messaging";
import {
  CREATE_REMINDER,
  DATA_CHANGED,
  DELETE_REMINDER,
  errorMessage,
  GET_REMINDERS,
  handle,
} from "../../../core/messages";
import type { Flag, Reminder } from "../../../core/types";
import { DAY_MS, defaultReminderTime, formatDate } from "../../../core/util/time";
import { usePanelMessages } from "../../shared/hooks";
import { Button, Notice } from "../../shared/ui";

const toDateInput = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** 9:00 local time on the chosen day. */
const fromDateInput = (v: string) => new Date(`${v}T09:00:00`).getTime();

/**
 * The form asks when the trial ends or the plan renews; the reminder fires the day before,
 * so the notification can honestly say "converts tomorrow".
 */
export function ReminderForm({
  origin,
  initial,
  onDone,
  onCancel,
}: {
  origin: string;
  initial: { title: string; endsAt: number; note?: string; flagId?: string; id?: string };
  onDone: () => void;
  onCancel?: () => void;
}) {
  const [date, setDate] = useState(toDateInput(initial.endsAt));
  const [note, setNote] = useState(initial.note ?? "");
  const [title, setTitle] = useState(initial.title);
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const endsAt = fromDateInput(date);
    if (Number.isNaN(endsAt)) {
      setError("Pick a date.");
      return;
    }
    const r: Reminder = {
      id: initial.id ?? crypto.randomUUID(),
      origin,
      title: title.trim() || initial.title,
      when: Math.max(endsAt - DAY_MS, Date.now() + 60_000),
      done: false,
    };
    if (note.trim()) r.note = note.trim();
    if (initial.flagId) r.flagId = initial.flagId;
    send(CREATE_REMINDER, r).then(onDone, (err: unknown) => {
      setError(errorMessage(err));
    });
  };
  const id = initial.id ?? initial.flagId ?? "new";
  return (
    <form
      onSubmit={submit}
      className="mt-3 grid gap-2.5 bg-paper rounded-md px-3 py-3 ring-1 ring-rule"
      data-testid="reminder-form"
    >
      <div className="grid gap-1">
        <label htmlFor={`rt-${id}`} className="text-[13px] font-medium">
          What to remember
        </label>
        <input
          id={`rt-${id}`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="rounded-md bg-sheet ring-1 ring-rule px-2.5 py-1.5 outline-none focus:ring-ink"
        />
      </div>
      <div className="grid gap-1">
        <label htmlFor={`rd-${id}`} className="text-[13px] font-medium">
          Ends or renews on
        </label>
        <input
          id={`rd-${id}`}
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-md bg-sheet ring-1 ring-rule px-2.5 py-1.5 outline-none focus:ring-ink w-44"
        />
        <p className="text-[12.5px] text-pencil">Fineprint reminds you the day before, at 9:00.</p>
      </div>
      <div className="grid gap-1">
        <label htmlFor={`rn-${id}`} className="text-[13px] font-medium">
          Note (optional)
        </label>
        <input
          id={`rn-${id}`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Cancel in Account > Billing"
          className="rounded-md bg-sheet ring-1 ring-rule px-2.5 py-1.5 outline-none focus:ring-ink"
        />
      </div>
      {error && <p className="text-[12.5px] text-redline">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" variant="primary">
          {initial.id ? "Save reminder" : "Set reminder"}
        </Button>
        <Button onClick={onCancel ?? onDone}>Cancel</Button>
      </div>
    </form>
  );
}

/** "Remind me" under a Money flag (spec §4.7 B). */
export function RemindMe({ flag, origin }: { flag: Flag; origin: string }) {
  // The default end date is worked out when the form opens (Date.now() can't run during render).
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  if (!flag.remindable) return null;
  if (saved)
    return (
      <p className="mt-2 text-[13px] text-signoff">Reminder set. It's in the Reminders tab.</p>
    );
  if (endsAt === null)
    return (
      <Button
        className="mt-2.5"
        onClick={() => {
          const now = Date.now();
          // defaultReminderTime is the day before the period ends; the form asks for the end.
          setEndsAt(
            defaultReminderTime(now, flag.suggestedDays) +
              (flag.suggestedDays === undefined ? 0 : DAY_MS),
          );
        }}
      >
        Remind me
      </Button>
    );
  return (
    <ReminderForm
      origin={origin}
      initial={{ title: flag.title, endsAt, flagId: flag.id }}
      onDone={() => {
        setEndsAt(null);
        setSaved(true);
      }}
      onCancel={() => {
        setEndsAt(null);
      }}
    />
  );
}

export function Reminders() {
  const [items, setItems] = useState<Reminder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const load = useCallback(() => {
    send(GET_REMINDERS, {}).then(setItems, (e: unknown) => {
      setError(errorMessage(e));
    });
  }, []);
  useEffect(load, [load]);
  usePanelMessages(
    () => [
      handle(DATA_CHANGED, ({ what }) => {
        if (what === "reminders") load();
        return { ok: true };
      }),
    ],
    [load],
  );
  const remove = (id: string) => {
    send(DELETE_REMINDER, { id }).then(load, (e: unknown) => {
      setError(errorMessage(e));
    });
  };
  const upcoming = items?.filter((r) => !r.done) ?? [];
  const past = items?.filter((r) => r.done) ?? [];
  return (
    <div data-testid="reminders">
      <h1 className="font-serif text-[22px]">Reminders</h1>
      {error && <Notice tone="error">{error}</Notice>}
      {items && !items.length && (
        <p className="mt-3 text-pencil leading-relaxed">
          No reminders. Use "Remind me" on a free trial or renewal clause, and Fineprint will tell
          you the day before it ends.
        </p>
      )}
      <ul className="mt-4 grid gap-2">
        {[...upcoming, ...past].map((r) => (
          <li
            key={r.id}
            className={`bg-sheet ring-1 ring-rule rounded-md px-3 py-2.5 ${r.done ? "opacity-60" : ""}`}
            data-testid="reminder"
          >
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <span className="block font-medium">{r.title}</span>
                <span className="block text-[12.5px] text-pencil">
                  {`${new URL(r.origin).host}, ${r.done ? "reminded" : "reminds you"} ${formatDate(r.when)}`}
                </span>
                {r.note && <span className="block text-[13px] mt-0.5">{r.note}</span>}
              </div>
              {!r.done && (
                <Button variant="link" onClick={() => setEditing(editing === r.id ? null : r.id)}>
                  Edit
                </Button>
              )}
              <Button
                variant="link"
                aria-label={`Delete reminder ${r.title}`}
                onClick={() => remove(r.id)}
              >
                Delete
              </Button>
            </div>
            {editing === r.id && (
              <ReminderForm
                origin={r.origin}
                initial={{
                  id: r.id,
                  title: r.title,
                  endsAt: r.when + DAY_MS,
                  ...(r.note ? { note: r.note } : {}),
                  ...(r.flagId ? { flagId: r.flagId } : {}),
                }}
                onDone={() => {
                  setEditing(null);
                  load();
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
