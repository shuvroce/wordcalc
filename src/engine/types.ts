/**
 * A value a formula can produce. Errors are thrown rather than represented as
 * values, so they propagate through nested expressions without special casing.
 */
export type Scalar = number | string | boolean;
