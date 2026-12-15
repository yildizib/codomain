export const seoRubric = {
  metadata: 20,
  headings: 10,
  imageAlternatives: 10,
  canonical: 10,
  socialMetadata: 10,
  structuredData: 10,
  internalReferences: 10,
  mobile: 5,
  languageAndEncoding: 5,
  discovery: 10,
} as const;

export type SeoCriterion = keyof typeof seoRubric;
export type SeoOutcome =
  "critical" | "high" | "medium" | "suggestion" | "pass" | "unevaluated";
export interface SeoFinding {
  criterion: SeoCriterion;
  outcome: SeoOutcome;
  code: string;
  reference?: string;
  line?: number;
  pointsAtStake: number;
}

export function scoreSeoFindings(
  findings: readonly Pick<SeoFinding, "criterion" | "outcome">[],
) {
  let available = 0;
  let earned = 0;
  for (const [criterion, weight] of Object.entries(seoRubric)) {
    const outcomes = findings.filter(
      (finding) => finding.criterion === criterion,
    );
    const evaluated = outcomes.filter(
      ({ outcome }) => outcome !== "unevaluated",
    );
    if (!evaluated.length) continue;
    available += weight;
    if (evaluated.every(({ outcome }) => outcome === "pass")) earned += weight;
  }
  return {
    earned,
    available,
    score: available ? Math.round((earned / available) * 100) : null,
  };
}
