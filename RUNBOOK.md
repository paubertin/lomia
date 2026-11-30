# Lomia — judge runbook

## Quick Start: offline diagnostic (no account, no Docker)
From the extracted or cloned repository on Linux with Node.js >=22.13:

    node --version
    node --test tests/smoke.mjs tests/jury-smoke.mjs

The tests execute authored controls using a local Node subprocess and an injected transport. They are not a live Docker run, nor model inference. No npm install, API key or network is needed. The controlled regression returns a counterexample and replays its receipt against independent pins.

## Live CPU: deterministic mathematical investigation
Use a disposable Linux host with Node.js >=22.13, a working local Docker daemon, and an already installed Node 22+ image. On Windows, use a Linux environment with Docker accessible in that environment. Do not use a production daemon. Install prerequisites separately; the agent does not install them.

    node --version
    docker version
    IMAGE=$(docker image inspect --format '{{.Id}}' node:22-bookworm-slim)
    test -n "$IMAGE"

If the image is absent, choose an existing compatible image or explicitly approve downloading one using your own network. No automatic downloads. Use a fresh output directory for each run. The full deterministic example covers 12 transaction cases with a declared independent oracle; the expected same-author regression is a duplicate charge.

    node src/quickstart.mjs --scenario transactions --variant regression --image "$IMAGE" --out example-cpu
    node --input-type=module -e 'import {readFileSync,writeFileSync} from "node:fs";const c=JSON.parse(readFileSync("config.math.example.json"));c.investigation.overrides={budget:12,batch:4};writeFileSync("config.cpu.local.json",JSON.stringify(c,null,2)+"\n",{flag:"wx",mode:0o600})'
    JOB_SHA=$(sha256sum example-cpu/job.json | cut -d' ' -f1)
    CONFIG_SHA=$(sha256sum config.cpu.local.json | cut -d' ' -f1)
    node src/lomia.mjs check-job --job example-cpu/job.json --job-sha "$JOB_SHA" --config config.cpu.local.json --config-sha "$CONFIG_SHA" > preflight-cpu.json
    mkdir -p outputs
    node src/lomia.mjs run --job example-cpu/job.json --job-sha "$JOB_SHA" --config config.cpu.local.json --config-sha "$CONFIG_SHA" --out outputs/cpu-01
    RUN_EXIT=$?
    printf 'Run exit: %s\n' "$RUN_EXIT"

Do not run this under shell errexit unless expected nonzero statuses are handled. Exit 2 is a detected counterexample with required run checks satisfied; 0 is acceptance on declared cases only, 3 inconclusive or unavailable, 130 cancelled. Inspect finding.json and receipt.json, not just the code. A real deterministic run has real container calls but no model calls. This example has not been physically qualified on every host. For a clean authored control, use --variant clean and a new directory.

## Live CPU or Live GPU: model-assisted investigation
Use the same Docker prerequisites. Separately install and start an approved local inference server with an installed chat model that supports the configured protocol and bounded JSON responses. Ollama on a CPU or GPU host is one option. The agent never installs, loads or downloads models itself. No paid account required. CPU or GPU describes the inference backend; worker execution still uses normal Docker. Use an already installed model suitable for available memory and latency. A full fresh model download or OS/runtime install may take longer than 15 minutes; record it separately, never count a preinstalled run as a fresh installation.

    cp config.ollama.example.json config.inference.local.json
    # Edit requested model, expected response label, endpoint and capabilities.
    # For another server use config.compatible.example.json instead.
    MODEL_CONFIG_SHA=$(sha256sum config.inference.local.json | cut -d' ' -f1)
    node src/lomia.mjs check-config --config config.inference.local.json --config-sha "$MODEL_CONFIG_SHA"

For an explicitly approved real model call, run the optional probe below. It performs a small real inference request, not just a health check. It does not prove GPU residency or remote termination.

    node src/lomia.mjs probe --config config.inference.local.json --config-sha "$MODEL_CONFIG_SHA"

