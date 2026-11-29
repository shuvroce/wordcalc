import { VARIABLE_TAG_PREFIX } from "./tags";

const DEBOUNCE_MS = 600;

let listener: (() => void) | null = null;
let attached = false;
let watchingAdds = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const attachedIds = new Set<number>();
const registrations: Array<{ remove: () => void }> = [];

/** `onDataChanged` and `onContentControlAdded` both need WordApi 1.5. */
export function autoRecalcSupported(): boolean {
  return Office.context.requirements.isSetSupported("WordApi", "1.5");
}

async function schedule(): Promise<void> {
  if (timer !== undefined) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = undefined;
    listener?.();
  }, DEBOUNCE_MS);
}

async function attachToNewControls(): Promise<void> {
  await Word.run(async (context) => {
    const collection = context.document.body.contentControls;
    collection.load("items/id,items/tag");
    await context.sync();

    const fresh = collection.items.filter(
      (control) =>
        typeof control.tag === "string" &&
        control.tag.startsWith(VARIABLE_TAG_PREFIX) &&
        !attachedIds.has(control.id),
    );
    if (fresh.length === 0) return;

    for (const control of fresh) {
      attachedIds.add(control.id);
      registrations.push(control.onDataChanged.add(schedule));
      control.track();
    }
    await context.sync();
  });
}

/**
 * Starts recalculating whenever a variable's text changes.
 *
 * Returns false when the Word build is too old for content-control events, in
 * which case the pane falls back to recalculating on open and on demand.
 */
export async function attachAutoRecalc(onChange: () => void): Promise<boolean> {
  listener = onChange;
  if (!autoRecalcSupported()) return false;
  if (attached) return true;

  attached = true;
  await attachToNewControls();

  if (!watchingAdds) {
    await Word.run(async (context) => {
      registrations.push(
        context.document.onContentControlAdded.add(async () => {
          try {
            await attachToNewControls();
          } catch {
            // The document may be closing; the next attach will retry.
          }
        }),
      );
      await context.sync();
    });
    watchingAdds = true;
  }

  return true;
}

export async function detachAutoRecalc(): Promise<void> {
  listener = null;
  attached = false;
  attachedIds.clear();

  for (const registration of registrations) {
    try {
      registration.remove();
    } catch {
      // The control may already be gone; nothing to clean up.
    }
  }
  registrations.length = 0;
  watchingAdds = false;

  if (timer !== undefined) {
    clearTimeout(timer);
    timer = undefined;
  }
  await Promise.resolve();
}
