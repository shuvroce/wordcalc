import { recalculateDocument } from "../word";

/**
 * Ribbon command entry point.
 *
 * This runs in its own short-lived runtime (the add-in does not use a shared
 * runtime), which is enough for a one-shot scan-evaluate-write pass. Keeping it
 * here means the Recalculate button works even when the task pane is closed.
 */
async function recalculate(event: Office.AddinCommands.Event): Promise<void> {
  try {
    const result = await recalculateDocument();
    if (result.updated === 0 && result.problems.length === 0) {
      console.log("WordCalc: everything was already up to date.");
    }
  } catch (error) {
    console.error("WordCalc recalculation failed", error);
  } finally {
    event.completed();
  }
}

Office.onReady(() => {
  Office.actions.associate("recalculate", recalculate);
});
