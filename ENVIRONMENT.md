# Environment and credentials

The default diagnostic and deterministic worker modes require no API key. Local inference without authentication also requires no account or key. Configuration is a pinned JSON file, not environment-selected provider discovery.

| Name | Required? | Purpose |
| --- | --- | --- |
| LOMIA_API_KEY | Only for explicitly configured bearer authentication | Runtime credential; keep outside the repository, never place in JSON or custom headers |
| LOMIA_CAPTURE_READY | Only for an independently ready live recorder | Set to 1 only when the recorder is actually ready |

`.env.example` (identical to `ENVIRONMENT.example`) lists every variable; neither is loaded automatically. No dotenv loader is installed. Supply any required key using your trusted local secret-injection mechanism; never paste it into a tracked file or terminal recording. Clear it when done. For local no-auth examples, leave LOMIA_API_KEY unset. No paid API tier is required. Use explicit local no-charge model configuration. Never share config.local.json, *.local.json, credential files or unreviewed output directories.
