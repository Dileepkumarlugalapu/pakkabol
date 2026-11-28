import { ExtractedField, Party, PartyCommitments, PriceBasis } from './schema';

const CLAUSE_SPLIT_RE =
  /(?<=[.!?;])\s+|\s+(?:and|but|lekin|aur|par)\s+|\s+(?=without\b)|(?<!\bif\s+needed|\bif\s+necessary|\bif\s+required|\bwhen\s+needed),\s+/i;

const AMBIGUOUS_PHRASES = [
  "we'll see",
  'we will see',
  'do the usual',
  'fix everything',
  'about that much',
  'dekh lenge',
  'baad mein dekhenge',
  'jo bhi lagega',
  'sab theek kar dena',
];

interface TargetRule {
  tag: string;
  patterns: RegExp[];
}

const REPAIR_TARGETS: TargetRule[] = [
  { tag: 'pipe_replacement', patterns: [/\b(?:leaking\s+)?pipes?\b/i, /\bpipeline\b/i] },
  { tag: 'tap_replacement', patterns: [/\btaps?\b/i, /\bfaucet\b/i, /\bnal\b/i] },
  { tag: 'valve_replacement', patterns: [/\bvalves?\b/i, /\bstopcock\b/i] },
  { tag: 'fittings_replacement', patterns: [/\b(?:other\s+)?fittings?\b/i, /\bjoints?\b/i, /\bconnectors?\b/i] },
  { tag: 'sink_repair', patterns: [/\bsink\b/i, /\bwashbasin\b/i] },
];

const EXCLUSION_TARGETS: TargetRule[] = [
  { tag: 'granite_cutting', patterns: [/\bgranite\b/i, /\bslab\b/i, /\bcountertop\b/i, /\bmarble\b/i] },
  { tag: 'tile_damage', patterns: [/\btiles?\b/i, /\bwall\b/i] },
  { tag: 'tap_replacement', patterns: [/\btaps?\b/i, /\bfaucet\b/i, /\bnal\b/i] },
  { tag: 'valve_replacement', patterns: [/\bvalves?\b/i] },
  { tag: 'pipe_replacement', patterns: [/\bpipes?\b/i, /\bpipeline\b/i] },
  { tag: 'sink_repair', patterns: [/\bsink\b/i, /\bwashbasin\b/i] },
  { tag: 'other_fittings', patterns: [/\banything\s+else\b/i, /\bother\s+fittings?\b/i, /\bextra\s+work\b/i] },
];

const NEGATION_RE =
  /\b(?:don't|dont|do\s+not|doesn't|does\s+not|didn't|did\s+not|won't|will\s+not|cannot|can't|cant|shouldn't|should\s+not|mustn't|must\s+not|needn't|need\s+not|never|no\s+need|no|not|without|avoid|mat|nahi|nahin|mana)\b/i;
const CONDITIONAL_RE =
  /\b(?:may|might|if\s+needed|if\s+necessary|if\s+it\s+is\s+damaged|possibly|agar\s+zaroorat|ho\s+sakta)\b/i;
const REPAIR_VERB_RE = /\b(?:replace|fix|repair|change|install|badal|theek|karna|karenge|kar\s+do)\b/i;
const INVASIVE_VERB_RE =
  /\b(?:cut(?:ting)?|break(?:ing)?|drill(?:ing)?|damag(?:e|ing)|remov(?:e|ing)|tod|kaat|katna)\b/i;

const PRICE_CONTEXT_RE =
  /(?:₹|rs\.?|inr|rupees|rupaye|\/-|\btotal\b|\blabour\b|\bmajdoori\b|\bcost\b|\bprice\b|\bestimate\b|\bmax(?:imum)?\b|\bunder\b|\bwithin\b|\baround\b|\babout\b|\bapprox\b|\blagbhag\b|\bcharge\b|\bbudget\b)/i;

function splitClauses(text: string): string[] {
  return text
    .split(CLAUSE_SPLIT_RE)
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
}

function uniquePush(arr: string[], item: string): void {
  if (!arr.includes(item)) {
    arr.push(item);
  }
}

export function findAmbiguousPhrase(text: string): string | null {
  const lower = text.toLowerCase();
  for (const phrase of AMBIGUOUS_PHRASES) {
    if (lower.includes(phrase)) {
      return phrase;
    }
  }
  return null;
}

