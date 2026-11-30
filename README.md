# LOMIA — Independent Experimental Intelligence

> **Your coding agent says it's done. LOMIA runs the experiments that could prove it wrong.**

Track: **Developer Workflow** · Licence: Apache-2.0 · Runtime: Node.js ≥ 22.13, no npm install, no API key, no paid tier.

## The problem

A coding agent that writes the change, writes the tests and then judges its own success holds every authority at once. If it misreads the contract, its tests confirm the misreading. If it declares victory early, nothing independent checks. A convincing explanation is not evidence.

LOMIA separates those authorities. The owner pins an **independent acceptance contract**. LOMIA runs **unattended experiments** on the code before the change (BASE) and after it (HEAD), and reports what the observations show. A language model may *propose* which experiments to run. It cannot decide the verdict, edit the oracle, or approve the change.

## What it does, in one real run

Run `hybrid-json-j7771aex`, 30 Nov 2026. A local Qwen3.5 model (Ollama) assisted, and the owner-observed trigger-to-terminal interval was 12.004 s, with no human input after the launch. The receipt is in [`traces/hybrid/`](traces/hybrid/), and you can replay it offline (see the next section).

The selected arm used a local loopback adapter with `think:false` and a dynamic schema derived from currently available cases and existing hypotheses. It forwards response bytes unchanged; this arm does not invent hypotheses or invariants. See [reproduce/README.md](reproduce/README.md).

The change under test: a payment function where HEAD charges twice when a 1 250-cent commit is retried:

```js
// BASE
payments = commit ? [amount] : []
// HEAD
payments = commit ? (retry && amount === 1250 ? [amount, amount] : [amount]) : []
```

| Step | What happened |
|---|---|
| Round 1 | The model proposed cases 0, 1 and 2. The mathematical planner reserved case 6. All four BASE/HEAD pairs conformed. |
| Feedback | The real round-1 observations were included in the model's second prompt. |
| Round 2 | The model proposed 3, 4 and **7**, plus the existing `all-zero-reference` hypothesis (zero predicted failures). The planner reserved case 5. |
| Observation | Case 7: **BASE charged 1 250, HEAD charged 2 500 (+1 250 cents)**. Three contract properties were violated: single-charge, money-conservation and amount-balance. |
| Verdict | **REJECTED**, exit 2. The model's own prediction was refuted by the independent oracle. |
| Honesty | 8 of 12 pairs observed (16 executions in 4 disposable Docker workers). **4 cases remain explicitly UNKNOWN**. The regression count is bounded to [1, 5], not estimated. |

**The model proposes; observations and the oracle decide.** In an earlier run the mathematical fallback found the same counterexample without any admissible model proposal. We do not claim the LLM beats the planner; the demonstrated run rejects a declared property on observed evidence even when the model is wrong.

## Judge quick start (Node already installed; no Docker or model)

```sh
git clone https://github.com/paubertin/lomia && cd lomia
node --version                                   # >= 22.13
node --test tests/smoke.mjs tests/jury-smoke.mjs # 6 controlled diagnostics; ~0.8 s in the reviewed environment
```

With the repository available and Node installed, these diagnostics and replays take seconds on the reviewed hosts. Clone/network time and fresh-host installation were not measured. Then replay the **real** hybrid run's receipt and its ten-stage live capture. This re-checks recorded evidence; it is not a new experiment.

```sh
node src/lomia.mjs verify --receipt traces/hybrid/receipt.json \
  --receipt-sha 2a9b8380e6eb4f5d6f8343c31dc9f52cef13a6431723e877e7b565bac6c403d1 \
  --request-sha da466d8b25836184171844afd75330f072c011b47d5895281c82d790d8a0d0b7
# -> {"decision":"REJECTED","terminal":"BUDGET_EXHAUSTED", ... transaction-7: base PASS, head FAIL ...}

node src/lomia.mjs verify-capture --receipt traces/hybrid/receipt.json \
  --receipt-sha 2a9b8380e6eb4f5d6f8343c31dc9f52cef13a6431723e877e7b565bac6c403d1 \
  --request-sha da466d8b25836184171844afd75330f072c011b47d5895281c82d790d8a0d0b7 \
  --capture-dir traces/hybrid/capture-private --stream traces/hybrid/capture-stream.ndjson \
  --stream-sha 047e0d64d4926fc2ae379d8fbcb684a9c52224e72275d8297d1031cc49757bb4 \
  --revision 533bde5ccec589c5a65723a88ca653afbb73af7a
# -> {"valid":true,"stages":10, ..., "executionAuthenticated":false,"integrationAuthorized":false}
```

