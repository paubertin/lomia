# Lomia — independent experimental intelligence

Lomia tests software claims against independent evidence.

Lomia uses an optional configured language model to propose hypotheses and experiments. It evaluates an independent finite contract against BASE and HEAD source modules in restricted disposable Docker workers. A model cannot authorize a change, alter the oracle, replace a sentinel or certify a hypothesis. The receipt is replayable offline. Sampling does not prove universal correctness.

## Start here (judge quick start)

No mandatory account, API key, npm install or paid tier. The Node-only path is a controlled diagnostic; a real run additionally needs Docker and, for model assistance, an approved local inference server with a model already installed. No automatic download or deployment.

On Linux with Node.js 22.13 or newer (or a suitable Linux environment on Windows):

    node --version
    time node --test tests/smoke.mjs tests/jury-smoke.mjs

Then follow the complete live deterministic or model-assisted commands in [RUNBOOK.md](RUNBOOK.md). Install missing prerequisites from [Node.js](https://nodejs.org/en/download), [Docker](https://docs.docker.com/engine/install/) or the selected model server's official instructions before starting. The no-account controlled diagnostic is not a physical worker/model run. Time the fresh checkout and actual prerequisites separately; no measured fresh-install guarantee is made here. Local no-charge inference has no required paid API fee; hardware/energy and optional downloads are not measured costs. [ENVIRONMENT.example](ENVIRONMENT.example) is the secret-free environment template; no dotenv loader.

See [EVIDENCE.md](EVIDENCE.md) for what was actually demonstrated, including historical revisions and negative results. The selected physical run and its original replayable receipt are included in [traces/README.md](traces/README.md). For the exact existing-hypothesis Ollama experiment, see [reproduce/README.md](reproduce/README.md).

## Choose a run mode

| Mode | What actually happens | Requirements |
| --- | --- | --- |
| Quick Start diagnostic | Authored test cases and controlled Node transport; offline receipt replay | Node only |
| Live CPU — deterministic | Real restricted Docker workers, independent contract and mathematical planner, no model calls | Linux, Node, installed Docker image |
| Live CPU — model-assisted | Real workers and requests to a locally configured CPU inference server | Same, plus installed model and endpoint |
| Live GPU — model-assisted | Same product code, explicit inference endpoint on a GPU-backed server | Same, plus independently verified GPU residency |
| Offline replay | Recompute a previously pinned receipt; no candidate or model execution | Node only |

Read [RUNBOOK.md](RUNBOOK.md) for exact commands, expected outcomes, installed versus fresh prerequisites, independent pins and evidence collection. [EVIDENCE.md](EVIDENCE.md) distinguishes current live evidence from historical or controlled results. [ENVIRONMENT.md](ENVIRONMENT.md) lists configuration variables and credentials; no paid service is required. 

## Offline diagnostics

`node --test tests/smoke.mjs tests/jury-smoke.mjs` runs the controlled diagnostics and distribution checks without a model server or Docker daemon (an authored local Node worker, not physical container qualification). `tests/trap-pack-results.json` retains historical incomplete and negative outcomes; `tests/trap-v3-results.json` reports the three current official inputs with partial semantic coverage. Neither is an official score. Preserve actual run receipts separately.

## Prepare a live job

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

## Profiles

QUICKSTART uses short hybrid investigations with independent sentinels. RECOMMENDED adds reference-model calibration, hypothesis invention and subset invariants. ADVANCED adds bounded joint experimental design. Override budgets and policy settings in investigation.overrides; the inference protocol and model are independent. A default zero/one reference library is a conditional approximation, not semantic truth. Multiple model roles and new invariant languages are future work.

## Weighted impact evidence

For a declared finite contract, set the job's severity to `{"kind":"WEIGHTED_EXPOSURE","weights":[{"caseId":"case-a","weight":10},{"caseId":"case-b","weight":1}]}`, with exactly one integer weight (0 to 1000000) for each case, in contract order and at least one positive weight. Recompute the job file digest. These owner-declared impact points are not inferred from the model or measured currency loss.

The receipt retains the ordinary contract verdict and unweighted bounds, and adds exact weighted lower/upper bounds for BASE and HEAD violation exposure, conforming, regressed, corrected and persistent configurations, plus signed HEAD-minus-BASE change. Unknown labels may be either PASS or FAIL; each marginal bound is sharp over independent completions of those labels, not necessarily jointly attainable with every other bound. No probability, population generalization or verified physical identity is implied. A zero-weight case can still yield a rejecting counterexample.

## Integer residual evidence

For numeric equality contracts, set severity to `{"kind":"INTEGER_RESIDUAL","properties":[{"caseId":"case-a","propertyId":"total","range":{"min":0,"max":5000}}]}`, with exactly one selected integer-valued equality property per case in contract order. Use a common integer unit across cases (for example cents, not mixed currencies); `range:null` declares no finite bound for unobserved values. Recompute the job digest.

The certificate reports signed and absolute observed residual sums, exact totals only when every selected value is comparable, and exact marginal bounds conditional on independent completions within declared integer ranges. An observed non-integer/missing value makes the numeric total incomplete; a range contradiction invalidates conditional bounds, not the observed residuals. Missing observations without a declared range also suppress finite conditional bounds. All arithmetic is exact with decimal-string results, including sums exceeding JavaScript's safe integer range. HEAD-minus-BASE changes are separate from the underlying contract verdict. Declared ranges are not proven, and these finite sums are neither extrapolated loss nor release authority.

For local deterioration that may be hidden by aggregate cancellation, use `INTEGER_RESIDUAL_CHANGE` with the same properties. The receipt additionally separates positive and negative changes in each case's absolute residual, worst local deterioration/improvement, and counts of deteriorated, improved and unchanged cases. Counts and exact integer quantities are decimal strings. Observed paired sums exclude incomplete pairs; full totals and conditional marginal bounds use the same comparability and range rules. A zero net change does not imply absence of deterioration. No change to the independent verdict.

## Documentary intake

`node src/lomia.mjs intake --kind issue --input INPUT --input-sha SHA256 --config CONFIG --config-sha SHA256 --out NEW_DIR` analyzes an untrusted document using fixed V3 instructions. `verify-intake --receipt RECEIPT --receipt-sha SHA256 --input INPUT --input-sha SHA256` verifies its scope and findings structure. Findings are advisory, not a verified diagnosis or authorization.

## Safety and limits

Explicit local or HTTPS remote endpoints only, no redirects, no automatic fallback or retry. The HTTP protocols implemented are Ollama chat and OpenAI-compatible chat completions; compatibility is not a guarantee that every server honors each parameter. Configuration declares capabilities and checks supported combinations; terminal output, identity, JSON/schema and reported usage are checked per response. No model tool execution. Token budgets based on reported usage are stop-before-next-call thresholds, not hard pre-dispatch cost caps. Physical model identity, resource exclusivity, statistical entropy and remote cancellation require independent observations. Do not share raw receipts or source/contract artifacts until reviewed for sensitive contents. A timeout does not prove that remote inference stopped.

The included examples are development controls, not independent held-out evidence. Real multi-provider qualification must be documented separately.


## Optional semantic hypothesis stage

On RECOMMENDED or ADVANCED, the separate `semantic` command makes one bounded inference call to read explicitly approved BASE/HEAD source, contract and intent, and propose up to two input predicates. It sends these materials to the configured endpoint only after explicit source disclosure approval; inspect them for secrets before approval. It never executes proposed code. The interpreter supports bounded boolean combinations, existence and exact scalar comparisons (integer order comparisons); a hypothesis with missing or incompatible operands is rejected. The resulting prediction vectors enrich the planning library, not the contract or fixed statistical reference.

    node src/lomia.mjs semantic --job JOB --job-sha SHA --config CONFIG --config-sha SHA --out NEW_DIR --share-source yes

The private output contains `semantic-receipt.json`, `semantic-finding.json` and `job/semantic-job.json` with unchanged pinned input artifacts. Use the reported new job digest with the normal run command. To replay the semantic receipt independently:

    node src/lomia.mjs verify-semantic --job ORIGINAL_JOB --job-sha SHA --config CONFIG --config-sha SHA --receipt RECEIPT --receipt-sha SHA

This reconstructs the hypotheses and augmented job digest without inference. A new experiment must count this additional call and its tokens/time, separately from the later investigation. Rejected, redundant and unavailable hypotheses remain in the receipt. Source disclosure, reported model identity and actual remote termination still require independent operational judgment. Do not publish private receipts or source copies. The semantic stage has no integration authority and cannot tighten certified bounds merely by adding a model.


## Check the configured inference endpoint

    node src/lomia.mjs probe --config CONFIG --config-sha SHA

This sends exactly one small synthetic JSON request via the selected inference adapter. It requires no worker, container, repository checkout or source disclosure. The response is checked for the expected model, terminal reason and exact probe answer; the response and normalized receipt metadata are returned, with sanitized events on stderr. It is a connectivity and response-format check, not a physical identity or remote-stop certificate. Use a locally approved model and resource window; no retries.

Optional `inference.headers` contains up to eight non-secret X-prefixed HTTP metadata headers for a deployment gateway, for example `{"X-Client":"my-client","X-Protocol-Version":"1"}`. Authentication remains separate (`LOMIA_API_KEY` for bearer auth). Authorization, forwarding, credential-related header names, duplicate case-insensitive names and unsafe values are refused. Do not place credentials in metadata headers or configuration. Configuration-only changes select endpoint, protocol, model and metadata; the core and receipt verifier are unchanged. HTTP is permitted on explicit loopback or explicitly selected private IPv4 networks; remote HTTPS requires explicit network and billing selection.

For a trusted private network, select `dataPolicy: {"network":"explicit-private","billing":"local-no-charge"}` and a canonical literal IPv4 endpoint in RFC1918 or RFC6598 space. Cleartext HTTP requires `auth: "none"`; use HTTPS for bearer credentials. No DNS aliases, public addresses, redirects or automatic network discovery are enabled by this policy. The operator remains responsible for network access, trust and actual charges. This configuration does not grant host network permissions.

## Optional live evidence capture

With an independently started recorder ready, use the same inference-enabled job and configuration (batch and budget at least two). Supply a unique run identity and the exact observed Git revision. The recorder, not this declaration, must establish physical continuity and revision identity.

    LOMIA_CAPTURE_READY=1 node src/lomia.mjs run --job JOB --job-sha SHA --config CONFIG --config-sha SHA --out NEW_DIR --capture-run-id RUN_ID --capture-revision GIT_SHA

The live stdout stream contains only ordered stage names, run identity, evidence digests and a scoped verdict. Preserve the original `capture-stream.ndjson`, `capture-private/`, `capture-status.json`, `receipt.json`, inference and planning events, and the independently recorded original media. A failed model, incomplete first paired batch or cancelled campaign cannot produce a complete ten-stage capture. An interrupted capture is not proof of an interrupted investigation. Keep failures and original timings; do not reconstruct a live stream from terminal results.

    node src/lomia.mjs verify-capture --receipt RECEIPT --receipt-sha SHA --request-sha SHA --capture-dir CAPTURE_PRIVATE --stream STREAM --stream-sha SHA --revision GIT_SHA

The verifier checks the pinned V4 receipt and ten source/stream correspondences. It does not authenticate the physical backend, recorded timestamps, declared revision or video continuity. Keep private sources confidential. No integration or publication authority.

## Residual variation on a declared forest

For integer equality properties in a common unit, select `INTEGER_RESIDUAL_GRAPH` instead of `INTEGER_RESIDUAL` and add `edges`: an array of `{"from":"case-a","to":"case-b","weight":1}`. Endpoints follow contract order, positive integer weights are dimensionless (1–1000000); the undirected graph must be acyclic, with at least one edge and at most 64 vertices. Isolated cases remain in ordinary residual totals but not graph variation. The operator must justify the neighborhood and common unit; the model cannot declare these as oracle truth.

For each revision the weighted total variation is the sum of edge weights times absolute differences of **signed** oracle residuals. For partial observations, finite declared value intervals define conditional sharp marginal bounds across independent integer completions. The shared vertices are optimized jointly, not as independent edges. Observed incompatible values, contradicted ranges or missing bounds at connected vertices disable the conditional graph bound. Fully comparable edges still contribute observed variation. The exact change and conditional HEAD-minus-BASE bounds are reported separately.

A constant residual within a connected component has zero variation even when every value is wrong. Read the ordinary absolute residual sum and contract verdict alongside the graph result. This is a discrete seminorm-like diagnostic, not a certified physical topology, causal inference, proof of correctness or a demonstrated constitutive-relation error estimator.

## Vector conservation residuals

Select `CONSERVATION_RESIDUALS` for signed residuals of independently declared `linear-conservation` properties. Specify one to eight distinct components, each with an ID, unit and a property reference for every case in contract order. Each range is either null or a finite integer interval for the signed residual itself (canonical decimal strings, at most 96 characters).

Example with a one-case contract containing a conservation property named balance:

    {"kind":"CONSERVATION_RESIDUALS","components":[{"id":"mass","unit":"g","properties":[{"caseId":"case-1","propertyId":"balance","range":{"min":"-100","max":"100"}}]}]}

Each component reports local BASE/HEAD residuals, signed sum, absolute sum, positive and negative magnitude separately, and paired local absolute deterioration, improvement and net change. No sum across different units or components is asserted. Conditional marginal extrema are sharp on the independently completed residual box, not necessarily on the actual realizable output set: shared fields can couple different relations. Missing bounds, incompatible observed values and contradicted ranges disable the affected conditional certificate, not the original contract verdict. A zero residual in every measured relation does not prove equality of datasets, absence of faults, or a bound on solution error without additional injectivity/stability assumptions.
