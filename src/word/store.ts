import { parseFormat, type CalcFormat } from "../engine";

export const SETTINGS_KEY = "wordcalc.v1";
export const STORE_VERSION = 1;

export interface CalcMeta {
  expression: string;
  name?: string;
  format: CalcFormat;
}

export interface Store {
  version: number;
  /** Keyed by content control id, which is stable for the life of the control. */
  calcs: Record<string, CalcMeta>;
}

export function emptyStore(): Store {
  return { version: STORE_VERSION, calcs: {} };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseStore(raw: unknown): Store {
  if (typeof raw !== "string" || raw.trim() === "") return emptyStore();

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return emptyStore();
  }

  if (!isRecord(parsed) || !isRecord(parsed.calcs)) return emptyStore();

  const calcs: Record<string, CalcMeta> = {};
  for (const [id, value] of Object.entries(parsed.calcs)) {
    if (!isRecord(value) || typeof value.expression !== "string") continue;
    const meta: CalcMeta = {
      expression: value.expression,
      format: parseFormat(value.format),
    };
    if (typeof value.name === "string" && value.name.trim() !== "") {
      meta.name = value.name.trim();
    }
    calcs[id] = meta;
  }

  return { version: STORE_VERSION, calcs };
}

export async function readStore(context: Word.RequestContext): Promise<Store> {
  const settings = context.document.settings;
  const setting = settings.getItemOrNullObject(SETTINGS_KEY);
  setting.load("value");
  await context.sync();

  if (setting.isNullObject) return emptyStore();
  return parseStore(setting.value);
}

/** Queues the write; the caller is responsible for `context.sync()`. */
export function writeStore(context: Word.RequestContext, store: Store): void {
  store.version = STORE_VERSION;
  context.document.settings.add(SETTINGS_KEY, JSON.stringify(store));
}

export function getCalcMeta(store: Store, controlId: number): CalcMeta | undefined {
  return store.calcs[String(controlId)];
}

export function setCalcMeta(store: Store, controlId: number, meta: CalcMeta): void {
  store.calcs[String(controlId)] = meta;
}

export function removeCalcMeta(store: Store, controlId: number): void {
  delete store.calcs[String(controlId)];
}
