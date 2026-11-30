#!/usr/bin/env python3
"""Portable wrapper of the experimentally used loopback adapter; no new model logic.
The start_adapter function below is extracted byte-for-byte from the owner launcher.
This wrapper is for a trusted local operator, not a network service.
"""
import argparse, hashlib, http.server, json, os, pathlib, threading, time
import urllib.request, urllib.error
from urllib.parse import urlsplit

ADAPTER = ADAPTER_THREAD = ADAPTER_ENDPOINT = None
MODEL = API = OUT = None

def need(value, message):
    if not value:
        raise RuntimeError(message)

def save(name, value):
    with (OUT / name).open("x") as f:
        json.dump(value, f, indent=2, ensure_ascii=False)
        f.write("\n")

def start_adapter():
    global ADAPTER, ADAPTER_THREAD, ADAPTER_ENDPOINT

    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs):
            return None

    opener = urllib.request.build_opener(
        urllib.request.ProxyHandler({}),
        NoRedirect()
    )

    show_request = urllib.request.Request(
        API + "/api/show",
        data=json.dumps({"model": MODEL}).encode(),
        headers={"Content-Type": "application/json"}
    )

    with opener.open(show_request, timeout=15) as r:
        model_info = json.load(r)

    save("ollama-model-show-private.json", model_info)

    thinking = model_info.get("thinking")
    if isinstance(thinking, dict) and "values" in thinking:
        need(False in thinking["values"],
             "Model does not declare thinking-off support")

    custody = OUT / "adapter-private"
    custody.mkdir(mode=0o700)

    class Handler(http.server.BaseHTTPRequestHandler):
        calls = 0

        def log_message(self, *args):
            pass

        def respond(self, status, raw):
            self.send_response(status)
            self.send_header(
                "Content-Type", "application/json"
            )
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            try:
                self.wfile.write(raw)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def do_POST(self):
            if self.path != "/api/chat":
                self.respond(404, b'{}')
                return

            if Handler.calls >= 2:
                self.respond(429, b'{}')
                return

            Handler.calls += 1
            index = Handler.calls

            d = custody / ("call-%02d" % index)
            d.mkdir(mode=0o700)

            started = time.monotonic()

            try:
                self.connection.settimeout(10)

                n = int(self.headers["Content-Length"])
                need(0 < n <= 131072, "Request size")

                raw = self.rfile.read(n)
                need(len(raw) == n, "Incomplete request")

                (d / "original-request.json").write_bytes(raw)
                body = json.loads(raw)

                need(
                    set(body) == {
                        "model", "messages", "stream",
                        "options", "format"
                    },
                    "Unexpected request envelope"
                )

                need(body["model"] == MODEL, "Model mismatch")
                need(body["stream"] is False, "Streaming refused")
                need(body["format"] == "json", "JSON mode required")

                need(
                    body["options"].get("num_ctx") == 8192
                    and body["options"].get("num_predict") == 1536,
                    "Unexpected generation budget"
                )

                # Unique transformation prospective.
                body["think"] = False

                # Derive schema exclusively from the actual
                # prospective prompt supplied by LOMIA.
                data = json.loads(body["messages"][1]["content"])

                available = [
                    c["caseId"] for c in data["available"]
                ]

                hypotheses = [
                    m["id"] for m in data["abstractModels"]
                ]

                slots = data["modelSlots"]

                need(
                    type(slots) is int
                    and 1 <= slots <= len(available),
                    "Invalid directed slots"
                )

                need(
                    len(available) == len(set(available))
                    and len(hypotheses) > 0
                    and len(hypotheses) == len(set(hypotheses)),
                    "Invalid prospective domain"
                )

                # Existing-hypothesis arm.
                # No selected case or hypothesis is injected.
                schema = {
                    "type": "object",
                    "properties": {
                        "caseIds": {
                            "type": "array",
                            "items": {
                                "type": "string",
                                "enum": available
                            },
                            "minItems": slots,
                            "maxItems": slots
                        },
                        "hypothesis": {
                            "type": "string",
                            "enum": hypotheses
                        },
                        "predictions": {"type": "null"},
                        "invariant": {"type": "null"}
                    },
                    "required": [
                        "caseIds",
                        "hypothesis",
                        "predictions",
                        "invariant"
                    ],
                    "additionalProperties": False
                }

                body["format"] = schema

                (d / "prospective-schema.json").write_text(
                    json.dumps(schema, indent=2) + "\n"
                )


                forwarded = json.dumps(
                    body, ensure_ascii=False,
                    separators=(",", ":")
                ).encode()

                (d / "forwarded-request.json").write_bytes(
                    forwarded
                )

                req = urllib.request.Request(
                    API + "/api/chat",
                    data=forwarded,
                    headers={"Content-Type": "application/json"}
                )

                try:
                    response = opener.open(req, timeout=140)
                except urllib.error.HTTPError as e:
                    response = e

                with response as r:
                    status = r.status
                    answer = r.read(131073)

                (d / "original-response.json").write_bytes(answer)

                need(len(answer) <= 131072,
                     "Response exceeds size limit")

                try:
                    obj = json.loads(answer)
                except ValueError:
                    obj = {}

                meta = {
                    "call": index,
                    "httpStatus": status,
                    "durationSeconds": time.monotonic() - started,
                    "originalRequestSha256":
                        hashlib.sha256(raw).hexdigest(),
                    "forwardedRequestSha256":
                        hashlib.sha256(forwarded).hexdigest(),
                    "responseSha256":
                        hashlib.sha256(answer).hexdigest(),
                    "thinkRequested": False,
                    "done": obj.get("done"),
                    "doneReason": obj.get("done_reason"),
                    "promptTokens": obj.get("prompt_eval_count"),
                    "completionTokens": obj.get("eval_count")
                }

                (d / "terminal.json").write_text(
                    json.dumps(meta, indent=2) + "\n"
                )

                self.respond(status, answer)

            except Exception as e:
                (d / "error.json").write_text(json.dumps({
                    "error": str(e),
                    "terminalReconciliationRequired": True
                }))

                self.respond(502, b'{"error":"adapter failure"}')

    ADAPTER = http.server.HTTPServer(
        ("127.0.0.1", 0), Handler
    )

    ADAPTER_ENDPOINT = (
        "http://127.0.0.1:"
        + str(ADAPTER.server_port)
        + "/api/chat"
    )

    save("adapter-condition.json", {
        "upstream": API + "/api/chat",
        "localEndpoint": ADAPTER_ENDPOINT,
        "transformation": {
            "think": False,
            "format": "dynamic-json-schema",
            "hypothesisScope": "existing-library",
            "predictions": "null",
            "invariant": "null"
        },
        "model": MODEL,
        "maximumCalls": 2,
        "retry": False,
        "responseTransformation": False
    })

    ADAPTER_THREAD = threading.Thread(
        target=ADAPTER.serve_forever,
        daemon=True
    )
    ADAPTER_THREAD.start()

