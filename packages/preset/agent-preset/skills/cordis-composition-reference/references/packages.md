# Loadable Harness plugin packages

This file is GENERATED from workspace manifests (`scripts/gen-plugin-packages.ts`) and verified fresh by `pnpm run verify-plugin-packages` (part of `doc-sync`); do not edit it by hand.

Every package below exports a Cordis plugin that a bundle patch can name in a Loader row. `Config` marks packages whose row accepts a `config` mapping; query `Config.listConfigs` through `cordis_inspect_query` (filter by `name`, then query the `entry` id) for the mounted schema. Packages under `experimental` are pre-stable.

## acp

| Package | Config | Description |
|---|---|---|
| `@aethroxis/acp` | yes | Automation-only Agent Client Protocol server for driving Aethroxis agents over JSON-RPC stdio |

## api

| Package | Config | Description |
|---|---|---|
| `@aethroxis/api-account-controller` | no | Expose safe account operations over authenticated Remote |
| `@aethroxis/api-gateway` | yes | Typert Remote Host dispatcher and Client API endpoint |
| `@aethroxis/api-job-controller` | yes | Job Remote observation stream and the reference-counted client job-output service |
| `@aethroxis/api-remote-access` | no | Method-level Remote access control for non-owner Peers and the per-Peer access snapshot |
| `@aethroxis/api-remotes` | no | Remote BFF assembly for application-selected Host capabilities |
| `@aethroxis/api-session-controller` | yes | Session Remote commands, cold reads, and live control transport |
| `@aethroxis/api-settings-controller` | yes | Remote owner for the configuration surfaces over the settings-domain seams |
| `@aethroxis/api-terminal-controller` | yes | Session-owned interactive terminals with shell discovery, screen recovery and typed Remote control |
| `@aethroxis/api-workspace-controller` | yes | Workspace Remote commands and reconnect-safe state transport |
| `@aethroxis/api-workspace-files` | yes | Workspace file service and Client resource provider: bounded reads, directory listing, and live metadata over the workspaceFiles Remote namespace |

## attachment

| Package | Config | Description |
|---|---|---|
| `@aethroxis/attachment-local` | yes | Private content-addressed AETHROXIS_HOME attachment storage |

## boot

| Package | Config | Description |
|---|---|---|
| `@aethroxis/config-editor` | no | Persist plugin configuration through profile patches and Loader reconciliation |
| `@aethroxis/hmr` | yes | Coordinated module and profile configuration hot reload |
| `@aethroxis/plugin-manager` | yes | Current-profile plugin and bundle management shared by dsh CLI, Web and agent tools |
| `@aethroxis/plugin-market` | yes | Configured plugin market indexes for the Web Discover page and the plugin_market agent tool |

## browser-use

| Package | Config | Description |
|---|---|---|
| `@aethroxis/browser-use` | no | Exclusive named browser-use provider registration |

## bundle

| Package | Config | Description |
|---|---|---|
| `@aethroxis/acp-app` | no | The dsh ACP profile bundle: automation-only JSON-RPC stdio and process lifecycle over dsh-base |
| `@aethroxis/headless` | yes | The dsh one-shot bundle: a direct core Agent/Session runner over dsh-base with no Host, HTTP, or browser layer |
| `@aethroxis/sdk-app` | yes | The dsh SDK profile bundle: stdio JSON-RPC serving and process lifecycle over dsh-base |
| `@aethroxis/web-app` | yes | The dsh browser-surface bundle: the web patch layer over dsh-base plus the runtime glue plugin (frontend dist serving, bash runtime variables, URL line) |

## client