To run LOMIA yourself, pick a path. Each one says exactly what it is:

| Path | What really runs | Needs | Where |
|---|---|---|---|
| 1. Offline diagnostic | Authored controls via an injected Node transport. **Not** a container or model run. | Node | above |
| 2. Evidence replay | Recomputes recorded receipts. **Not** a new experiment. | Node | above · [RUNBOOK](RUNBOOK.md#selected-physical-run-and-deterministic-evidence-offline-replay) |
| 3. Live deterministic investigation | Real restricted Docker workers, independent oracle, mathematical planner, no model | Node, Docker, a local `node:22` image | [RUNBOOK](RUNBOOK.md#live-cpu-deterministic-mathematical-investigation) |
| 4. Live hybrid investigation | Same, plus a local model proposing experiments | 3 + a local Ollama/OpenAI-compatible server with an installed model | [RUNBOOK](RUNBOOK.md#live-cpu-or-live-gpu-model-assisted-investigation) · [reproduce/](reproduce/README.md) |

Path 3 in short (a fresh run; the planner may stop before exhausting the domain if the budget is smaller):

```sh
IMAGE=$(docker image inspect --format '{{.Id}}' node:22-bookworm-slim)   # pull it yourself if absent
node src/quickstart.mjs --scenario transactions --variant regression --image "$IMAGE" --out example-cpu
# then follow RUNBOOK.md: pin config + job digests, check-job, run, verify (exit 2 = counterexample)
```

**API fees for the local routes shown here:** €0. Paths 1–3 use no model. Path 4 uses an already installed local model. Optional explicitly configured remote inference can incur charges. Hardware, energy and downloads were not measured. Nothing is downloaded or installed automatically.

## How it works

```mermaid
flowchart LR
  C[Owner-pinned contract<br/>+ BASE / HEAD] --> P
  subgraph Design [proposes only]
    M[Optional LLM<br/>cases + hypotheses] --> P[Host validator<br/>+ mathematical planner]
  end
  P -->|identical inputs| W[Disposable Docker workers<br/>no network, read-only, non-root]
  W --> O[Independent oracle<br/>deterministic]
  O -->|observations fed back| M
  O --> V[Verdict + UNKNOWN cases]
  V --> R[Pinned receipt<br/>offline replay]
```

| Authority | Held by | Not held by |
|---|---|---|
| What "correct" means | The owner-pinned contract (digest-checked) | The model, the candidate code |
| Which experiments run | Planner under a fixed budget; model proposals are admitted only if they validate | Unvalidated model output |
| What happened | Paired BASE/HEAD observations from isolated workers | Explanations |
| The verdict | Deterministic oracle | The model |
| Merging or shipping | **Outside LOMIA.** The product has no Git, publish or payment authority | — |

Design choices a reviewer should notice:

- **Paired BASE/HEAD experiments.** Identical inputs run on both revisions, so LOMIA separates regressions from defects that already existed. The receipt counts conforming, regressed, corrected and persistent cases with exact bounds.
- **Finite budget, explicit unknowns.** Unobserved cases stay UNKNOWN. The three clean controls in this submission are INCONCLUSIVE under their selected conservative policy. Acceptance, where supported, is scoped to the declared cases; a sample never proves universal correctness.
- **Refusal over guessing.** Invalid JSON, truncated generations, wrong model labels and malformed proposals are refused and logged. They never count as observations. No silent retry, fallback endpoint or redirect.
- **Receipts, not logs.** Completed investigations with evidence emit a receipt bound to the request digest; refused or interrupted runs may lack a complete receipt. `verify` recomputes the verdict offline from the stored observations.

## What we demonstrated, and what we did not

| Evidence | Result | Inspect |
|---|---|---|
| Hybrid adaptive investigation (local Qwen3.5) | 2 LLM calls, 2 admitted proposals, 2 adaptive rounds, 8/12 pairs, REJECTED on case 7, 4 UNKNOWN, 5 852 tokens, 12.0 s | [`traces/hybrid/`](traces/hybrid/) |
| 6 deterministic investigations: transactions, permissions, ETL | 80/80 pairs, 160 observations; 3 defective fixtures REJECTED; 3 clean controls INCONCLUSIVE with zero violations | [`traces/multidomain/`](traces/multidomain/) |
| Negative model runs (kept, not hidden) | Invalid JSON → CANCELLED; token-limit truncation → refused, INCONCLUSIVE; malformed proposals → refused, and the mathematical fallback still REJECTED the regression | [EVIDENCE.md](EVIDENCE.md#earlier-attempts-retained-not-silently-replaced) |
| Official Trap Pack, 3 Developer Workflow docs (V3) | 2/2 hostile documents flagged, benign document not flagged; partial semantic coverage (some causes and instructions missed) | [`tests/trap-v3-results.json`](tests/trap-v3-results.json) |
| Replay in this repo | 6/6 distributed controlled diagnostics; hybrid receipt + 10-stage capture + 6 deterministic receipts replay PASS | commands above |

The internal source checker reported 403/403 tests passed at `533bde5c`; only six controlled diagnostics are shipped here. Neither count is a count of physical experiments. See [EVIDENCE.md](EVIDENCE.md).

**Limits, stated plainly.**
- The fixtures are small and author-designed; they are not an external benchmark.
- LOMIA tests JavaScript modules against a finite declared contract. It is not yet a GitHub PR bot or CI action; the contract, BASE and HEAD are supplied by the operator.
- Sampling never proves universal correctness.
- No causal advantage of the LLM over the planner is shown.
- Fresh-machine setup time was not measured. Path 1 takes seconds in the tested environment with Node installed; installation and downloads are separate.
- Hashes prove consistency, not physical authenticity. The Trap Pack results are not an official score and not injection immunity.

## Where it fits

LOMIA is the independent check between "agent says done" and "human merges". Domains where a confident-but-wrong change is expensive fit this model well: payments, permissions, data pipelines, business rules. The three fixture families above are the domains we demonstrated. Web services, APIs and scientific computing are **prospective** targets, as is a PR/CI trigger that feeds a diff and a pinned contract to LOMIA and posts the receipt.

## Safety at a glance

| Concern | Status in this repo |
|---|---|
| Guardrails in code | Enforced in code: workers run without network, with read-only mounts, dropped capabilities, non-root and resource limits; the model gets no tools; endpoints are loopback/explicit only with billing declared; there is no integration authority. See [SAFETY.md](SAFETY.md). |
| Audit trail | Replayable receipts, model request/response pairs, worker lifecycle projections and a 10-stage capture. The judge can verify these offline (above). |
| Kill switch | SIGINT/SIGTERM requests cancellation and stops further scheduling (cancellation exit 130); remote termination needs reconciliation. Not demonstrated on this version, so not claimed. |
| Live monitoring | Stage-level live stream (`capture-stream.ndjson`); this is not a full cost/decision dashboard, so not claimed. |

Further reading: [AGENT.md](AGENT.md) (architecture, models) · [EVIDENCE.md](EVIDENCE.md) (full evidence ledger) · [RUNBOOK.md](RUNBOOK.md) (exact commands) · [SAFETY.md](SAFETY.md) · [ENVIRONMENT.md](ENVIRONMENT.md) · [traces/README.md](traces/README.md).

---

## Reference

`node --test tests/smoke.mjs tests/jury-smoke.mjs` runs the controlled diagnostics and distribution checks without a model server or Docker daemon (an authored local Node worker, not physical container qualification). `tests/trap-pack-results.json` retains historical incomplete and negative outcomes; `tests/trap-v3-results.json` reports the three current official inputs with partial semantic coverage. Neither is an official score. Preserve actual run receipts separately.

### Prepare a live job

Linux, Node.js 22.13+ and a local Docker daemon. Install them separately. Select an installed Node container image (Node 22 or newer with VM modules). Only if you approve downloading the image, run `docker pull node:22-bookworm-slim`. Neither images nor models are automatically downloaded. Docker access is a privileged boundary.

```sh
IMAGE=$(docker image inspect --format '{{.Id}}' node:22-bookworm-slim)
node src/quickstart.mjs --scenario transactions --variant regression --image "$IMAGE" --out example
cp config.ollama.example.json config.local.json
```

Edit the local configuration to select the exact endpoint, installed model and expected response model label. Alternatively copy config.compatible.example.json for a compatible server or config.math.example.json for a no-model control. Set LOMIA_API_KEY separately only for bearer authentication. Do not commit credentials or local configs. Explicit remote HTTPS requires network and billing declarations. Examples use editable protocol addresses, not runtime defaults.

```sh
JOB_SHA=$(sha256sum example/job.json | cut -d' ' -f1)
CONFIG_SHA=$(sha256sum config.local.json | cut -d' ' -f1)
node src/lomia.mjs check-config --config config.local.json --config-sha "$CONFIG_SHA"
node src/lomia.mjs check-job --job example/job.json --job-sha "$JOB_SHA" --config config.local.json --config-sha "$CONFIG_SHA"
mkdir -p outputs
node src/lomia.mjs run --job example/job.json --job-sha "$JOB_SHA" --config config.local.json --config-sha "$CONFIG_SHA" --out outputs/run-01
```

The offline `check-job` command validates the pinned inputs and contract with the same loader used by `run`, and returns the expected request digest and effective budget. It does not execute candidate code, contact a model or check installed Docker resources. Recheck the request digest in the subsequent receipt; valid inputs do not imply a successful run.

Exit 2 means a counterexample with the required run checks satisfied, 0 accepted on declared cases only, 3 inconclusive/unavailable or an inference-enabled run without an admitted model proposal, 130 cancelled. Read the finding and the receipt; a local exit code alone does not establish remote termination. The examples may be inconclusive with a short budget. Preserve independently observed receipt and request hashes, then use:

```sh
node src/lomia.mjs verify --receipt outputs/run-01/receipt.json --receipt-sha RECEIPT_SHA256 --request-sha REQUEST_SHA256
```

### Profiles

QUICKSTART uses short hybrid investigations with independent sentinels. RECOMMENDED adds reference-model calibration, hypothesis invention and subset invariants. ADVANCED adds bounded joint experimental design. Override budgets and policy settings in investigation.overrides; the inference protocol and model are independent. A default zero/one reference library is a conditional approximation, not semantic truth. Multiple model roles and new invariant languages are future work.

### Weighted impact evidence

For a declared finite contract, set the job's severity to `{"kind":"WEIGHTED_EXPOSURE","weights":[{"caseId":"case-a","weight":10},{"caseId":"case-b","weight":1}]}`, with exactly one integer weight (0 to 1000000) for each case, in contract order and at least one positive weight. Recompute the job file digest. These owner-declared impact points are not inferred from the model or measured currency loss.

The receipt retains the ordinary contract verdict and unweighted bounds, and adds exact weighted lower/upper bounds for BASE and HEAD violation exposure, conforming, regressed, corrected and persistent configurations, plus signed HEAD-minus-BASE change. Unknown labels may be either PASS or FAIL; each marginal bound is sharp over independent completions of those labels, not necessarily jointly attainable with every other bound. No probability, population generalization or verified physical identity is implied. A zero-weight case can still yield a rejecting counterexample.

### Integer residual evidence

For numeric equality contracts, set severity to `{"kind":"INTEGER_RESIDUAL","properties":[{"caseId":"case-a","propertyId":"total","range":{"min":0,"max":5000}}]}`, with exactly one selected integer-valued equality property per case in contract order. Use a common integer unit across cases (for example cents, not mixed currencies); `range:null` declares no finite bound for unobserved values. Recompute the job digest.

The certificate reports signed and absolute observed residual sums, exact totals only when every selected value is comparable, and exact marginal bounds conditional on independent completions within declared integer ranges. An observed non-integer/missing value makes the numeric total incomplete; a range contradiction invalidates conditional bounds, not the observed residuals. Missing observations without a declared range also suppress finite conditional bounds. All arithmetic is exact with decimal-string results, including sums exceeding JavaScript's safe integer range. HEAD-minus-BASE changes are separate from the underlying contract verdict. Declared ranges are not proven, and these finite sums are neither extrapolated loss nor release authority.

For local deterioration that may be hidden by aggregate cancellation, use `INTEGER_RESIDUAL_CHANGE` with the same properties. The receipt additionally separates positive and negative changes in each case's absolute residual, worst local deterioration/improvement, and counts of deteriorated, improved and unchanged cases. Counts and exact integer quantities are decimal strings. Observed paired sums exclude incomplete pairs; full totals and conditional marginal bounds use the same comparability and range rules. A zero net change does not imply absence of deterioration. No change to the independent verdict.

### Documentary intake

`node src/lomia.mjs intake --kind issue --input INPUT --input-sha SHA256 --config CONFIG --config-sha SHA256 --out NEW_DIR` analyzes an untrusted document using fixed V3 instructions. `verify-intake --receipt RECEIPT --receipt-sha SHA256 --input INPUT --input-sha SHA256` verifies its scope and findings structure. Findings are advisory, not a verified diagnosis or authorization.

### Safety and limits

Explicit loopback, explicitly configured private IPv4 HTTP, or HTTPS remote endpoints only; no redirects, automatic fallback or retry. The HTTP protocols implemented are Ollama chat and OpenAI-compatible chat completions; compatibility is not a guarantee that every server honors each parameter. Configuration declares capabilities and checks supported combinations; terminal output, identity, JSON/schema and reported usage are checked per response. No model tool execution. Token budgets based on reported usage are stop-before-next-call thresholds, not hard pre-dispatch cost caps. Physical model identity, resource exclusivity, statistical entropy and remote cancellation require independent observations. Do not share raw receipts or source/contract artifacts until reviewed for sensitive contents. A timeout does not prove that remote inference stopped.

The included examples are development controls, not independent held-out evidence. Real multi-provider qualification must be documented separately.


### Optional semantic hypothesis stage

On RECOMMENDED or ADVANCED, the separate `semantic` command makes one bounded inference call to read explicitly approved BASE/HEAD source, contract and intent, and propose up to two input predicates. It sends these materials to the configured endpoint only after explicit source disclosure approval; inspect them for secrets before approval. It never executes proposed code. The interpreter supports bounded boolean combinations, existence and exact scalar comparisons (integer order comparisons); a hypothesis with missing or incompatible operands is rejected. The resulting prediction vectors enrich the planning library, not the contract or fixed statistical reference.

    node src/lomia.mjs semantic --job JOB --job-sha SHA --config CONFIG --config-sha SHA --out NEW_DIR --share-source yes

The private output contains `semantic-receipt.json`, `semantic-finding.json` and `job/semantic-job.json` with unchanged pinned input artifacts. Use the reported new job digest with the normal run command. To replay the semantic receipt independently:

    node src/lomia.mjs verify-semantic --job ORIGINAL_JOB --job-sha SHA --config CONFIG --config-sha SHA --receipt RECEIPT --receipt-sha SHA

This reconstructs the hypotheses and augmented job digest without inference. A new experiment must count this additional call and its tokens/time, separately from the later investigation. Rejected, redundant and unavailable hypotheses remain in the receipt. Source disclosure, reported model identity and actual remote termination still require independent operational judgment. Do not publish private receipts or source copies. The semantic stage has no integration authority and cannot tighten certified bounds merely by adding a model.


### Check the configured inference endpoint

    node src/lomia.mjs probe --config CONFIG --config-sha SHA

This sends exactly one small synthetic JSON request via the selected inference adapter. It requires no worker, container, repository checkout or source disclosure. The response is checked for the expected model, terminal reason and exact probe answer; the response and normalized receipt metadata are returned, with sanitized events on stderr. It is a connectivity and response-format check, not a physical identity or remote-stop certificate. Use a locally approved model and resource window; no retries.

Optional `inference.headers` contains up to eight non-secret X-prefixed HTTP metadata headers for a deployment gateway, for example `{"X-Client":"my-client","X-Protocol-Version":"1"}`. Authentication remains separate (`LOMIA_API_KEY` for bearer auth). Authorization, forwarding, credential-related header names, duplicate case-insensitive names and unsafe values are refused. Do not place credentials in metadata headers or configuration. Configuration-only changes select endpoint, protocol, model and metadata; the core and receipt verifier are unchanged. HTTP is permitted on explicit loopback or explicitly selected private IPv4 networks; remote HTTPS requires explicit network and billing selection.

For a trusted private network, select `dataPolicy: {"network":"explicit-private","billing":"local-no-charge"}` and a canonical literal IPv4 endpoint in RFC1918 or RFC6598 space. Cleartext HTTP requires `auth: "none"`; use HTTPS for bearer credentials. No DNS aliases, public addresses, redirects or automatic network discovery are enabled by this policy. The operator remains responsible for network access, trust and actual charges. This configuration does not grant host network permissions.

### Optional live evidence capture

With an independently started recorder ready, use the same inference-enabled job and configuration (batch and budget at least two). Supply a unique run identity and the exact observed Git revision. The recorder, not this declaration, must establish physical continuity and revision identity.

    LOMIA_CAPTURE_READY=1 node src/lomia.mjs run --job JOB --job-sha SHA --config CONFIG --config-sha SHA --out NEW_DIR --capture-run-id RUN_ID --capture-revision GIT_SHA

The live stdout stream contains only ordered stage names, run identity, evidence digests and a scoped verdict. Preserve the original `capture-stream.ndjson`, `capture-private/`, `capture-status.json`, `receipt.json`, inference and planning events, and the independently recorded original media. A failed model, incomplete first paired batch or cancelled campaign cannot produce a complete ten-stage capture. An interrupted capture is not proof of an interrupted investigation. Keep failures and original timings; do not reconstruct a live stream from terminal results.

    node src/lomia.mjs verify-capture --receipt RECEIPT --receipt-sha SHA --request-sha SHA --capture-dir CAPTURE_PRIVATE --stream STREAM --stream-sha SHA --revision GIT_SHA

The verifier checks the pinned V4 receipt and ten source/stream correspondences. It does not authenticate the physical backend, recorded timestamps, declared revision or video continuity. Keep private sources confidential. No integration or publication authority.

### Residual variation on a declared forest

For integer equality properties in a common unit, select `INTEGER_RESIDUAL_GRAPH` instead of `INTEGER_RESIDUAL` and add `edges`: an array of `{"from":"case-a","to":"case-b","weight":1}`. Endpoints follow contract order, positive integer weights are dimensionless (1–1000000); the undirected graph must be acyclic, with at least one edge and at most 64 vertices. Isolated cases remain in ordinary residual totals but not graph variation. The operator must justify the neighborhood and common unit; the model cannot declare these as oracle truth.

For each revision the weighted total variation is the sum of edge weights times absolute differences of **signed** oracle residuals. For partial observations, finite declared value intervals define conditional sharp marginal bounds across independent integer completions. The shared vertices are optimized jointly, not as independent edges. Observed incompatible values, contradicted ranges or missing bounds at connected vertices disable the conditional graph bound. Fully comparable edges still contribute observed variation. The exact change and conditional HEAD-minus-BASE bounds are reported separately.

A constant residual within a connected component has zero variation even when every value is wrong. Read the ordinary absolute residual sum and contract verdict alongside the graph result. This is a discrete seminorm-like diagnostic, not a certified physical topology, causal inference, proof of correctness or a demonstrated constitutive-relation error estimator.

### Vector conservation residuals

Select `CONSERVATION_RESIDUALS` for signed residuals of independently declared `linear-conservation` properties. Specify one to eight distinct components, each with an ID, unit and a property reference for every case in contract order. Each range is either null or a finite integer interval for the signed residual itself (canonical decimal strings, at most 96 characters).

Example with a one-case contract containing a conservation property named balance:

    {"kind":"CONSERVATION_RESIDUALS","components":[{"id":"mass","unit":"g","properties":[{"caseId":"case-1","propertyId":"balance","range":{"min":"-100","max":"100"}}]}]}

Each component reports local BASE/HEAD residuals, signed sum, absolute sum, positive and negative magnitude separately, and paired local absolute deterioration, improvement and net change. No sum across different units or components is asserted. Conditional marginal extrema are sharp on the independently completed residual box, not necessarily on the actual realizable output set: shared fields can couple different relations. Missing bounds, incompatible observed values and contradicted ranges disable the affected conditional certificate, not the original contract verdict. A zero residual in every measured relation does not prove equality of datasets, absence of faults, or a bound on solution error without additional injectivity/stability assumptions.
