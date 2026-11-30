# Safety boundary

The independent pinned contract and explicit configuration define scope. Candidate modules, documents, model responses and observations are untrusted. A model may propose experiments and hypotheses, never commands, new oracle truth, verdicts, Git changes or release authority.

## Enforced guardrails

Workers run in restricted disposable Docker containers without network, with read-only mounts, dropped capabilities, non-root identity and bounded resources. Node VM is not an operating-system isolation boundary; Docker access is privileged. Use a disposable trusted environment, never an unreviewed production target. A failed or unavailable observation is not a passing assertion. A counterexample remains relevant even if its impact weight is zero.

Inference endpoints, model labels, billing and network policy are explicit. No automatic download, fallback, retry, redirect or provider discovery. Credentials are separate from configuration; no model tools are enabled. Token usage is reported or unknown, not a guaranteed hard cost cap. Use locally authorized no-charge endpoints. No source sharing in the optional semantic stage without explicit approval. Untrusted document instructions do not grant effects.

## Monitoring and cancellation

The run retains dispatch/response events and private experimental plans, the terminal finding and the replayable receipt. Preserve original output files. A signal requests cancellation and stops further scheduling; cleanup and remote terminal state must be reconciled independently. Do not treat a local abort as physical remote stop or claim instantaneous termination. No integration, publication or payment authority.

## Safety claims and limits of qualification

Historical STOP measurement: an earlier version stopped one real container, with simulated model traffic, and observed terminal state 251 ms after STOP. This does not establish remote inference cancellation or a current-version safety bonus. Current signal cancellation, guardrails and audit mechanisms are implemented; validate the actual standalone run separately. The public product has no Git integration authority (unlike earlier experimental prototypes). No real money is required by the local profiles. No live monitoring or stop bonus is claimed merely because the implementation exists.

## Audit and privacy

The offline verifier reconstructs the receipt from its evidence against externally retained request and receipt digests. Hashes establish consistency, not physical authenticity. Conditional statistical or numerical bounds require their stated hypotheses; invented invariants never tighten actual certificates merely by assertion. Preserve negative and incomplete outcomes. Sensitive content may occur in inputs, outputs or proposals; never publish them without review.

The bundled tests are controlled diagnostics. Historical Trap Pack outcomes are separately labelled; both misses and false positives are retained. No general injection immunity is claimed.

## Safety bonus status

| Bonus | Status |
| --- | --- |
| Guardrails | Presented for review: worker isolation, model without tools or authority, explicit endpoint/billing policy and source-disclosure approval are enforced in code. |
| Audit Trail | Presented for review: receipts, request/response pairs and capture replay offline (README, RUNBOOK). |
| Kill Switch | Not claimed: signal cancellation exists but was not demonstrated on this version. |
| Live Monitoring | Not claimed: stage-level stream only, no live cost/decision view. |

## Run-mode separation

Offline diagnostics inject a controlled worker transport and must never be presented as container execution. Offline replay verifies a pinned receipt without executing the candidate. Live CPU/GPU labels require actual worker and, for model-assisted modes, actual inference evidence. A GPU claim additionally needs independent backend telemetry. Do not infer a model call from an example config, or a physical stop from a local exit. Preserve failures and never fill gaps with generated traces. Review any selected trace before distributing it; a digest is not a secrecy check.
