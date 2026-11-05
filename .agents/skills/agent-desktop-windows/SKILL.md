---
name: agent-desktop-windows
description: Windows platform guide for operating desktop apps with agent-desktop, UIA trees, PowerShell quoting, and permissions.
---

# agent-desktop-windows

Windows platform guide for the `agent-desktop` CLI and Aethroxis desktop automation.

Requires Windows 10 1809+ / Windows Server 2019+ (x64 or ARM64). Run in the interactive desktop session of the signed-in user.

## First Contact Rules for Windows

1. **Quote every ref in PowerShell:**
   PowerShell reads a bare `@token` as the splatting operator and deletes it before the command runs. Always quote refs:
   `agent-desktop click '@s8f3k2p9:e1'` or `set-value '@s8f3k2p9:e1' hi`.

2. **A window behind another window is drivable. A minimized one is not:**
   Minimized windows report `offscreen`. Run `agent-desktop restore --app <name>` and snapshot again.

3. **No permission dialog exists on Windows:**
   `permissions` reports `automation` as `not_required`. Same-integrity targets are accessible directly.

4. **`type` needs `--headed`:**
   Typing synthesizes keystrokes through `SendInput`. For headless semantic changes, prefer `set-value`.

5. **Shortcuts:**
   In key combos, `cmd` and `meta` map to the Windows key (`Win`). For copying, use `ctrl+c`.
