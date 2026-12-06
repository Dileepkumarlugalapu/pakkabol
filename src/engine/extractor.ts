import {
  hasIndicPriceContext,
  INDIC_AMBIGUOUS_PHRASES,
  INDIC_EXCLUSION_TARGETS,
  INDIC_INVASIVE_VERB_RE,
  INDIC_LABOUR_ONLY_RE,
  INDIC_NEGATION_RE,
  INDIC_PARTS_EXTRA_RE,
  INDIC_PARTS_INCLUDED_RE,
  INDIC_PRIOR_APPROVAL_RE,
  INDIC_REPAIR_TARGETS,
  INDIC_REPAIR_VERB_RE,
  INDIC_UNILATERAL_EXTRA_RE,
  normalizeIndicNumbers,
  normalizeIndicUnicode,
} from './indicParser';
import { runRevisionPass } from './revisionPass';
import { ExtractedField, Party, PartyCommitments, PriceBasis } from './schema';

const CLAUSE_SPLIT_RE =
  /(?<=[.!?;])\s+|\s+(?:and|but|lekin|aur|par)\s+|\s+(?=without\b)|\s+(?=\b(?:actually|wait|sorry|i\s+mean|make\s+it)\b)|\s+(?=\bno,?\s+(?:₹|rs\.?|inr|\d))|(?<!\bif\s+needed,|\bif\s+necessary,|\bif\s+required,)\s+(?=\b(?:don't|do\s+not|i\s+will|i'll|i\s+might|i\s+may|total\s+cost|ask\s+me\s+(?:before|first)|any\s+extra\s+work|parts\s+(?:are\s+)?extra)\b)|(?<!\bif\s+needed|\bif\s+necessary|\bif\s+required|\bwhen\s+needed|\bif\s+the\s+\w+\s+is\s+damaged),\s+/i;

const AMBIGUOUS_PHRASES = [
  "we'll see",
  'we will see',
  "we'll decide after opening",
  'decide after opening',
  'do the usual',
  'fix everything',
  'about that much',
  'dekh lenge',
  'baad mein dekhenge',
  'jo bhi lagega',
  'sab theek kar dena',
  ...INDIC_AMBIGUOUS_PHRASES,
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
  ...INDIC_REPAIR_TARGETS,
];

const EXCLUSION_TARGETS: TargetRule[] = [
  { tag: 'granite_cutting', patterns: [/\bgranite\b/i, /\bslab\b/i, /\bcountertop\b/i, /\bmarble\b/i] },
  { tag: 'tile_damage', patterns: [/\btiles?\b/i, /\bwall\b/i] },
  { tag: 'tap_replacement', patterns: [/\btaps?\b/i, /\bfaucet\b/i, /\bnal\b/i] },
  { tag: 'valve_replacement', patterns: [/\bvalves?\b/i] },
  { tag: 'pipe_replacement', patterns: [/\bpipes?\b/i, /\bpipeline\b/i] },
  { tag: 'sink_repair', patterns: [/\bsink\b/i, /\bwashbasin\b/i] },
  { tag: 'other_fittings', patterns: [/\banything\s+else\b/i, /\bother\s+fittings?\b/i, /\bextra\s+work\b/i] },
  { tag: 'general_cutting', patterns: [/\bcutting\b/i] },
  ...INDIC_EXCLUSION_TARGETS,
];

const NEGATION_RE =
  /\b(?:don't|dont|do\s+not|doesn't|does\s+not|didn't|did\s+not|won't|will\s+not|cannot|can't|cant|shouldn't|should\s+not|mustn't|must\s+not|needn't|need\s+not|never|no\s+need|no|not|without|avoid|mat|nahi|nahin|mana)\b/i;
const CONDITIONAL_RE =
  /\b(?:may|might|could|if\s+needed|if\s+necessary|only\s+if\s+necessary|if\s+possible|if\s+(?:it|the\s+\w+)\s+is\s+damaged|possibly|unless\s+i\s+ask|unless\s+it\s+cannot\s+be\s+repaired|agar\s+zaroorat|ho\s+sakta)\b/i;
const REPAIR_VERB_RE = /\b(?:replace|fix|repair|change|install|badal|theek|karna|karenge|kar\s+do)\b/i;
const INVASIVE_VERB_RE =
  /\b(?:cut(?:ting)?|break(?:ing)?|drill(?:ing)?|damag(?:e|ing)|remov(?:e|ing)|tod|kaat|katna)\b/i;
