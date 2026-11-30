# Reproduce the selected hybrid arm (optional live run)

This is the actual experimental condition, not a promised repeat outcome. The model can select different cases. The full owner launcher had machine-specific resource guards and recording UI; the portable adapter below contains its `start_adapter` function verbatim, with a generic local-only wrapper. It performs no response rewriting, no retries, and at most two POSTs. Schema choices are built only from the actual current prompt (`available`, `abstractModels`, `modelSlots`). The `NEW` hypothesis and invariant invention are not enabled in this arm; the product engine itself is unchanged.

Prerequisites: Linux, Node >=22.13, Python 3, Docker with an installed compatible Node 22+ worker image, an approved installed local Ollama server and model (actual: Qwen3.5, owner-observed digest in `../traces/hybrid/acquisition.json`). Independently confirm exclusive disposable Docker/GPU resources and no offload if claiming GPU-only; the generic adapter does not perform hardware admission or cancellation attestation. Do not expose the loopback adapter to other users or networks. No automatic downloads or paid calls.

Terminal A, from the extracted release root, using a fresh private directory **outside** the checkout:

```sh
python3 reproduce/ollama-existing-hypotheses.py --upstream http://127.0.0.1:11434 --model qwen3.5:latest --out /tmp/lomia-adapter-01
```

Adjust the port only for the existing local server. The first printed line is the newly allocated loopback adapter URL. Keep the process running. Terminal B, after approving local resources:

```sh
# Substitute the exact printed URL and an already-installed image.
export ENDPOINT=http://127.0.0.1:REPLACE_PORT/api/chat
export IMAGE=$(docker image inspect --format '{{.Id}}' node:22-bookworm-slim)
export WORK=$(mktemp -d)
node --input-type=module -e 'import {readFileSync,writeFileSync} from "node:fs"; const c=JSON.parse(readFileSync("traces/hybrid/prepared/config.json")); c.inference.endpoint=process.env.ENDPOINT; writeFileSync(process.env.WORK+"/config.json",JSON.stringify(c,null,2)+"\n",{flag:"wx"});'
CONFIG_SHA=$(sha256sum "$WORK/config.json" | cut -d' ' -f1)
node reproduce/prepare-hybrid-transaction.mjs "$WORK/job" "$IMAGE" "$WORK/config.json" "$CONFIG_SHA" regression
JOB_SHA=$(sha256sum "$WORK/job/job.json" | cut -d' ' -f1)
node src/lomia.mjs run --job "$WORK/job/job.json" --job-sha "$JOB_SHA" --config "$WORK/config.json" --config-sha "$CONFIG_SHA" --out "$WORK/run"
RUN_EXIT=$?
printf 'Run exit: %s\n' "$RUN_EXIT"
```

Use the preflight request pin in `$WORK/job/preflight.json` and the receipt hash independently observed at acquisition for `node src/lomia.mjs verify`. Exit 2 is a counterexample; 3 is inconclusive/unavailable, not necessarily a crash. New request digest differs if configuration or image differs. Inspect all outputs and reconcile backend terminal state before stopping the adapter with Ctrl-C. Do not automatically retry on an uncertain state. The portable wrapper does not reproduce the private OBS presentation or owner host checks. To replay the selected original experiment without Docker, Ollama or Python adapter execution, follow the runbook instead.