| Package | Config | Description |
|---|---|---|
| `@aethroxis/client-connection` | yes | Authenticated RPC transport and generation lifecycle |
| `@aethroxis/client-file-upload` | no | Agent-scoped browser file upload, streaming intake, and staged receipt service |
| `@aethroxis/client-hmr` | yes | Web client graph synchronization and rebuilt-bundle reload transport |
| `@aethroxis/client-locale` | no | Locale plugin: Host-backed preference, extensible language catalog, browser fallback, and typed built-in dictionaries |
| `@aethroxis/client-modules` | no | Client module system, dual-face: node half composes the __AETHROXIS_BOOT__ entry graph (incremental dsh.client scan, bundle route, index tap, webPlugins service); browser half is the lazy-CJS module table the vendored cordis Loader consumes as its internal seam |
| `@aethroxis/client-product-analytics` | yes | Desktop product event collection and authenticated Host reporting |
| `@aethroxis/client-resources` | no | Unified client resource model: protocol-registered providers turn URL addresses into live values, consumed through the useResource global standard hook |
| `@aethroxis/client-shortcuts` | yes | Application keyboard command registry and physical-key routing |
| `@aethroxis/client-ui-agent-preset` | no | Agent-preset surfaces: the default for later sessions, this session's seat, and the composition editor |
| `@aethroxis/client-ui-approval` | no | Approval composer takeover over the scoped Remote Event waterfall |
| `@aethroxis/client-ui-attachment` | no | Dynamic attachment presentation plugin for conversation input, message-image, and trajectory image slots |
| `@aethroxis/client-ui-brand-official` | no | Official Aethroxis brand occupants for the Web client's sidebar slots |
| `@aethroxis/client-ui-chat` | no | Chat Conversation target, node definitions, renderers, and details surface |
| `@aethroxis/client-ui-commands` | no | Client command surface: global directory cache, '/' source, three command UI kinds, popupSelect registry |
| `@aethroxis/client-ui-conversation` | no | Target-neutral Conversation assembly, shell, composer, queue, and view navigation |
| `@aethroxis/client-ui-deepseek-model-label-1017` | no | Temporary 1017 release badge for official DeepSeek Flash model labels |
| `@aethroxis/client-ui-deliverables` | no | Changed-files card with per-file comparison tabs, delivery cards, and clickable final-response file references for Web |
| `@aethroxis/client-ui-directory-picker-browse` | no | In-app directory browsing surface: the workspace directory-flow owner rendering the host's listing and creation primitives |
| `@aethroxis/client-ui-directory-picker-native` | no | Native directory-picker surface: the renderless workspace directory-flow occupant driving the local Desktop or Host OS chooser |
| `@aethroxis/client-ui-goal` | no | Session goal surface: GoalBar docked above the composer, read from the goal session projection |
| `@aethroxis/client-ui-input-trigger` | no | Input trigger pipeline: '/' and '@' detection, candidate menu, pick routing to registered sources |
| `@aethroxis/client-ui-jobs` | no | Session-header background-job list with on-demand streaming record panels |
| `@aethroxis/client-ui-layout` | no | Shell plugin: three-column AppFrame with drag handles, ctx.layout viewing-state service (navigation + panels) |
| `@aethroxis/client-ui-message-feedback` | no | The Web feedback surface: per-message Like/Dislike in the assistant-message action strip and the feedback dialog behind both ratings and /feedback, backed by the messageFeedback and sessionFeedback Host Remotes |
| `@aethroxis/client-ui-model-selection` | no | Model selection over the shared model catalog, Session projection, and session.selectModel |
| `@aethroxis/client-ui-open-in-app` | no | Web "Open In..." controls: the Session-header split button opening the workspace directory in an installed application, and the document preview's default-application controls for one file |
| `@aethroxis/client-ui-permission-presets` | no | Permission surfaces: a new-session default in General settings and a current-session /permission popup over the permissions projection |
| `@aethroxis/client-ui-plan` | no | Plan mode controls, persistent transcript plan cards, and sidebar Markdown previews |
| `@aethroxis/client-ui-plugin-manager` | yes | Plugin management for the dsh web client: the sidebar Plugins panel installs, enables, disables, retries, and composes installed plugin packages |
| `@aethroxis/client-ui-plugin-market` | no | Discover tab of the dsh web Plugins page: browse configured plugin market indexes and install their bundles |
| `@aethroxis/client-ui-reference` | no | Unified Web @file and @session reference source |
| `@aethroxis/client-ui-renderer` | no | Browser UI renderer: React slot bindings, ctx.uiRenderer, and the assembled application root |
| `@aethroxis/client-ui-schedule` | no | Host task management page and Session reminder catalog |
| `@aethroxis/client-ui-secret-mask` | no | Web display masking for recognized credentials in sent user text |
| `@aethroxis/client-ui-session` | no | Session Controller adapter for React and session-scoped slots |
| `@aethroxis/client-ui-settings` | no | Settings domain base plugin: shared configuration forms and the canonical settings slot-type contract |
| `@aethroxis/client-ui-settings-account` | yes | Manage DeepSeek login and open Platform billing pages |
| `@aethroxis/client-ui-settings-agent-loop` | no | Settings page of the agent loop on the dsh web client's Plugins page: the parallel tool-call cap of the agent-loop namespace |
| `@aethroxis/client-ui-settings-general` | no | Settings ownerless-copy and product onboarding plugin: the General section, shell trigger/header chrome content, settings dictionaries, and the versioned welcome notice |
| `@aethroxis/client-ui-settings-models` | yes | Models settings and shared product-onboarding dialogs over existing settings and credential joins |
| `@aethroxis/client-ui-settings-plugin-inventory` | no | Read-only Cordis Loader inventory tab in Web Plugins settings |
| `@aethroxis/client-ui-settings-plugins` | no | Built-in plugins settings section for the dsh web client: the Settings navigation entry and the tab chrome feature-owned tabs register into |
| `@aethroxis/client-ui-settings-session-log` | no | General settings control for Session-log upload with DeepSeek API requests |
| `@aethroxis/client-ui-settings-shell` | no | Settings page of the shell executor on the dsh web client's Plugins page: the command timeout and the per-stream output cap of the shell namespace |
| `@aethroxis/client-ui-settings-subagent` | no | Settings page of Subagent delegation on the dsh web client's Plugins page: recursion depth, parallel capacity, and the models agents may choose for subagents |
| `@aethroxis/client-ui-settings-web-search` | no | Settings page of the DeepSeek web-search provider on the dsh web client's Plugins page: its API key, endpoint, and per-request search budget |
| `@aethroxis/client-ui-shortcuts` | no | Keyboard shortcut reference, recording, and local preference editing |
| `@aethroxis/client-ui-sidebar` | no | Sidebar plugin: session multi-level tree, search, grouping, state dots |
| `@aethroxis/client-ui-sidebar-browser` | no | Sandboxed Web browser tabs for the right Sidebar |
| `@aethroxis/client-ui-sidebar-documentpreview` | yes | Extensible Sidebar previews for Office documents, spreadsheets, Markdown, code, images, PDF, HTML, and plain text |
| `@aethroxis/client-ui-sidebar-files` | no | Workspace file tree tab type for the right Sidebar: lazy directory listing over the workspaceFiles Remote namespace, opening files into the Sidebar |
| `@aethroxis/client-ui-sidebar-right` | no | Right Sidebar: the docking surface's session-bound state, its panel and header expand control, and the navigation service over it |
| `@aethroxis/client-ui-sidebar-terminal` | no | Interactive shell tabs for the right Sidebar |
| `@aethroxis/client-ui-skill` | no | Web skill references and the dedicated skill tool row |
| `@aethroxis/client-ui-subagent` | no | Subagent conversation catalog, continuation routing UI, and '@' reference source |
| `@aethroxis/client-ui-theme` | yes | Theme plugin: Host bootstrap for the pre-plugin palette; DOM-free ThemeRuntime for light/dark/system state; --dsw-* token styles and Appearance settings row |
| `@aethroxis/client-ui-tool` | no | Client Tool call-tree renderer and keyed per-tool presentation slot |
| `@aethroxis/client-ui-trajectory` | no | Trajectory event ledger with an interactive timing overview: pure-consumer plugin registering into the conversation ViewMap (no service) |
| `@aethroxis/client-ui-user-questions` | no | Web ask_user_question composer takeover and plan-review presentation UI |
| `@aethroxis/client-ui-workflow-run` | no | Durable workflow-run Conversation Node and nested member disclosure for dsh web |
| `@aethroxis/client-ui-workspace` | no | Workspace picker plugin: one WorkspacePicker registered into the sidebar and empty-state workspace slots |