const REVISION_MARKER_RE = /\b(?:actually|wait|sorry|i\s+mean|make\s+it|correction|instead)\b/i;

const PRICE_CONTEXT_RE =
  /(?:₹|rs\.?|inr|rupees|rupaye|\/-|\btotal\b|\blabour\b|\bmajdoori\b|\bparts\b|\bcost\b|\bprice\b|\bestimate\b|\bmax(?:imum)?\b|\bunder\b|\bwithin\b|\baround\b|\babout\b|\bapprox\b|\blagbhag\b|\bcharge\b|\bbudget\b)/i;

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

const EN_ONES: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
};

const EN_TEENS_HUNDREDS: Record<string, number> = {
  eleven: 1100,
  twelve: 1200,
  thirteen: 1300,
  fourteen: 1400,
  fifteen: 1500,
  sixteen: 1600,
  seventeen: 1700,
  eighteen: 1800,
  nineteen: 1900,
};

function normalizeSpokenNumbers(text: string): string {
  let out = normalizeIndicNumbers(text);
  // 1. Compositional "<one..nine> thousand <one..nine> hundred" (1,100 - 9,900)
  out = out.replace(
    /\b(one|two|three|four|five|six|seven|eight|nine)\s+thousand(?:\s+and)?\s+(one|two|three|four|five|six|seven|eight|nine)\s+hundred\b/gi,
    (_m, t: string, h: string) =>
      String(EN_ONES[t.toLowerCase()] * 1000 + EN_ONES[h.toLowerCase()] * 100)
  );
  // 2. Twenty-one..twenty-nine hundred & eleven..nineteen hundred
  out = out.replace(
    /\btwenty[\s-](one|two|three|four|five|six|seven|eight|nine)\s+hundred\b/gi,
    (_m, h: string) => String(2000 + EN_ONES[h.toLowerCase()] * 100)
  );
  out = out.replace(
    /\b(eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)\s+hundred\b/gi,
    (_m, teen: string) => String(EN_TEENS_HUNDREDS[teen.toLowerCase()])
  );
  // 3. Standalone "<one..nine> thousand" and "<one..nine> hundred"
  out = out.replace(
    /\b(one|two|three|four|five|six|seven|eight|nine)\s+thousand\b/gi,
    (_m, t: string) => String(EN_ONES[t.toLowerCase()] * 1000)
  );
  out = out.replace(
    /\b(one|two|three|four|five|six|seven|eight|nine)\s+hundred\b/gi,
    (_m, h: string) => String(EN_ONES[h.toLowerCase()] * 100)
  );
  return out;
}

