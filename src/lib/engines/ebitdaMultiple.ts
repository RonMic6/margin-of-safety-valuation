export interface MultipleInputs {
  baseEbitda: number;
  ebitdaGrowth: number;
  multiple: number;
}

/** שווי פעילות = EBITDA חזוי לשנה הבאה × מכפיל. */
export function runEbitdaMultiple(i: MultipleInputs): { ev: number; forwardEbitda: number } {
  const forwardEbitda = i.baseEbitda * (1 + i.ebitdaGrowth);
  return { ev: forwardEbitda * i.multiple, forwardEbitda };
}
