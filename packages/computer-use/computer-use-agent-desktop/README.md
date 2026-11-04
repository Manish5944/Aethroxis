---
description: "Native computer-use provider integrating agent-desktop for accessibility-driven desktop automation."
kind: "package-reference"
---

# @deepseek-ai/dsh-computer-use-agent-desktop

## Summary

Provides AI coding agents with reliable native desktop computer-use capabilities by integrating `agent-desktop`. Instead of relying on vision models or guessing pixel coordinates from screenshots, this provider directly queries operating system accessibility trees (Windows UI Automation, macOS Accessibility API, Linux AT-SPI) to deliver structured JSON element hierarchies with unique, stable `@ref` IDs.

## Features

- **Semantic DOM & Accessibility Tree**: Reads the native OS accessibility tree as structured JSON.
- **Headless & Background**: Actions run headlessly by default, keeping the human user's mouse cursor free.
- **Deterministic Targeting**: Clicks, types, and selects targets using qualified `@<snapshot_id>:eN` element references.
- **Full Application Lifecycle**: Launches and gracefully closes native desktop applications.

## Tools Exposed

1. `desktop_snapshot`: Capture accessibility tree as structured JSON with `@ref` IDs.
2. `desktop_click`: Click an element via its qualified `@<snapshot_id>:eN` reference.
3. `desktop_type`: Type text into a target element or active input field.
4. `desktop_press_key`: Send keyboard shortcuts and key combinations.
5. `desktop_launch_app`: Launch or focus any native desktop application.
6. `desktop_close_app`: Gracefully quit or terminate an application.
7. `desktop_list_apps`: List all running GUI applications and visible windows.
8. `desktop_wait`: Wait for a specified duration or UI element state change.

## Usage

Mount this package alongside `@deepseek-ai/dsh-computer-use` in your Cordis composition:

```yaml
- name: '@deepseek-ai/dsh-computer-use'
- name: '@deepseek-ai/dsh-computer-use-agent-desktop'
```