def main():
    global MODEL, API, OUT
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--upstream", default="http://127.0.0.1:11434")
    parser.add_argument("--model", default="qwen3.5:latest")
    parser.add_argument("--out", required=True, type=pathlib.Path)
    args = parser.parse_args()
    u = urlsplit(args.upstream)
    need(u.scheme == "http" and u.hostname == "127.0.0.1" and u.port is not None
         and u.path in ("", "/") and not (u.username or u.password or u.query or u.fragment),
         "Explicit loopback HTTP upstream required")
    API, MODEL, OUT = args.upstream.rstrip("/"), args.model, args.out.resolve()
    os.umask(0o077)
    OUT.mkdir(mode=0o700)
    try:
        start_adapter()
        print(ADAPTER_ENDPOINT, flush=True)
        print("Private request/response custody:", OUT, flush=True)
        print("Keep this process running through the investigation. Ctrl-C after terminal reconciliation.", flush=True)
        while ADAPTER_THREAD.is_alive():
            ADAPTER_THREAD.join(1)
    except KeyboardInterrupt:
        pass
    finally:
        if ADAPTER is not None:
            ADAPTER.shutdown()
            ADAPTER.server_close()
            ADAPTER_THREAD.join(timeout=10)

if __name__ == "__main__":
    main()