function extractAmount(clauses: string[]): {
  amount: ExtractedField<number | null>;
  partsEstimate: ExtractedField<number | null>;
  isCap: ExtractedField<boolean>;
} {
  const candidates: {
    numeric: number;
    clause: string;
    hasCurrency: boolean;
    isVague: boolean;
    isCap: boolean;
    isRevision: boolean;
    isPartsAddon: boolean;
    isPartsSeparateAddon: boolean;
    isTotal: boolean;
  }[] = [];

  for (let idx = 0; idx < clauses.length; idx += 1) {
    const rawClause = clauses[idx];
    const prevClause = idx > 0 ? clauses[idx - 1] : '';
    const clause = normalizeSpokenNumbers(rawClause);
    const hadSpokenNumber = clause !== rawClause;
    if (
      !PRICE_CONTEXT_RE.test(clause) &&
      !hadSpokenNumber &&
      !hasIndicPriceContext(clause) &&
      !/\bgas\b|ಗ್ಯಾಸ್|గ్యాస్/i.test(clause)
    ) {
      continue;
    }
    const cleaned = clause.replace(/\b\d+\s*(?:mm|cm|m|inch|inches|ft|kg|ml)\b/gi, '');
    const match = cleaned.match(
      /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{3})+|\d{3,6})(?:\s*(?:\/-|rupees|rupaye|rs))?/i
    );
    if (match) {
      const numeric = Number(match[1].replace(/,/g, ''));
      if (!Number.isNaN(numeric) && numeric > 0) {
        const hasCurrency = /(?:₹|rs\.?|inr|rupees|rupaye|\/-)/i.test(cleaned) || hadSpokenNumber;
        const isVague =
          /\b(?:around|about|approx|approximately|roughly|lagbhag|estimate|may\s+cost|might\s+cost|could\s+cost|if\s+the\b)\b/i.test(
            clause
          ) || CONDITIONAL_RE.test(clause);
        const isCap =
          /\b(?:max|maximum|under|within|at\s+most|not\s+(?:more\s+than|exceed)|should\s+not\s+exceed|se\s+zyada\s+nahi|se\s+kam)\b/i.test(
            clause
          );
        const isRevision = REVISION_MARKER_RE.test(clause);
        const addonSource = `${prevClause} ${clause}`;
        const isTotal =
          /\b(?:total|all\s+inclusive|sab\s+milake)\b|మొత్తం|ಒಟ್ಟು/i.test(clause);
        const isPartsAddon =
          /(?:\b(?:parts?|gas|material|extra)\b|ಗ್ಯಾಸ್|ಪಾರ್ಟ್ಸ್|గ్యాస్|పార్ట్స్)/i.test(
            addonSource
          ) &&
          !/(?:\b(?:total|including|all\s*inclusive|labour|labor)\b|ಲೇಬರ್|కలిపి|మొత్తం|ಒಟ್ಟು)/i.test(
            clause
          );
        const isPartsSeparateAddon =
          isPartsAddon &&
          /(?:\bextra\b|ಬೇರೆ|వేరే)/i.test(addonSource);
        candidates.push({
          numeric,
          clause: rawClause,
          hasCurrency,
          isVague,
          isCap,
          isRevision,
          isPartsAddon,
          isPartsSeparateAddon,
          isTotal,
        });
      }
    }
  }

  const addonCandidates = candidates.filter((c) => c.isPartsAddon);
  const partsEstimate: ExtractedField<number | null> =
    addonCandidates.length > 0
      ? {
          value: addonCandidates[addonCandidates.length - 1].numeric,
          confidence: 'explicit',
          sourcePhrase: addonCandidates[addonCandidates.length - 1].clause,
        }
      : { value: null, confidence: 'missing', sourcePhrase: null };

  if (candidates.length > 0) {
    // Prefer explicit self-revision (latest), then explicit Total, then non-addon currency match, then currency match
    const revisions = candidates.filter((c) => c.isRevision);
    const currencyMatches = candidates.filter((c) => c.hasCurrency);
    const primaryCurrencyMatches = currencyMatches.filter((c) => !c.isPartsAddon);
    const primaryAll = candidates.filter((c) => !c.isPartsAddon);
    const totalMatches = primaryCurrencyMatches.filter((c) => c.isTotal);
    const chosen =
      revisions.length > 0
        ? revisions[revisions.length - 1]
        : totalMatches.length > 0
          ? totalMatches[totalMatches.length - 1]
          : primaryCurrencyMatches.length > 0
            ? primaryCurrencyMatches[primaryCurrencyMatches.length - 1]
            : currencyMatches.length > 0
              ? currencyMatches[currencyMatches.length - 1]
              : primaryAll.length > 0
                ? primaryAll[primaryAll.length - 1]
                : candidates[0];

    const hasAmbiguousSeparateParts =
      !chosen.isTotal &&
      candidates.some((c) => c.isPartsSeparateAddon) &&
      !/(?:\b(?:labour|labor)\b|ಲೇಬರ್)/i.test(chosen.clause);

    return {
      amount: {
        value: chosen.numeric,
        confidence: hasAmbiguousSeparateParts
          ? 'ambiguous'
          : chosen.isVague
            ? 'conditional'
            : 'explicit',
        sourcePhrase: chosen.clause,
      },
      partsEstimate,
      isCap: {
        value: chosen.isCap,
        confidence: chosen.isCap ? 'explicit' : 'missing',
        sourcePhrase: chosen.isCap ? chosen.clause : null,
      },
    };
  }

  return {
    amount: { value: null, confidence: 'missing', sourcePhrase: null },
    partsEstimate,
    isCap: { value: false, confidence: 'missing', sourcePhrase: null },
  };
}

