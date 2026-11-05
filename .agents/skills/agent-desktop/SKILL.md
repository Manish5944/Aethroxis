---
name: agent-desktop
description: Operate desktop applications on macOS, Windows and Linux through native accessibility trees using agent-desktop.
---

# agent-desktop

`agent-desktop` is a CLI and automation engine that lets an AI agent observe and operate desktop applications through the OS accessibility tree (UI Automation on Windows, Accessibility API on macOS, AT-SPI on Linux). Every command prints one JSON envelope (`ok`, `data` or `error`). The observe, act, and verify loop runs in the agent.

## The Observe-Act-Verify Loop

Use `find` when you know the role or exact name. Otherwise map the app first and drill into one region:

```bash
agent-desktop snapshot --skeleton --app "Notes" -i --compact   # shallow map
agent-desktop snapshot --root @s8f3k2p9:e3 -i --compact        # drill into region
agent-desktop click @s8f3k2p9:e12                              # act on qualified ref
agent-desktop snapshot --root @s8f3k2p9:e3 -i --compact        # verify state
```

- A small app needs no skeleton. Take a full `snapshot -i`.
- `-i` keeps interactive nodes only.
- Output refs are qualified: `@<snapshot_id>:e<N>`, for example `@s8f3k2p9:e1`.
- A `--root` drill adds its refs to the same snapshot id.
- After an async step, use `wait` instead of sleep.

## Refs

- Output refs are qualified: `@<snapshot_id>:e<N>` (e.g., `@s8f3k2p9:e1`).
- Refs are valid for one snapshot. After any UI change, re-drill or take a new snapshot.
- Only addressable elements get refs. Static text and inert containers do not.
- `STALE_REF`: the element is gone or no longer matches. Take a fresh snapshot.
- `AMBIGUOUS_TARGET`: an identical element appeared. Act on a unique control.

## Delivery and Retry

Action results carry `data.disposition` and errors carry `error.disposition`:
- Retry only when `disposition.retry` is `safe` (`not_delivered`).
- On any other delivery value, read the live state (`get`, `is`, or fresh snapshot) before acting again.

## Available Cordis Tools in Aethroxis

When `@deepseek-ai/dsh-computer-use-agent-desktop` is mounted:
- `desktop_snapshot`: Capture accessibility tree as JSON with `@ref` IDs.
- `desktop_click`: Click element by qualified `@ref`.
- `desktop_type`: Insert text into an element or focused field.
- `desktop_press_key`: Send keyboard shortcuts (`return`, `escape`, `ctrl+c`).
- `desktop_launch_app`: Launch application and activate window.
- `desktop_close_app`: Gracefully quit or terminate application.
- `desktop_list_apps`: List running applications and windows.
- `desktop_wait`: Wait for element, text, or timeout.
