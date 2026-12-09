// Precious: pure decide(input: DecisionInput) with guardrails (no I/O).
export { decide, round2 } from './decide.ts';
export { engineConfig, ENGINE_VERSION } from './config.ts';
export { canonicalize, intentKey, sha256Hex } from './canonical.ts';
export { explainDecision, fallbackReason } from './explain.ts';