function normalizeSpokenNumbers(text: string): string {
  return text
    .replace(/\b(?:one\s+thousand\s+five\s+hundred|fifteen\s+hundred)\b/gi, '1500')
    .replace(/\b(?:one\s+thousand\s+eight\s+hundred|eighteen\s+hundred)\b/gi, '1800')
    .replace(/\b(?:two\s+thousand\s+five\s+hundred|twenty[\s-]five\s+hundred)\b/gi, '2500')
    .replace(/\b(?:twelve\s+hundred|one\s+thousand\s+two\s+hundred)\b/gi, '1200')
    .replace(/\b(?:one\s+thousand)\b/gi, '1000')
    .replace(/\b(?:two\s+thousand)\b/gi, '2000')
    .replace(/\b(?:three\s+thousand)\b/gi, '3000')
    .replace(/\b(?:five\s+hundred)\b/gi, '500')
    .replace(/\b(?:eight\s+hundred)\b/gi, '800');
}

function extractAmount(clauses: string[]): {
  amount: ExtractedField<number | null>;
  isCap: ExtractedField<boolean>;
} {
  let fallbackMatch: { numeric: number; clause: string; isVague: boolean; isCap: boolean } | null = null;

  for (const rawClause of clauses) {
    const clause = normalizeSpokenNumbers(rawClause);
    if (!PRICE_CONTEXT_RE.test(clause)) {
      continue;
    }
    // Strip dimension measurements like 100mm, 15cm, 2inch before matching price
    const cleaned = clause.replace(/\b\d+\s*(?:mm|cm|m|inch|inches|ft|kg|ml)\b/gi, '');
    const match = cleaned.match(
      /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{3})+|\d{3,6})(?:\s*(?:\/-|rupees|rupaye|rs))?/i
    );
    if (match) {
      const numeric = Number(match[1].replace(/,/g, ''));
      if (!Number.isNaN(numeric) && numeric > 0) {
        const hasCurrency = /(?:₹|rs\.?|inr|rupees|rupaye|\/-)/i.test(cleaned);
        const isVague = /\b(?:around|about|approx|approximately|roughly|lagbhag|estimate)\b/i.test(clause);
        const isCap =
          /\b(?:max|maximum|under|within|at\s+most|not\s+(?:more\s+than|exceed)|should\s+not\s+exceed|se\s+zyada\s+nahi|se\s+kam)\b/i.test(
            clause
          );
        if (hasCurrency) {
          return {
            amount: {
              value: numeric,
              confidence: isVague ? 'conditional' : 'explicit',
              sourcePhrase: rawClause,
            },
            isCap: {
              value: isCap,
              confidence: isCap ? 'explicit' : 'missing',
              sourcePhrase: isCap ? rawClause : null,
            },
          };
        }
        if (!fallbackMatch) {
          fallbackMatch = { numeric, clause: rawClause, isVague, isCap };
        }
      }
    }
  }

  if (fallbackMatch) {
    return {
      amount: {
        value: fallbackMatch.numeric,
        confidence: fallbackMatch.isVague ? 'conditional' : 'explicit',
        sourcePhrase: fallbackMatch.clause,
      },
      isCap: {
        value: fallbackMatch.isCap,
        confidence: fallbackMatch.isCap ? 'explicit' : 'missing',
        sourcePhrase: fallbackMatch.isCap ? fallbackMatch.clause : null,
      },
    };
  }

  return {
    amount: { value: null, confidence: 'missing', sourcePhrase: null },
    isCap: { value: false, confidence: 'missing', sourcePhrase: null },
  };
}