## compaction

| Package | Config | Description |
|---|---|---|
| `@aethroxis/command-compact` | no | Human-facing slash command for explicit session compaction |
| `@aethroxis/compaction-basic` | yes | Token-meter-driven compaction policy and LLM summarization backend for the Aethroxis |
| `@aethroxis/compaction-image-offload` | no | Durable image offload for image-capable routes: replace over-budget request images with placeholders and retry |
| `@aethroxis/compaction-tool-result-pruner` | yes | Replay-safe model-free head/middle/tail pruning for tool-result surface nodes |

## computer-use

| Package | Config | Description |
|---|---|---|
| `@aethroxis/computer-use` | no | Exclusive named computer-use provider registration |

## context

| Package | Config | Description |
|---|---|---|
| `@aethroxis/agent-instructions` | yes | Workspace context loader for AGENTS.md/CLAUDE.md instruction files |
| `@aethroxis/file-reference-local` | yes | Local-filesystem ctx.fileReferences provider with bounded fuzzy indexes |
| `@aethroxis/harness-dev-context` | no | Model context naming the Aethroxis checkout and Web GUI URL without letting either change the system prompt |
| `@aethroxis/session-reference` | yes | Cross-session snapshot references and durable untrusted model context (ctx.sessionReferenceResolver) |
| `@aethroxis/time-context` | yes | Durable per-step context with the current time and elapsed time |
| `@aethroxis/tmux-context` | yes | Opt-in durable per-step context with this agent's tmux pane and window location |

## core

| Package | Config | Description |
|---|---|---|
| `@aethroxis/agent` | no | Agent interface, registry, initiator scope, and event vocabulary for the Aethroxis |
| `@aethroxis/agent-default-model` | yes | Default model selection shared by Agent entry points |
| `@aethroxis/agent-loop` | yes | The concrete agent loop plugin for the Aethroxis |
| `@aethroxis/agent-tool-presentation` | yes | Agent-plane presentation selector: composes one agent's tools as PTC mode or native tool calls |
| `@aethroxis/session` | no | Event-sourced session store for the Aethroxis |
| `@aethroxis/system-prompt` | yes | System prompt assembly registry for the Aethroxis |
| `@aethroxis/tools` | yes | Tool registry and execution pipeline for the Aethroxis |

## credentials