export function extractCommitments(party: Party, rawTranscript: string): PartyCommitments {
  const trimmed = normalizeIndicUnicode(rawTranscript).trim();
  const revision = runRevisionPass(trimmed);
  const clauses = splitClauses(revision.activeTranscript);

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
    const isNegated = NEGATION_RE.test(clause) || INDIC_NEGATION_RE.test(clause);
    const isConditional = CONDITIONAL_RE.test(clause);
    const clauseAmbiguous = findAmbiguousPhrase(clause);

    if (clauseAmbiguous && INVASIVE_VERB_RE.test(clause)) {
      hasAmbiguousExclusion = true;
      ambiguousExclusionSource = clause;
    }

    // 1. Check exclusions (negated invasive action or negated repair target)
    if (isNegated) {
      let matchedExclusion = false;
      for (const target of EXCLUSION_TARGETS) {
        if (target.patterns.some((p) => p.test(clause))) {
          // Avoid adding generic general_cutting if a specific surface (granite_cutting) already matched
          if (target.tag === 'general_cutting' && matchedExclusion) {
            continue;
          }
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
    if (!isNegated && (INVASIVE_VERB_RE.test(clause) || INDIC_INVASIVE_VERB_RE.test(clause))) {
      let matchedSpecific = false;
      for (const target of EXCLUSION_TARGETS) {
        if (target.patterns.some((p) => p.test(clause))) {
          if (target.tag === 'general_cutting' && matchedSpecific) {
            continue;
          }
          uniquePush(allowedActions, target.tag);
          uniquePush(allowedSources, clause);
          if (target.tag !== 'general_cutting') {
            matchedSpecific = true;
          }
          if (isConditional) {
            allowedConditional = true;
          }
        }
      }
    }

    // 3. Check repair items (must not be negated)
    if (!isNegated && (REPAIR_VERB_RE.test(clause) || INDIC_REPAIR_VERB_RE.test(clause) || /leaking/i.test(clause))) {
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
  const { amount, partsEstimate, isCap } = extractAmount(clauses);
  const hasExplicitPartsNegation =
    /\b(?:no\s+parts|parts\s+(?:are\s+)?(?:not\s+included|unincluded|extra)|excluding\s+parts|without\s+parts)\b/i.test(
      trimmed
    );
  const hasEnclosingTotal =
    !hasExplicitPartsNegation &&
    amount.sourcePhrase !== null &&
    /\b(?:total|all\s+inclusive|sab\s+milake)\b|మొత్తం|ಒಟ್ಟು/i.test(amount.sourcePhrase) &&
    !/\b(?:not|no|nahi)\s+total\b/i.test(amount.sourcePhrase);

  let basisValue: PriceBasis = 'unknown';
  let basisConfidence: ExtractedField<PriceBasis>['confidence'] = 'missing';
  let basisSource: string | null = null;

  let partsValue: boolean | null = null;
  let partsConfidence: ExtractedField<boolean | null>['confidence'] = 'missing';
  let partsSource: string | null = null;

  for (const clause of clauses) {
    const isApproxClause =
      /\b(?:estimate|around|about|approx|approximately|roughly|lagbhag|may\s+cost|might\s+cost|could\s+cost)\b/i.test(
        clause
      );
    const isTotalNegated = /\b(?:not|no|nahi)\s+total\b|\btotal\s+will\s+be\s+more\b/i.test(clause);

    if (
      /\b(?:(?:lab|labor|labour)\s+only|only\s+(?:lab|labor|labour)|sirf\s+labour|majdoori|labour\s+charge|for\s+(?:lab|labor|labour)|just\s+(?:lab|labor|labour))\b/i.test(
        clause
      ) ||
      INDIC_LABOUR_ONLY_RE.test(clause)
    ) {
      basisValue = 'labour_only';
      basisConfidence = 'explicit';
      basisSource = clause;
      if (partsValue === null) {
        partsValue = false;
        partsConfidence = 'conditional';
        partsSource = clause;
      }
    } else if (isApproxClause) {
      basisValue = 'estimate';
      basisConfidence = 'conditional';
      basisSource = clause;
    } else if (
      !isTotalNegated &&
      (/\b(?:total|all\s+inclusive|sab\s+milake)\b/i.test(clause) || /(?:మొత్తం|ಒಟ್ಟು)/i.test(clause))
    ) {
      if (basisValue !== 'estimate' && (basisValue !== 'labour_only' || REVISION_MARKER_RE.test(clause))) {
        basisValue = 'total';
        basisConfidence = 'explicit';
        basisSource = clause;
        if (hasEnclosingTotal && partsValue === null) {
          partsValue = true;
          partsConfidence = 'explicit';
          partsSource = clause;
        }
      }
    }

    if (
      !hasEnclosingTotal &&
      (/\b(?:no\s+parts(?:\s+at\s+all|\s+included)?|parts\s+(?:are\s+)?extra|parts\s+(?:are\s+)?(?:not\s+included|unincluded|illa|ledu)|excluding\s+parts|without\s+parts|plus\s+(?:whatever\s+)?parts|material\s+extra|parts\s+alag|samaan\s+alag)\b/i.test(
        clause
      ) ||
      INDIC_PARTS_EXTRA_RE.test(clause))
    ) {
      partsValue = false;
      partsConfidence = 'explicit';
      partsSource = clause;
    } else if (
      /\b(?:including\s+(?:all\s+)?parts|parts\s+included|with\s+(?:all\s+)?parts|includes\s+(?:all\s+)?parts|samaan\s+included|parts\s+ke\s+saath)\b/i.test(
        clause
      ) ||
      INDIC_PARTS_INCLUDED_RE.test(clause)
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

  // Extra-work authorization extraction (with negation protection)
  let priorApprovalValue: boolean | null = null;
  let priorApprovalConfidence: ExtractedField<boolean | null>['confidence'] = 'missing';
  let priorApprovalSource: string | null = null;

  let unilateralValue: boolean | null = null;
  let unilateralConfidence: ExtractedField<boolean | null>['confidence'] = 'missing';
  let unilateralSource: string | null = null;

  for (const clause of clauses) {
    const isNegated = NEGATION_RE.test(clause) || INDIC_NEGATION_RE.test(clause);
    if (/\b(?:without\s+asking|bina\s+puche\s+nahi)\b/i.test(clause) || INDIC_PRIOR_APPROVAL_RE.test(clause)) {
      priorApprovalValue = true;
      priorApprovalConfidence = 'explicit';
      priorApprovalSource = clause;
      unilateralValue = false;
      unilateralConfidence = 'explicit';
      unilateralSource = clause;
    } else if (
      /\b(?:ask\s+me\s+(?:first|before)|prior\s+(?:\w+\s+)?approval|prior\s+(?:\w+\s+)?permission|(?:only\s+)?(?:if\s+i\s+approve|after\s+(?:my\s+)?approval)|with\s+my\s+permission|requires?\s+(?:(?:customer|prior)\s+)?(?:permission|approval)|puchh\s+ke)\b/i.test(
        clause
      )
    ) {
      if (isNegated) {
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
    } else if (
      /\b(?:(?:if\s+needed|if\s+necessary).*?(?:replace|do|fix)|(?:replace|do|fix).*?(?:if\s+needed|if\s+necessary)|replace\s+anything\s+necessary|go\s+ahead\s+with\s+whatever|will\s+do\s+extra\s+work|additional\s+work\s+will\s+be\s+charged\s+separately|replace\s+other\s+fittings\s+too|extra\s+work\s+if\s+needed)\b/i.test(
        clause
      ) ||
      INDIC_UNILATERAL_EXTRA_RE.test(clause)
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

  if (revision.hasUnresolvedRevision) {
    amount.value = null;
    amount.confidence = 'ambiguous';
    amount.sourcePhrase = revision.unresolvedSourceSpan;
  } else if (ambiguousHit && amount.value === null) {
    amount.confidence = 'ambiguous';
    amount.sourcePhrase = ambiguousHit;
  }

  const hasContradictoryLabour =
    /\b(?:extra|additional)\s+labour\s+(?:charged\s+)?separately\b|\blabour\s+(?:charged\s+)?separately\b/i.test(
      trimmed
    ) &&
    (/\bincluding\s+labour\b|\blabour\s+included\b/i.test(trimmed) || basisValue === 'total');
  if (hasContradictoryLabour) {
    basisValue = 'unknown';
    basisConfidence = 'ambiguous';
  }

  return {
    party,
    rawTranscript: trimmed,
    revokedAmounts: revision.revokedAmounts,
    auditTrail: revision.auditTrail,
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
      partsEstimate,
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
