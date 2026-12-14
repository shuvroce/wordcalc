import type { CalcFormat, Scalar } from "../engine";

// Word content control IDs arrive from the COM add-in as strings.
export interface VariableField {
  id: string;
  name: string;
  text: string;
  value: Scalar;
}

export interface CalcField {
  id: string;
  text: string;
  expression: string | null;
  name?: string;
  format: CalcFormat;
  hasMeta: boolean;
}

export interface ScanResult {
  variables: VariableField[];
  calculations: CalcField[];
}
