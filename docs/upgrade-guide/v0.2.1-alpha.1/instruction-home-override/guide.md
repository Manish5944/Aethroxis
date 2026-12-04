---
kind: upgrade-guide
description: "The `agent-instructions` row no longer accepts `dshHome`; instruction loading always resolves the harness home from `$AETHROXIS_HOME` or `~/.aethroxis`."
---

# Instruction loading resolves one harness home

English | [中文](guide.zh.md)

## Change

`@aethroxis/agent-instructions` removed its `dshHome` config field. The plugin resolves the harness home through `resolveDshHome()` from `@aethroxis/home-paths`, like every other harness consumer: the home is `$AETHROXIS_HOME` when it is set and non-blank, otherwise `~/.aethroxis`, with tilde expansion.

A `cordis.yml`, profile patch, or `--patch` overlay that still sets `dshHome` on the `agent-instructions` row has no effect: the row keeps the stray key and the plugin ignores it, so instruction loading follows the process home. Other providers, such as `dsh-skill-filesystem` and `dsh-shell-env`, keep their own home fields; this removal covers the instruction loader only.

## Migration

1. Delete `dshHome` from the `agent-instructions` row in `cordis.yml`, `$AETHROXIS_HOME/cordis.patch.yml`, `$AETHROXIS_HOME/profiles/<profile>/cordis.patch.yml`, and any `--patch` overlay.
2. Where the override pointed at a non-default home, export `AETHROXIS_HOME` for the process instead, so every harness consumer reads that home.
3. Confirm with `dsh --profile <profile> --dump-config` that the `agent-instructions` row lists only its remaining fields, and that a new session's first request shows `Instructions from: $AETHROXIS_HOME/AGENTS.md` (or `~/.aethroxis/AGENTS.md`) when that file exists.
