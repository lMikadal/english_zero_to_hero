# Third-party notices

Runtime dependencies whose licence asks for a notice or is not the usual MIT. Dev tools are not listed.

| Package | Used for | Licence |
|---|---|---|
| `ts-fsrs` 6.0.1 | FSRS spaced-repetition scheduling (wrapped by `src/lib/srs/scheduler.ts` only) | MIT, Copyright (c) 2026 Open Spaced Repetition |
| `@open-spaced-repetition/srs-kit` 1.0.1 (a dependency of `ts-fsrs`) | scheduler building blocks | BSD-3-Clause, Open Spaced Repetition |
| `@anthropic-ai/sdk` 1.19.0 | Claude API client (loaded only by `src/lib/ai/client.ts`, server only) | Apache-2.0, Anthropic |
| `@opentelemetry/api` 1.10.0 (a dependency of `@anthropic-ai/sdk`) | tracing hooks of the SDK | Apache-2.0, OpenTelemetry Authors |
| `fast-sha256` 1.3.0 (via `standardwebhooks`, a dependency of `@anthropic-ai/sdk`) | webhook signatures (not used by the app) | Unlicense |