export function extractCommitments(party: Party, rawTranscript: string): PartyCommitments {
  const trimmed = rawTranscript.trim();
  const clauses = splitClauses(trimmed);

  const repairItems: string[] = [];
  const repairSources: string[] = [];
  let hasExplicitRepair = false;
  let hasConditionalRepair = false;

  const exclusions: string[] = [];
  const exclusionSources: string[] = [];
  let hasAmbiguousExclusion = false;
  let ambiguousExclusionSource: string | null = null;

  const allowedActions: string[] = [];
  const allowedSources: string[] = [];
  let allowedConditional = false;

  for (const clause of clauses) {
    const isNegated = NEGATION_RE.test(clause);
    const isConditional = CONDITIONAL_RE.test(clause);
    const clauseAmbiguous = findAmbiguousPhrase(clause);

    // Check ambiguous exclusion/invasive clause (e.g. "Cutting granite we'll see")
    if (clauseAmbiguous && INVASIVE_VERB_RE.test(clause)) {
      hasAmbiguousExclusion = true;
      ambiguousExclusionSource = clause;
    }

    // 1. Check exclusions (negated invasive action or negated repair target)
    if (isNegated) {
      let matchedExclusion = false;
      for (const target of EXCLUSION_TARGETS) {
        if (target.patterns.some((p) => p.test(clause))) {
          uniquePush(exclusions, target.tag);
          uniquePush(exclusionSources, clause);
          matchedExclusion = true;
        }
      }
      if (matchedExclusion) {
        continue;
      }
    }

    // 2. Check non-negated invasive actions
    if (!isNegated && INVASIVE_VERB_RE.test(clause)) {
      for (const target of EXCLUSION_TARGETS) {
        if (target.patterns.some((p) => p.test(clause))) {
          uniquePush(allowedActions, target.tag);
          uniquePush(allowedSources, clause);
          if (isConditional) {
            allowedConditional = true;
          }
        }
      }
    }

    // 3. Check repair items (must not be negated)
    if (!isNegated && (REPAIR_VERB_RE.test(clause) || /leaking/i.test(clause))) {
      for (const target of REPAIR_TARGETS) {
        if (target.patterns.some((p) => p.test(clause))) {
          if (target.tag === 'fittings_replacement' && isConditional) {
            continue;
          }
          uniquePush(repairItems, target.tag);
          uniquePush(repairSources, clause);
          if (isConditional) {
            hasConditionalRepair = true;
          } else {
            hasExplicitRepair = true;
          }
        }
      }
    }
  }

  // Price & coverage extraction
  const { amount, isCap } = extractAmount(clauses);

  let basisValue: PriceBasis = 'unknown';
  let basisConfidence: ExtractedField<PriceBasis>['confidence'] = 'missing';
  let basisSource: string | null = null;

  let partsValue: boolean | null = null;
  let partsConfidence: ExtractedField<boolean | null>['confidence'] = 'missing';
  let partsSource: string | null = null;

  for (const clause of clauses) {
    const isApproxClause = /\b(?:estimate|around|about|approx|approximately|roughly|lagbhag)\b/i.test(clause);
    const isTotalNegated = /\b(?:not|no|nahi)\s+total\b|\btotal\s+will\s+be\s+more\b/i.test(clause);

    if (/\b(?:labour\s+only|only\s+labour|sirf\s+labour|majdoori|labour\s+charge|for\s+labour)\b/i.test(clause)) {
      basisValue = 'labour_only';
      basisConfidence = 'explicit';
      basisSource = clause;
    } else if (isApproxClause) {
      basisValue = 'estimate';
      basisConfidence = 'conditional';
      basisSource = clause;
    } else if (!isTotalNegated && /\b(?:total|all\s+inclusive|sab\s+milake)\b/i.test(clause)) {
      if (basisValue !== 'estimate' && basisValue !== 'labour_only') {
        basisValue = 'total';
        basisConfidence = 'explicit';
        basisSource = clause;
      }
    }

    if (
      /\b(?:no\s+parts\s+included|parts\s+(?:are\s+)?extra|parts\s+(?:are\s+)?not\s+included|excluding\s+parts|without\s+parts|material\s+extra|parts\s+alag|samaan\s+alag)\b/i.test(
        clause
      )
    ) {
      partsValue = false;
      partsConfidence = 'explicit';
      partsSource = clause;
    } else if (
      /\b(?:including\s+parts|parts\s+included|with\s+parts|includes\s+parts|samaan\s+included|parts\s+ke\s+saath)\b/i.test(
        clause
      )
    ) {
      partsValue = true;
      partsConfidence = 'explicit';
      partsSource = clause;
      if (basisValue === 'unknown') {
        basisValue = 'total';
        basisConfidence = 'explicit';
        basisSource = clause;
      }
    }
  }

  // Extra-work authorization extraction (with negation protection!)
  let priorApprovalValue: boolean | null = null;
  let priorApprovalConfidence: ExtractedField<boolean | null>['confidence'] = 'missing';
  let priorApprovalSource: string | null = null;

  let unilateralValue: boolean | null = null;
  let unilateralConfidence: ExtractedField<boolean | null>['confidence'] = 'missing';
  let unilateralSource: string | null = null;

  for (const clause of clauses) {
    const isNegated = NEGATION_RE.test(clause);
    if (
      /\b(?:ask\s+me\s+(?:first|before)|prior\s+approval|prior\s+permission|only\s+if\s+i\s+approve|with\s+my\s+permission|requires?\s+permission|puchh\s+ke)\b/i.test(
        clause
      )
    ) {
      if (isNegated) {
        // e.g. "No prior approval needed" / "Don't ask me first"
        priorApprovalValue = false;
        priorApprovalConfidence = 'explicit';
        priorApprovalSource = clause;
        unilateralValue = true;
        unilateralConfidence = 'explicit';
        unilateralSource = clause;
      } else {
        priorApprovalValue = true;
        priorApprovalConfidence = 'explicit';
        priorApprovalSource = clause;
        unilateralValue = false;
        unilateralConfidence = 'explicit';
        unilateralSource = clause;
      }
    } else if (/\bbina\s+puche\s+nahi\b/i.test(clause)) {
      priorApprovalValue = true;
      priorApprovalConfidence = 'explicit';
      priorApprovalSource = clause;
      unilateralValue = false;
      unilateralConfidence = 'explicit';
      unilateralSource = clause;
    } else if (
      /\b(?:(?:if\s+needed|if\s+necessary).*?(?:replace|do|fix)|(?:replace|do|fix).*?(?:if\s+needed|if\s+necessary)|will\s+do\s+extra\s+work|replace\s+other\s+fittings\s+too|extra\s+work\s+if\s+needed)\b/i.test(
        clause
      )
    ) {
      unilateralValue = true;
      unilateralConfidence = CONDITIONAL_RE.test(clause) ? 'conditional' : 'explicit';
      unilateralSource = clause;
      if (priorApprovalValue === null) {
        priorApprovalValue = false;
        priorApprovalConfidence = 'conditional';
        priorApprovalSource = clause;
      }
    }
  }

  // Ambiguity check
  const ambiguousHit = findAmbiguousPhrase(trimmed);
  const repairConfidence: ExtractedField<string[]>['confidence'] =
    repairItems.length > 0
      ? hasExplicitRepair
        ? 'explicit'
        : hasConditionalRepair
          ? 'conditional'
          : 'explicit'
      : ambiguousHit
        ? 'ambiguous'
        : 'missing';

  if (ambiguousHit && amount.value === null) {
    amount.confidence = 'ambiguous';
    amount.sourcePhrase = ambiguousHit;
  }

  return {
    party,
    rawTranscript: trimmed,
    work: {
      repairItems: {
        value: repairItems,
        confidence: repairConfidence,
        sourcePhrase: repairSources.length > 0 ? repairSources.join('; ') : ambiguousHit,
      },
      exclusions: {
        value: exclusions,
        confidence: hasAmbiguousExclusion ? 'ambiguous' : exclusions.length > 0 ? 'explicit' : 'missing',
        sourcePhrase:
          ambiguousExclusionSource ?? (exclusionSources.length > 0 ? exclusionSources.join('; ') : null),
      },
      allowedActions: {
        value: allowedActions,
        confidence: allowedActions.length > 0 ? (allowedConditional ? 'conditional' : 'explicit') : 'missing',
        sourcePhrase: allowedSources.length > 0 ? allowedSources.join('; ') : null,
      },
    },
    price: {
      amount,
      basis: {
        value: basisValue,
        confidence: basisConfidence,
        sourcePhrase: basisSource,
      },
      partsIncluded: {
        value: partsValue,
        confidence: partsConfidence,
        sourcePhrase: partsSource,
      },
      isCap,
    },
    extraWork: {
      priorApprovalRequired: {
        value: priorApprovalValue,
        confidence: priorApprovalConfidence,
        sourcePhrase: priorApprovalSource,
      },
      unilateralExtraWork: {
        value: unilateralValue,
        confidence: unilateralConfidence,
        sourcePhrase: unilateralSource,
      },
    },
  };
}