| Package | Config | Description |
|---|---|---|
| `@aethroxis/authorization` | no | Authorization seam (ctx.authorization): plugin-owned flows that obtain a credential through a conversation with the human |
| `@aethroxis/credentials-local` | yes | File-backed credentials provider ($AETHROXIS_HOME/.env under the live process environment) for the Aethroxis |
| `@aethroxis/deepseek-account-platform` | yes | Authorize DeepSeek accounts through browser PKCE |

## deliverables

| Package | Config | Description |
|---|---|---|
| `@aethroxis/tool-present` | yes | Explicit workspace file delivery declarations for the Aethroxis |
| `@aethroxis/workspace-changes` | yes | Per-turn workspace file changes recorded from git working-tree snapshots and whole-file captures, with per-file comparisons, for the Aethroxis |

## document

| Package | Config | Description |
|---|---|---|
| `@aethroxis/office-to-pdf` | yes | Shared Office-to-PDF conversion with bounded queues and caching |

## experimental

| Package | Config | Description |
|---|---|---|
| `@aethroxis/experimental-agent-team` | yes | Implicit-root Agent Teams roster, direct peer messaging, and shared task DAG |
| `@aethroxis/experimental-api-speech-to-text` | yes | Authenticated experimental speech transcription for browser clients |
| `@aethroxis/experimental-auto-review` | no | Per-tool LLM authorization review for the Aethroxis Auto permission preset |
| `@aethroxis/experimental-browser-use-chrome-devtools-mcp` | yes | Experimental per-Session Chromium browser tools through chrome-devtools-mcp |
| `@aethroxis/experimental-browser-use-playwright-mcp` | yes | Experimental per-Session Chromium browser tools through @playwright/mcp |
| `@aethroxis/experimental-browser-use-stagehand-native` | yes | Experimental Stagehand browser tools with separately configured native models |
| `@aethroxis/experimental-claude-code-mods` | yes | Experimental bridge: load Claude Code mods (hooks modules) and run their hook chains on Aethroxis extension points |
| `@aethroxis/experimental-client-ui-agent-team` | no | Web Agent Teams roster, task board, and teammate navigation |
| `@aethroxis/experimental-client-ui-claude-code-mods` | no | Web band above the prompt for Claude Code mods: draws each session's mod tree and sends button presses back to the bridge |
| `@aethroxis/experimental-client-ui-cot-translation` | yes | Optional machine translation of expanded reasoning, preserving original Session text |
| `@aethroxis/experimental-client-ui-voice-input` | no | Record speech and insert editable text into the conversation draft |
| `@aethroxis/experimental-computer-use-cua-driver-mcp` | yes | Experimental computer use through an installed Cua Driver MCP executable |
| `@aethroxis/experimental-computer-use-cua-driver-native` | no | Experimental computer-use provider embedding the Cua Driver native npm SDK |
| `@aethroxis/experimental-cua-macos` | yes | macOS native provider for shared Computer Use application and window objects |
| `@aethroxis/experimental-inspector` | yes | Experimental cross-realm CDP hub for Host debugging and Client Runtime inspection |
| `@aethroxis/experimental-ptc-runtime-python` | yes | CPython subprocess implementation of the Aethroxis PTC execution seam |
| `@aethroxis/experimental-session-inspector` | no | Experimental virtualized Session log and live Chat group/node inspectors |
| `@aethroxis/experimental-speech-to-text` | yes | Experimental speech recognition with independently selectable providers |
| `@aethroxis/experimental-speech-to-text-sensevoice` | yes | Local SenseVoice ONNX transcription with a managed sherpa-onnx process |
| `@aethroxis/experimental-tool-agent-team` | yes | Scoped model-facing Agent Teams tools over ctx.agentTeams |
| `@aethroxis/experimental-tool-worktree` | no | Model tool that creates and enters a new Git worktree |
| `@aethroxis/experimental-translator` | yes | Machine translation with reusable Session results |
| `@aethroxis/experimental-worktree` | yes | Creates a named Git worktree and changes the calling Session working directory |
| `@aethroxis/hooks-claude-code` | yes | Bridge plugin: run a Claude Code hooks.json / settings hook config on the Aethroxis interception seams |
| `@aethroxis/hooks-codex` | yes | Bridge plugin: run a Codex hooks.json hook config on the Aethroxis interception seams |
| `@aethroxis/session-title-all-prompts-llm` | yes | All-user-messages LLM provider plugin for Aethroxis session titles |
| `@aethroxis/skill-badge` | no | Bundled dsh badge skill provider for Aethroxis |
| `@aethroxis/tool-ralph` | yes | Model-facing fresh-agent Ralph loop over the workflow and subagent seams |
| `@aethroxis/tool-session-query` | yes | Workspace-authorized model-facing session history search, trace, and event read tools |
| `@aethroxis/tool-terminal` | yes | Six model-facing persistent PTY tools with owner isolation and generic background-job integration |
| `@aethroxis/webhook` | no | Fire-and-forget webhook rule runtime that creates Workspace-backed Aethroxis Sessions |
| `@aethroxis/webhook-github` | yes | Signed GitHub HTTP webhook adapter for the Aethroxis webhook runtime |

