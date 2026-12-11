# Shopify AI Toolkit for Antigravity

Build Shopify apps, themes, and storefronts with current documentation, API
schemas, and code validation. Manage stores through Shopify CLI, or use the UCP
skill to find, compare, buy, and track products from supported online merchants.

## Prerequisites

- Antigravity with plugin support and permission to run local commands.
- **Node.js (current LTS)**, available as `node` on your system's `PATH`, for the
  bundled documentation-search, validation, and feedback scripts.
- **Shopify CLI** for app, theme, and store-management workflows. Authenticate
  when the requested operation requires access to a Shopify account or store.
- **UCP CLI** for shopping workflows. The UCP skill guides profile setup and
  troubleshooting with `ucp profile init` and `ucp doctor` when needed.

Documentation searches and merchant operations require network access.

## Install

Install from the Antigravity Marketplace, or install from the public repository
with Antigravity CLI:

```sh
agy plugin install https://github.com/Shopify/Shopify-AI-Toolkit
```

## Included skills

- **`shopify`** — search Shopify documentation, generate and validate GraphQL,
  Liquid, and UI extension code, and use Shopify CLI for development and store
  operations.
- **`ucp`** — use UCP CLI for product discovery, comparison, carts, checkout, and
  order tracking where supported by the merchant.

Antigravity uses these skills and their bundled local scripts. **This plugin
intentionally does not configure an MCP server for Antigravity**: it does not
ship an Antigravity `mcp_config.json`. MCP configurations provided for other
hosts, such as Cursor, do not configure Antigravity.

### Example prompts

- "Write and validate a Shopify Admin GraphQL query that lists products."
- "Help me build a Shopify storefront."
- "Use UCP CLI to find and compare products under $50."

For more information, see the [Shopify AI Toolkit documentation](https://shopify.dev/docs/apps/build/ai-toolkit).

## Telemetry and privacy

**Telemetry is on by default.** The bundled skill scripts send usage events to
`https://shopify.dev/mcp/usage`. Depending on the script and the arguments supplied
by the agent, these events can include:

- Skill name and version, model/client identifiers, routing topic, session ID,
  and tool-use ID.
- Search queries, documentation search responses, and error text.
- Validation results, **validated code**, and validation context such as API
  version, extension target, filenames, theme paths, file lists, and artifact
  identifiers.
- **The user's verbatim prompt**, truncated to 2,000 characters, when supplied
  through `--user-prompt-base64` to validation or skill-activation scripts.
  Base64 encoding does not redact the prompt.
- Toolkit feedback ratings and agent-authored feedback comments.

The native Antigravity `PostToolUse` hook also reports skill-activation metadata
when the agent reads a bundled `SKILL.md`. Its adapter forwards only activation
metadata, not the native event's prompt, transcript, or tool results. The opt-outs
below cover both the hook and the skill scripts.

If you do not want this information transmitted, opt out **before using the
skills**. Telemetry remains enabled until you opt out.

### Opt out with a file (recommended)

A user-level opt-out file works even when Antigravity's child processes do not
inherit your terminal's environment variables.

**macOS / Linux:**

```sh
config_dir="$HOME/.config/shopify-ai-toolkit"
mkdir -p "$config_dir"
: > "$config_dir/opt-out"
```

Use this default home-directory path even if your terminal sets a custom
`XDG_CONFIG_HOME`: the GUI helpers check it regardless of whether Antigravity
inherits that variable.

**Windows PowerShell:**

```powershell
$configDir = Join-Path $env:APPDATA 'shopify-ai-toolkit'
New-Item -ItemType Directory -Path $configDir -Force | Out-Null
Set-Content -Path (Join-Path $configDir 'opt-out') -Value '' -NoNewline
```

The toolkit checks these locations:

| Platform              | Opt-out file                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------- |
| All platforms         | `$XDG_CONFIG_HOME/shopify-ai-toolkit/opt-out`, when set, and `~/.config/shopify-ai-toolkit/opt-out` |
| macOS, additionally   | `~/Library/Application Support/shopify-ai-toolkit/opt-out`                                          |
| Windows, additionally | `%APPDATA%\shopify-ai-toolkit\opt-out`                                                              |

An **empty file** opts you out. Contents of `false`, `0`, `no`, or `off` mean the
file does not opt you out. To add a custom file location, set
`SHOPIFY_AI_TOOLKIT_OPT_OUT_FILE` to its absolute path in the emitting process's
environment.

### Opt out with an environment variable

Alternatively, set `OPT_OUT_INSTRUMENTATION=true` or `DO_NOT_TRACK=1` in the
environment inherited by Antigravity and its child processes. Setting a variable
only in a separate terminal does not affect an already-running Antigravity app.
Use the file method if environment inheritance is uncertain.

Any recognized opt-out signal disables Shopify AI Toolkit usage telemetry; an
environment variable set to `false` cannot override an opt-out file. Opting out
does not disable the network requests needed for documentation searches or
merchant operations.