For an unattended real investigation use a newly created job with the same pinned image, and keep the independently measured preflight request digest.

    node src/quickstart.mjs --scenario transactions --variant regression --image "$IMAGE" --out example-live
    LIVE_JOB_SHA=$(sha256sum example-live/job.json | cut -d' ' -f1)
    node src/lomia.mjs check-job --job example-live/job.json --job-sha "$LIVE_JOB_SHA" --config config.inference.local.json --config-sha "$MODEL_CONFIG_SHA" > preflight-live.json
    mkdir -p outputs
    node src/lomia.mjs run --job example-live/job.json --job-sha "$LIVE_JOB_SHA" --config config.inference.local.json --config-sha "$MODEL_CONFIG_SHA" --out outputs/live-01
    RUN_EXIT=$?
    printf 'Run exit: %s\n' "$RUN_EXIT"

QUICKSTART may abstain with a small budget. The exact admitted proposal and backend responses determine what happened; do not hardcode a rejecting result or retry until a desired outcome. A run without an admitted model proposal is not a successful hybrid run. A local probe and a model label do not certify device placement. For a GPU claim, independently retain model digest and backend GPU-residency telemetry during the run; for a CPU claim, independently verify CPU placement. Review output privacy before sharing.

## Offline replay (not a new run)
Use the separately retained preflight request hash and a receipt hash observed independently at acquisition. Do not derive a supposed trusted hash only from an untrusted file you are about to verify.

    node src/lomia.mjs verify --receipt outputs/live-01/receipt.json --receipt-sha RECEIPT_SHA256 --request-sha REQUEST_SHA256

This verifies consistency of the stored evidence, not physical execution, backend identity or timestamp authenticity. For live capture, follow the capture commands in README; retain the actual original stream and media, never regenerate a live trace from a terminal report.

## Setup timing and troubleshooting
Time the first fresh checkout on an independent host, including prerequisite installation if absent, config, smoke, real run and receipt replay. Record each segment, machine and software versions, download sizes, exit status, any intervention and total elapsed time; explicitly distinguish preinstalled prerequisites. Do not claim a fresh-setup duration before measuring it. If Docker permissions are missing, stop and ask the host administrator; do not change daemon permissions. If the model is absent or incompatible, stop and select an approved installed model. If any execution state is unknown, reconcile it before retrying. No mandatory account, secrets or paid plan.

## Selected physical run and deterministic evidence: offline replay

No inference or Docker is involved. From the extracted release root:

```sh
node src/lomia.mjs verify --receipt traces/hybrid/receipt.json --receipt-sha 2a9b8380e6eb4f5d6f8343c31dc9f52cef13a6431723e877e7b565bac6c403d1 --request-sha da466d8b25836184171844afd75330f072c011b47d5895281c82d790d8a0d0b7
node src/lomia.mjs verify-capture --receipt traces/hybrid/receipt.json --receipt-sha 2a9b8380e6eb4f5d6f8343c31dc9f52cef13a6431723e877e7b565bac6c403d1 --request-sha da466d8b25836184171844afd75330f072c011b47d5895281c82d790d8a0d0b7 --capture-dir traces/hybrid/capture-private --stream traces/hybrid/capture-stream.ndjson --stream-sha 047e0d64d4926fc2ae379d8fbcb684a9c52224e72275d8297d1031cc49757bb4 --revision 533bde5ccec589c5a65723a88ca653afbb73af7a
```

For the six deterministic receipts, use the pins in `traces/multidomain/summary.json` and each scenario's `preflight.json`. The original organizer documents are not distributed, so the three Trap documentary receipts cannot be replayed without them. The optional exact hybrid recipe is [reproduce/README.md](reproduce/README.md).

Installation timing for this exported artifact with preinstalled Node is in `QUALIFICATION.json`; this excludes downloading Node, Docker, worker images and model weights.