## extensions

| Package | Config | Description |
|---|---|---|
| `@aethroxis/client-ui-cordis` | no | Cordis dynamic-plugin definition card: the keyed cordis_define tool row with its run/stop switch |
| `@aethroxis/cordis-client-runner` | no | Browser half of dynamic dual-half plugin packages: event subscription, closure evaluation, guard facade, and loader entries |
| `@aethroxis/cordis-host-runner` | yes | Dynamic package definition registry, host-half sandbox lifecycle, and invoke handler table for model-mounted dual-half packages |
| `@aethroxis/tool-cordis` | no | Read-only runtime API inspection for Harness plugin development |

## feedback

| Package | Config | Description |
|---|---|---|
| `@aethroxis/command-feedback` | no | Log-only session feedback: the record event, the sessionFeedback Host Remote, and the human-facing slash command |
| `@aethroxis/message-feedback` | yes | Canonical Session-log ratings and notes for finalized assistant messages |

## fs

| Package | Config | Description |
|---|---|---|
| `@aethroxis/fs-local` | yes | Local-filesystem implementation of the Aethroxis filesystem seam (ctx.fs) |
| `@aethroxis/fs-observation-policy` | no | File-context policy plugin for the Aethroxis — observed-state, read-before-edit, and version-guarded write/edit added over the ctx.fs provider seam through the fs/* event gate (no service API) |
| `@aethroxis/fs-sandbox` | yes | Sandbox-enforcing implementation of the Aethroxis filesystem seam: fences write/edit by the per-call sandbox mode (read-only denies mutation, workspace-write contains it to the workspace + temp roots) while reads pass through |
| `@aethroxis/tool-fs` | yes | Model-facing filesystem tools (read, write, edit) over the Aethroxis filesystem seam (ctx.fs) |
| `@aethroxis/tool-fs-search` | yes | Model-facing filesystem discovery tools (glob, grep) backed by the packaged ripgrep binary (@vscode/ripgrep) |
| `@aethroxis/tool-str-replace-editor` | yes | Model-facing view, create, literal replace, and line insert tool over the Harness filesystem service |

## goal

| Package | Config | Description |
|---|---|---|
| `@aethroxis/command-goal` | no | Human-facing slash command for persisted same-session goals |
| `@aethroxis/goal` | yes | Event-sourced same-session goal state and lifecycle service for the Aethroxis |
| `@aethroxis/goal-round-driver` | no | Race-fenced same-session goal-round driver |
| `@aethroxis/tool-goal` | yes | Model-facing same-session goal tools with execution-time authority checks |

## guard

| Package | Config | Description |
|---|---|---|
| `@aethroxis/repeat-tool-reminder` | yes | Repeat-tool-call guard plugin: advisory reminders when an agent loops on identical tool calls |
| `@aethroxis/tool-call-timeout-policy` | no | Tool-call timeout policy: a tools/execute wrapper that arms a per-tool deadline on exec.signal and returns TOOL_TIMEOUT when it wins |

## host

| Package | Config | Description |
|---|---|---|
| `@aethroxis/host-directory-picker-auto` | no | Adaptive chooser of the directory-picker seam: resolves the host situation at boot and mounts the native or browse backend for the Aethroxis web GUI host |
| `@aethroxis/host-directory-picker-browse` | yes | In-app browsing backend of the directory-picker seam (listing/creation primitives over the host filesystem) |
| `@aethroxis/host-directory-picker-native` | no | Native-OS-chooser backend of the directory-picker seam for the Aethroxis web GUI host |
| `@aethroxis/host-frontend-static` | yes | SPA dist server for the Web shell: owns the webserver fallback seat, serving explicit index entries and static assets with traversal rejection and 404 misses |
| `@aethroxis/host-open-in-app` | yes | Host half of open-in-app: resolved application catalog, icons, and the launch endpoint as three webServer routes |
| `@aethroxis/host-plugin-inventory` | no | Read-only Remote projection of current Cordis Loader plugin state |
| `@aethroxis/host-product-telemetry-otel` | yes | Explicit product usage events exported through OpenTelemetry HTTP logs |
| `@aethroxis/host-webserver` | yes | Web route-registration plugin: HTTP and upgrade routes, index transform taps, and static dist fallback; knows no harness concepts |

## interaction

| Package | Config | Description |
|---|---|---|
| `@aethroxis/commands` | no | Plugin-owned human command registry for Aethroxis UIs |
| `@aethroxis/permission-presets` | yes | User-facing permission presets (ctx.permissionPresets) for the Aethroxis: one product-level Permissions select bundling the sandbox-mode and approval-policy knobs, written through to their own session events |
| `@aethroxis/tool-ask-user` | yes | Model-facing ask_user_question tool over the ctx.userQuestions seam |
| `@aethroxis/user-approval` | yes | User-approval seam (ctx.approval) for the Aethroxis: one-shot permission decisions dispatched to composed answerers over the approval/request waterfall, fail-closed by default |
| `@aethroxis/user-questions` | no | Abstract user-questions seam (ctx.userQuestions) for asking the human during agent runs |

## jobs

| Package | Config | Description |
|---|---|---|
| `@aethroxis/jobs-local` | yes | Process-local implementation of the Aethroxis background job registry seam |
| `@aethroxis/tool-jobs` | yes | Model-facing background job control tools (job_output, job_list, job_kill) over the ctx.jobs registry |

## llm

| Package | Config | Description |
|---|---|---|
| `@aethroxis/deepseek-llm-api-extensions` | no | Additive request-field registry for the official DeepSeek LLM API adapter |
| `@aethroxis/llm` | no | Provider-neutral LLM service interface for the Aethroxis |
| `@aethroxis/llm-deepseek-account` | yes | DeepSeek account provider authentication and discovery |
| `@aethroxis/llm-deepseek-api-key` | yes | DeepSeek api-key provider authentication and discovery |
| `@aethroxis/llm-pi-ai` | yes | pi-ai-backed DeepSeek adapter for the Aethroxis LLM seam (design-verification twin of dsh-llm-deepseek) |
| `@aethroxis/llm-retry` | yes | Provider-routed LLM request retry policy for the Aethroxis |
| `@aethroxis/plugin-package-inventory-deepseek` | yes | Active Loader-backed plugin package inventory for official DeepSeek LLM API requests |
| `@aethroxis/token-meter` | yes | Replay-aware token measurement service (ctx.tokenMeter) for the Aethroxis |

## lsp

| Package | Config | Description |
|---|---|---|
| `@aethroxis/lsp` | no | Abstract LSP capability seam (ctx.lsp) for the Aethroxis — language-server provider registry keyed by branded id and extension mapping, order-independent per-query selection, normalized definition/references/implementation/hover requests and results, and the LspError taxonomy |
| `@aethroxis/lsp-stdio` | yes | Generic stdio language-server provider for the Aethroxis LSP capability seam (ctx.lsp) — spawns configured servers, translates JSON-RPC, and serves transient-open goToDefinition/findReferences/goToImplementation/hover queries in the host filesystem namespace |
| `@aethroxis/tool-lsp` | yes | Model-facing lsp tool over the Aethroxis LSP capability seam (ctx.lsp) — one read-only tool with goToDefinition/findReferences/goToImplementation/hover operations, one-based UTF-16 cursor coordinates, bounded location rendering, and hover normalization |

## mcp

| Package | Config | Description |
|---|---|---|
| `@aethroxis/mcp-client` | yes | MCP client bridge: connects to MCP servers and registers their tools on ctx.tools |
| `@aethroxis/mcp-resources` | no | Scoped MCP resource discovery and reading through shared model tools |

## plan

| Package | Config | Description |
|---|---|---|
| `@aethroxis/plan-mode` | yes | Logged per-agent plan mode with deployment guidance, a direct slash command, and a user-reviewed exit |

## preset

| Package | Config | Description |
|---|---|---|
| `@aethroxis/agent-preset` | yes | Declare an Agent capability composition in Cordis YAML |
| `@aethroxis/agent-preset-registry` | yes | Declarative Agent preset registry and profile-backed editing |
| `@aethroxis/persona` | yes | Composition-authored deployment persona section for the Aethroxis |

## ptc-runtime

| Package | Config | Description |
|---|---|---|
| `@aethroxis/ptc-runtime-node` | yes | Node PTC execution with per-call sandboxed processes or in-memory REPL state |

## sandbox

| Package | Config | Description |
|---|---|---|
| `@aethroxis/sandbox-local` | yes | Local process-sandbox backends for the Aethroxis sandbox seam: bwrap, the npm-distributed landlock-run launcher, macOS Seatbelt, or the Windows ACL restricted-token runner — functionally probed, fail-closed |
| `@aethroxis/sandbox-policy` | yes | Per-call sandbox policy resolver and current model context: deployment fallbacks plus each session's mode and workspace root, shared by every enforcing capability family |

## schedule

| Package | Config | Description |
|---|---|---|
| `@aethroxis/schedule` | yes | Host-wide durable reminders with shared management and original-Session delivery |
| `@aethroxis/tool-schedule` | no | Model-facing reminder management tools (schedule_create, schedule_list, schedule_update, schedule_delete) over the Host ctx.schedule service |

## sdk

| Package | Config | Description |
|---|---|---|
| `@aethroxis/sdk-jsonrpc-server` | yes | Stdio JSON-RPC server plugin for out-of-process Aethroxis SDK clients |

## session

| Package | Config | Description |
|---|---|---|
| `@aethroxis/session-checkpoint-policy` | no | Semantic session durability checkpoints before model requests and tool side effects |
| `@aethroxis/session-log-deepseek` | yes | Incremental lossless session-log request extension for the official DeepSeek LLM API |
| `@aethroxis/session-persistence-jsonl` | yes | JSONL durable session persistence backend for the Aethroxis |
| `@aethroxis/session-projection` | no | Session-projection seam: the merge-extensible projection type table, the provider contract, and the ctx.sessionProjections registry serving whole current values of log-derived per-session state |
| `@aethroxis/session-projection-cache` | yes | Persisted projection cache (ctx.sessionProjectionCache): durable per-session checkpoint records on the session_projcache storage domain (per-record layout), throttled write-behind, and the cached listing read |
| `@aethroxis/session-stats` | no | Whole-log conversation counts and wall times projection (sessionStats) for the Aethroxis |
| `@aethroxis/session-telemetry-otel` | yes | Feedback-authorized Session logs over byte-bounded OpenTelemetry HTTP requests |
| `@aethroxis/session-title` | yes | Log-backed session title service and provider registry for the Aethroxis |
| `@aethroxis/session-title-first-prompt-llm` | yes | First-message LLM provider plugin for Aethroxis session titles |
| `@aethroxis/session-turn-outline` | no | Whole-log turn outline projection (turnOutline) for the Aethroxis |
| `@aethroxis/tool-working-directory` | no | Read and change the active Session working directory |
| `@aethroxis/working-directory` | yes | Session working directories with durable changes and model context |

## session-query

| Package | Config | Description |
|---|---|---|
| `@aethroxis/session-log-export` | yes | Web Session-log export command and shared download dialog |
| `@aethroxis/session-query-sqlite` | yes | Concrete ctx.sessionQuery backend with SQLite FTS5 search |

## settings

| Package | Config | Description |
|---|---|---|
| `@aethroxis/settings` | no | Abstract user-settings seam (ctx.settings) for the Aethroxis |

## shell

| Package | Config | Description |
|---|---|---|
| `@aethroxis/bash-local` | yes | Local-subprocess implementation of the Aethroxis bash executor seam |
| `@aethroxis/bash-sandbox` | yes | Sandbox-consuming implementation of the Aethroxis bash executor seam (confines every command via ctx.sandbox, reports denial/enforcement result facts) |
| `@aethroxis/pwsh-local` | yes | Local PowerShell implementation of the Aethroxis bash executor seam |
| `@aethroxis/pwsh-sandbox` | yes | Sandbox-consuming implementation of the Aethroxis PowerShell executor seam (confines every command via ctx.sandbox, reports denial/enforcement result facts) |
| `@aethroxis/shell-env` | yes | Tool-independent managed DSH_* shell environment registry |
| `@aethroxis/tool-bash` | yes | Model-facing bash tool with optional generic background-job and sandbox-escalation support |
| `@aethroxis/tool-bash-persistent` | yes | Model-facing owner-scoped persistent Bash tool backed by the Harness PTY service |
| `@aethroxis/tool-pwsh` | yes | Model-facing pwsh tool over the bash executor seam |
| `@aethroxis/tool-pwsh-persistent` | yes | Model-facing owner-scoped persistent PowerShell tool backed by the Harness PTY service |

## skill

| Package | Config | Description |
|---|---|---|
| `@aethroxis/skill` | yes | Agent skill provider registry for the Aethroxis |
| `@aethroxis/skill-filesystem` | yes | Local filesystem skill provider for the Aethroxis |
| `@aethroxis/skill-office` | yes | Bundled Word, PowerPoint, and Excel workflows and LibreOffice Kit operations |
| `@aethroxis/tool-skill` | yes | Model-facing skill loading tool for the Aethroxis |
| `@aethroxis/tool-workspace-dependencies` | yes | The load_workspace_dependencies tool: absolute paths into a bundled Python, Node.js, and pnpm payload |

## spill

| Package | Config | Description |
|---|---|---|
| `@aethroxis/spill-local` | yes | Local-filesystem implementation of the Aethroxis spill storage seam (private session-scoped files) |
| `@aethroxis/spill-policy` | yes | Token-budgeted tool-result retention with recoverable text and image paths |

## ssh

| Package | Config | Description |
|---|---|---|
| `@aethroxis/fs-ssh` | no | Filesystem provider over the shared POSIX SSH helper |
| `@aethroxis/sandbox-ssh` | no | Remote POSIX sandbox argv provider over the shared SSH helper |
| `@aethroxis/ssh` | yes | Shared OpenSSH connection and versioned POSIX remote helper |
| `@aethroxis/subprocess-ssh` | no | Subprocess and terminal provider over the shared POSIX SSH helper |

## storage

| Package | Config | Description |
|---|---|---|
| `@aethroxis/storage` | no | Storage hub (ctx.storage): named backend registry plus mounted data-form facilities for the Aethroxis |
| `@aethroxis/storage-domain` | yes | Domain data form (ctx.storage.domain): schema-validated, event-emitting KV domains over storage backends for the Aethroxis |
| `@aethroxis/storage-json` | yes | JSON file KV storage backend for the Aethroxis storage hub |
| `@aethroxis/storage-sqlite` | yes | SQLite storage backend (kv facet) for the Aethroxis storage hub |

## subagent

| Package | Config | Description |
|---|---|---|
| `@aethroxis/subagent` | yes | Abstract subagent seam (ctx.subagents): named-provider registry for delegating to child agents |
| `@aethroxis/subagent-acp` | yes | Out-of-process ACP subagent backend: drives a child agent in a spawned subprocess over the Agent Client Protocol |
| `@aethroxis/subagent-claude-code` | yes | One-shot Claude Code subagent provider over the official Agent SDK |
| `@aethroxis/subagent-codex` | yes | One-shot Codex subagent provider over the official app-server protocol |
| `@aethroxis/subagent-dsh-sdk` | yes | Out-of-process SDK subagent backend: drives a child Aethroxis runtime subprocess over stdio JSON-RPC through the TypeScript SDK client |
| `@aethroxis/subagent-fork-in-process` | yes | In-process fork subagent backend: runs a child agent seeded with a prefix of the parent's log |
| `@aethroxis/subagent-spawn-in-process` | yes | In-process spawn subagent backend: runs a fresh child agent on ctx.agents |
| `@aethroxis/tool-subagent` | yes | Model-facing subagent delegation tool over the ctx.subagents seam |
| `@aethroxis/tool-subagent-control` | no | Globally named send_message, interrupt_agent, and list_agents tools over ctx.subagents continuations |

## subprocess

| Package | Config | Description |
|---|---|---|
| `@aethroxis/subprocess-local` | no | Local-subprocess implementation of the Aethroxis subprocess seam |

## telemetry

| Package | Config | Description |
|---|---|---|
| `@aethroxis/otel` | no | Cordis service for independent ordinary-event and byte-bounded Session-log OTLP channels |

## terminal

| Package | Config | Description |
|---|---|---|
| `@aethroxis/terminal` | no | Persistent PTY session seam for the Aethroxis — owner-scoped ids, backend registry, interactive sends, reads, signals, and awaited cleanup |
| `@aethroxis/terminal-bash` | yes | Persistent shell PTY backend over the Aethroxis subprocess terminal primitive |

## test-support

| Package | Config | Description |
|---|---|---|
| `@aethroxis/llm-replay` | yes | Replay LLM plugin: short-circuits llm/stream with model chunks reconstructed from a recorded session JSONL (keyless snapshot tests) |

## todo

| Package | Config | Description |
|---|---|---|
| `@aethroxis/tool-todo` | yes | Model-facing todo_write tool over the Aethroxis event-sourced session log |

## typert

| Package | Config | Description |
|---|---|---|
| `@aethroxis/typert-loader` | yes | Loader integration for generated Typert package contributions |

## web

| Package | Config | Description |
|---|---|---|
| `@aethroxis/tool-web` | yes | Model-facing web tools (web_search, web_fetch) over the Aethroxis web capability seam (ctx.web) |
| `@aethroxis/web` | yes | Abstract web access capability seam (ctx.web) for the Aethroxis — search/fetch provider registry, registration-order-independent selection, request/result vocabulary, and the WebError taxonomy |
| `@aethroxis/web-deepseek-api` | yes | DeepSeek Search and Fetch API providers for the Aethroxis web capability seam (ctx.web) |
| `@aethroxis/web-fetch-http` | yes | Anonymous public HTTP(S) fetch provider for the Aethroxis web capability seam (ctx.web) |
| `@aethroxis/web-search-deepseek` | yes | DeepSeek-backed search provider (native web_search via the Anthropic-compatible API) for the Aethroxis web capability seam (ctx.web) |
| `@aethroxis/web-search-exa` | yes | Exa-backed search provider for the Aethroxis web capability seam (ctx.web) |
| `@aethroxis/web-search-perplexity` | yes | Perplexity-backed search provider for the Aethroxis web capability seam (ctx.web) |

## workflow

| Package | Config | Description |
|---|---|---|
| `@aethroxis/tool-workflow` | yes | Model-facing workflow tool: run a JavaScript orchestration script over ctx.workflowEngine |
| `@aethroxis/workflow-ptc` | yes | Workflow orchestration in the shared sandboxed Node PTC runtime |

## workspace

| Package | Config | Description |
|---|---|---|
| `@aethroxis/workspace` | no | Workspace entity registry (ctx.workspaceRegistry): durable workspace records with validated session attachment over the domain data form for the Aethroxis |
