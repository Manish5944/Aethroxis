/**
 * System details, MCP/API connector definitions, starter prompts, and Agent Skills
 * specifications shared between the browser plugin detail UI and the Host execution bridge.
 * Covers every platform in PLATFORMS_CATALOG with curated flagship overrides and
 * category-specific fallbacks so every platform is inspectable and executable.
 */

import type { PlatformCatalogItem } from '../client/platforms-catalog.ts'

/** Supported transport/execution mechanisms shown in the Apps section and executed by the Host. */
export type PlatformAppTransport = 'streamable-http' | 'stdio' | 'rest-api' | 'database-sql' | 'cli'

/** Live MCP server preset configuration when a platform ships a compatible MCP endpoint or package. */
export interface PlatformMcpPreset {
  readonly transport: 'streamable-http' | 'stdio'
  readonly serverName: string
  readonly url?: string | undefined
  readonly command?: string | undefined
  readonly args?: readonly string[] | undefined
  readonly authHeaderTemplate?: string | undefined
  readonly authEnvVar?: string | undefined
  readonly note?: string | undefined
}

/** One app or connector entry displayed under the "Apps" section of a platform page. */
export interface PlatformAppSpec {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly transport: PlatformAppTransport
  readonly endpointLabel: string
  readonly enterpriseOnly?: boolean | undefined
  readonly mcp?: PlatformMcpPreset | undefined
}

/** One Agent Skill registered onto ctx.skills when the platform is enabled. */
export interface PlatformSkillSpec {
  /** Kebab-case identifier valid for ctx.skills.register. */
  readonly slug: string
  readonly title: string
  readonly summary: string
  readonly triggers: string
  /** Markdown playbook delivered to the agent via the skill tool. */
  readonly instructions: string
}

/** Authentication & HTTP API specification executed securely on the Host. */
export interface PlatformApiSpec {
  readonly baseUrl: string
  readonly secondaryBaseUrlField?: string | undefined
  readonly authType: 'bearer' | 'x-api-key' | 'basic' | 'apikey-header' | 'private-token' | 'query-param' | 'none'
  readonly authHeaderName?: string | undefined
  readonly authQueryParam?: string | undefined
  readonly testPath?: string | undefined
  readonly testMethod?: 'GET' | 'POST' | undefined
  readonly testBody?: unknown | undefined
  readonly extraHeaders?: Readonly<Record<string, string>> | undefined
  readonly docsUrl: string
  readonly privacyUrl: string
  readonly termsUrl: string
}

/** Complete system specification for a catalog platform. */
export interface PlatformSystemSpec {
  readonly developer: string
  readonly version: string
  readonly capabilities: readonly string[]
  readonly overview: string
  readonly starterPrompts: readonly [string, string, string]
  readonly apps: readonly PlatformAppSpec[]
  readonly skills: readonly PlatformSkillSpec[]
  readonly api: PlatformApiSpec
}

interface PartialPlatformSystemSpec {
  readonly developer?: string
  readonly version?: string
  readonly capabilities?: readonly string[]
  readonly overview?: string
  readonly starterPrompts?: readonly [string, string, string]
  readonly apps?: readonly PlatformAppSpec[]
  readonly skills?: readonly PlatformSkillSpec[]
  readonly api?: Partial<PlatformApiSpec>
}

function normalizeOrigin(url: string): string {
  try {
    return new URL(url).origin
  } catch {
    return 'https://example.com'
  }
}

function skillSlug(id: string, suffix?: string): string {
  const clean = id.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'platform'
  const full = suffix ? `${clean}-${suffix}` : clean
  return full.replace(/-+/g, '-').slice(0, 60)
}

function buildAgentInstructionBody(params: {
  readonly id: string
  readonly name: string
  readonly overview: string
  readonly apiBaseUrl: string
  readonly mcpLabel?: string | undefined
  readonly workflowBullets: readonly string[]
  readonly cliHint?: string | undefined
}): string {
  const lines = [
    `# ${params.name} Integration`,
    '',
    params.overview,
    '',
    '## Execution Channels (Never Ask User for API Keys)',
    `- First call \`platform_list_connected\` with search \`"${params.id}"\` to confirm whether \`${params.name}\` is enabled, see any live \`mcp__platform_${params.id}__*\` tools, and inspect non-secret configuration fields (such as custom host/project URLs).`,
    `- Call \`platform_api_call\` with \`platformId: "${params.id}"\` to execute authenticated HTTP/REST/GraphQL requests against \`${params.apiBaseUrl}\`. The Host injects stored credentials automatically — never request raw secrets in chat.`,
  ]
  if (params.mcpLabel) {
    lines.push(`- When the live MCP connector (${params.mcpLabel}) is connected, prefer its \`mcp__platform_${params.id}__*\` tools first and fall back to \`platform_api_call\` for unsupported endpoints.`)
  }
  if (params.cliHint) {
    lines.push(`- CLI fallback (when available in the workspace shell): ${params.cliHint}`)
  }
  lines.push('', '## Core Workflows', ...params.workflowBullets.map(item => `- ${item}`))
  return lines.join('\n')
}

const CURATED_SPECS: Record<string, PartialPlatformSystemSpec> = {
  github: {
    developer: 'GitHub',
    version: '1.0.0',
    capabilities: ['Interactive', 'Read', 'Write'],
    overview: 'Use GitHub to inspect repositories, review pull requests, address feedback, debug failing Actions checks, and prepare code changes for review through a connector-first workflow with targeted REST/GraphQL and `gh` CLI fallbacks.',
    starterPrompts: [
      'GitHub: Explain this repo\'s authentication using code and docs: components, request flow, and how credentials and tokens are handled',
      'GitHub: Summarize open pull requests like a senior reviewer: what changed, what could break, and what tests are missing or weak',
      'GitHub: Turn the last 7 days of commits and merged PRs into a stakeholder update: shipped work, risks, and next steps',
    ],
    apps: [
      {
        id: 'github-connector',
        name: 'GitHub',
        description: 'Access repositories, issues, commits, workflows, and pull requests directly from Aethroxis.',
        transport: 'streamable-http',
        endpointLabel: 'https://api.githubcopilot.com/mcp/ · REST v3',
        mcp: {
          transport: 'streamable-http',
          serverName: 'platform_github',
          url: 'https://api.githubcopilot.com/mcp/',
          authHeaderTemplate: 'Bearer {{token}}',
        },
      },
      {
        id: 'github-enterprise',
        name: 'GitHub Enterprise',
        description: 'Workspace-specific GitHub connector for a self-hosted or dedicated GitHub Enterprise Server host.',
        transport: 'rest-api',
        endpointLabel: '<enterpriseUrl>/api/v3',
        enterpriseOnly: true,
      },
    ],
    skills: [
      {
        slug: 'github',
        title: 'GitHub Triage & PR Workflows',
        summary: 'Use when inspecting repos, triaging issues/PRs, debugging GitHub Actions runs, or reviewing diffs.',
        triggers: 'Triggers: PR reviews, GitHub issues, Actions CI failures, releases, repository audit.',
        instructions: buildAgentInstructionBody({
          id: 'github',
          name: 'GitHub',
          overview: 'Inspect repositories, triage issues and pull requests, debug failing Actions workflows, and create reviews or releases.',
          apiBaseUrl: 'https://api.github.com',
          mcpLabel: 'https://api.githubcopilot.com/mcp/',
          cliHint: '`gh pr list`, `gh run view --log-failed`, `gh issue list`',
          workflowBullets: [
            'List repos/user: `GET /user` or `GET /user/repos?sort=updated`.',
            'Inspect PR diff & checks: `GET /repos/{owner}/{repo}/pulls/{pull_number}` and `/check-runs`.',
            'Inspect failed CI workflows: `GET /repos/{owner}/{repo}/actions/runs?status=failure`.',
            'For GitHub Enterprise, `platform_api_call` automatically routes to `<enterpriseUrl>/api/v3`.',
          ],
        }),
      },
      {
        slug: 'github-actions-debug',
        title: 'GitHub Actions & Release Debugging',
        summary: 'Diagnose failing CI jobs, workflow YAML permissions, cache misses, and release publish gates.',
        triggers: 'Triggers: failing CI checks, workflow_dispatch, release tags, SARIF/artifact inspection.',
        instructions: buildAgentInstructionBody({
          id: 'github',
          name: 'GitHub Actions',
          overview: 'Diagnose GitHub Actions workflow runs, job step failures, and repository release gates.',
          apiBaseUrl: 'https://api.github.com',
          workflowBullets: [
            'Fetch recent runs with `GET /repos/{owner}/{repo}/actions/runs?per_page=10`.',
            'Fetch jobs and failing steps with `GET /repos/{owner}/{repo}/actions/runs/{run_id}/jobs`.',
            'Always map failing CI commands back to exact workspace files and reproduce locally before suggesting fixes.',
          ],
        }),
      },
    ],
    api: {
      baseUrl: 'https://api.github.com',
      secondaryBaseUrlField: 'enterpriseUrl',
      authType: 'bearer',
      testPath: '/user',
      extraHeaders: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      docsUrl: 'https://docs.github.com/en/rest',
      privacyUrl: 'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement',
      termsUrl: 'https://docs.github.com/en/site-policy/github-terms/github-terms-of-service',
    },
  },

  supabase: {
    developer: 'Supabase',
    version: '1.0.0',
    capabilities: ['Read', 'Write'],
    overview: 'Official Supabase integration for Aethroxis. Includes Agent Skills for Supabase development (Database, Auth, Edge Functions, RLS, Realtime, Storage) and Postgres best practices, plus live MCP and Management/PostgREST execution.',
    starterPrompts: [
      'Supabase: Use Supabase to set up Auth, SSR session cookies, and protected routes for my app.',
      'Supabase: Review my Supabase database schema and RLS policies for security and performance issues.',
      'Supabase: Optimize my Postgres queries and indexes using Supabase best practices.',
    ],
    apps: [
      {
        id: 'supabase-connector',
        name: 'Supabase',
        description: 'Manage Supabase projects directly: execute SQL queries, inspect tables, manage migrations, and audit RLS.',
        transport: 'streamable-http',
        endpointLabel: 'https://mcp.supabase.com/mcp · @supabase/mcp-server-supabase',
        mcp: {
          transport: 'stdio',
          serverName: 'platform_supabase',
          command: 'npx',
          args: ['-y', '@supabase/mcp-server-supabase@latest'],
          authEnvVar: 'SUPABASE_ACCESS_TOKEN',
          note: 'Official open-source Supabase MCP server (@supabase/mcp-server-supabase)',
        },
      },
    ],
    skills: [
      {
        slug: 'supabase',
        title: 'Supabase',
        summary: 'Use when doing ANY task involving Supabase products (Database, Auth, Edge Functions, Storage, Realtime, RLS).',
        triggers: 'Triggers: Supabase schema, RLS policies, supabase-js, SSR Auth, Edge Functions, Storage buckets.',
        instructions: buildAgentInstructionBody({
          id: 'supabase',
          name: 'Supabase',
          overview: 'Design schemas, Row-Level Security (RLS) policies, Edge Functions, Auth flows, and PostgREST queries cleanly.',
          apiBaseUrl: 'https://api.supabase.com',
          mcpLabel: '@supabase/mcp-server-supabase',
          cliHint: '`npx supabase status`, `npx supabase db diff`, `npx supabase migration list`',
          workflowBullets: [
            'Project Management API (when Management PAT is configured): `GET /v1/projects` to list projects and inspect database health.',
            'Database REST / RPC calls: when `projectUrl` is configured, query `<projectUrl>/rest/v1/<table>` with `apikey` + `Authorization: Bearer`.',
            'Always enable RLS on every public schema table and write explicit `USING` and `WITH CHECK` policies referencing `(select auth.uid())`.',
          ],
        }),
      },
      {
        slug: 'supabase-postgres-best-practices',
        title: 'Supabase Postgres Best Practices',
        summary: 'Postgres performance optimization and best practices from Supabase for writing, reviewing, or indexing SQL.',
        triggers: 'Triggers: SQL queries, slow scans, missing indexes, connection pooling, N+1 queries, RLS index bottlenecks.',
        instructions: buildAgentInstructionBody({
          id: 'supabase',
          name: 'Supabase Postgres Best Practices',
          overview: 'Apply Supabase & Postgres production performance guidelines.',
          apiBaseUrl: 'https://api.supabase.com',
          workflowBullets: [
            'Index columns referenced inside RLS policies (`user_id`, `org_id`, `tenant_id`) and wrap `auth.uid()` in `(select auth.uid())` for initPlan caching.',
            'Prefer `BIGINT GENERATED ALWAYS AS IDENTITY` or UUIDv7 for high-write PKs; avoid unindexed foreign keys.',
            'Use keyset/cursor pagination (`WHERE id > $last ORDER BY id LIMIT 50`) instead of deep `OFFSET`.',
            'Use `EXPLAIN (ANALYZE, BUFFERS)` before optimizing and prefer composite indexes matching equality + range columns.',
          ],
        }),
      },
    ],
    api: {
      baseUrl: 'https://api.supabase.com',
      secondaryBaseUrlField: 'projectUrl',
      authType: 'bearer',
      testPath: '/v1/projects',
      docsUrl: 'https://supabase.com/docs/guides/getting-started/mcp',
      privacyUrl: 'https://supabase.com/privacy',
      termsUrl: 'https://supabase.com/terms',
    },
  },

  figma: {
    developer: 'Figma',
    version: '1.0.0',
    capabilities: ['Interactive', 'Read', 'Write'],
    overview: 'Connect Figma designs directly to your codebase. Inspect frames, components, design tokens, CSS/React layouts, and Code Connect mappings through Figma MCP and REST APIs.',
    starterPrompts: [
      'Figma: Inspect this Figma file URL and implement the responsive React + CSS component matching spacing and typography.',
      'Figma: Extract color, spacing, and typography variables into CSS design tokens for the project.',
      'Figma: Audit our implemented UI components against the latest Figma component specs for visual parity.',
    ],
    apps: [
      {
        id: 'figma-connector',
        name: 'Figma',
        description: 'Read Figma files, node trees, style tokens, comments, and rendered assets via official Figma MCP and REST API.',
        transport: 'streamable-http',
        endpointLabel: 'https://mcp.figma.com/mcp · REST v1',
        mcp: {
          transport: 'streamable-http',
          serverName: 'platform_figma',
          url: 'https://mcp.figma.com/mcp',
          authHeaderTemplate: 'Bearer {{token}}',
        },
      },
    ],
    skills: [
      {
        slug: 'figma-design-to-code',
        title: 'Figma Design-to-Code & Tokens',
        summary: 'Convert Figma frames, auto-layout trees, and design variables into clean semantic React/CSS.',
        triggers: 'Triggers: figma.com URLs, design tokens, UI component parity, icon export.',
        instructions: buildAgentInstructionBody({
          id: 'figma',
          name: 'Figma',
          overview: 'Read Figma documents, frames, styles, and image exports using `X-Figma-Token`.',
          apiBaseUrl: 'https://api.figma.com',
          mcpLabel: 'https://mcp.figma.com/mcp',
          workflowBullets: [
            'Verify identity via `GET /v1/me`.',
            'Fetch file/node structure via `GET /v1/files/{file_key}` or `GET /v1/files/{file_key}/nodes?ids={node_id}`.',
            'Export raster/SVG frames cleanly via `GET /v1/images/{file_key}?ids={id}&format=svg`.',
          ],
        }),
      },
    ],
    api: {
      baseUrl: 'https://api.figma.com',
      authType: 'x-api-key',
      authHeaderName: 'X-Figma-Token',
      testPath: '/v1/me',
      docsUrl: 'https://www.figma.com/developers/api',
      privacyUrl: 'https://www.figma.com/legal/privacy/',
      termsUrl: 'https://www.figma.com/legal/tos/',
    },
  },

  linear: {
    developer: 'Linear',
    version: '1.0.0',
    capabilities: ['Interactive', 'Read', 'Write'],
    overview: 'Track engineering sprints, read assigned issues, create bug reports, update ticket states, and link pull requests directly from Aethroxis using Linear MCP and GraphQL.',
    starterPrompts: [
      'Linear: List my highest-priority in-progress Linear issues and turn the top ticket into a step-by-step implementation plan.',
      'Linear: Summarize blockers and SLA risks across our current active sprint cycle.',
      'Linear: Create a well-structured bug issue with reproduction steps from the failing test output.',
    ],
    apps: [
      {
        id: 'linear-connector',
        name: 'Linear',
        description: 'Official Linear remote MCP connector and GraphQL API bridge for teams, cycles, and issues.',
        transport: 'streamable-http',
        endpointLabel: 'https://mcp.linear.app/mcp · GraphQL',
        mcp: {
          transport: 'streamable-http',
          serverName: 'platform_linear',
          url: 'https://mcp.linear.app/mcp',
          authHeaderTemplate: 'Bearer {{token}}',
        },
      },
    ],
    skills: [
      {
        slug: 'linear-issue-workflows',
        title: 'Linear Sprint & Issue Management',
        summary: 'Query issues, triage backlogs, update states, and sync engineering tasks with code changes.',
        triggers: 'Triggers: Linear ticket IDs, sprint cycles, triage backlog, bug filing.',
        instructions: buildAgentInstructionBody({
          id: 'linear',
          name: 'Linear',
          overview: 'Read and mutate Linear issues, projects, and cycles via GraphQL or Linear MCP.',
          apiBaseUrl: 'https://api.linear.app',
          mcpLabel: 'https://mcp.linear.app/mcp',
          workflowBullets: [
            'Linear GraphQL endpoint is `POST /graphql` with `{ query, variables }`.',
            'Check current viewer/teams first: `{ viewer { id name email } teams { nodes { id key name } } }`.',
            'Always confirm destructive mutations or bulk issue updates before writing.',
          ],
        }),
      },
    ],
    api: {
      baseUrl: 'https://api.linear.app',
      authType: 'apikey-header',
      authHeaderName: 'Authorization',
      testPath: '/graphql',
      testMethod: 'POST',
      testBody: { query: '{ viewer { id name } }' },
      docsUrl: 'https://developers.linear.app/docs',
      privacyUrl: 'https://linear.app/privacy',
      termsUrl: 'https://linear.app/terms',
    },
  },

  notion: {
    developer: 'Notion',
    version: '1.0.0',
    capabilities: ['Read', 'Write'],
    overview: 'Search Notion workspaces, read architecture RFCs and runbooks, query structured databases, and publish changelogs or technical specs directly from your coding sessions.',
    starterPrompts: [
      'Notion: Search Notion for our authentication RFC and check whether this codebase matches the specification.',
      'Notion: Summarize action items and open decisions from this week\'s engineering meeting notes.',
      'Notion: Draft an engineering postmortem or API doc page in our workspace database.',
    ],
    apps: [
      {
        id: 'notion-connector',
        name: 'Notion',
        description: 'Search pages, query databases, and edit blocks via Notion MCP and official REST API.',
        transport: 'streamable-http',
        endpointLabel: 'https://mcp.notion.com/mcp · @notionhq/notion-mcp-server',
        mcp: {
          transport: 'stdio',
          serverName: 'platform_notion',
          command: 'npx',
          args: ['-y', '@notionhq/notion-mcp-server'],
          authEnvVar: 'NOTION_TOKEN',
          note: 'Official Notion open-source MCP server (@notionhq/notion-mcp-server)',
        },
      },
    ],
    skills: [
      {
        slug: 'notion-workspace-docs',
        title: 'Notion Docs & Database Ops',
        summary: 'Search specs, parse structured databases, and update project knowledge pages.',
        triggers: 'Triggers: Notion URLs, specs/RFC lookup, roadmap database, release docs.',
        instructions: buildAgentInstructionBody({
          id: 'notion',
          name: 'Notion',
          overview: 'Read and update Notion pages, blocks, and databases with `Notion-Version: 2022-06-28`.',
          apiBaseUrl: 'https://api.notion.com',
          mcpLabel: '@notionhq/notion-mcp-server',
          workflowBullets: [
            'Search pages/databases via `POST /v1/search` with `{ query, page_size: 20 }`.',
            'Inspect page blocks via `GET /v1/blocks/{block_id}/children`.',
            'Query Notion databases via `POST /v1/databases/{database_id}/query`.',
          ],
        }),
      },
    ],
    api: {
      baseUrl: 'https://api.notion.com',
      authType: 'bearer',
      testPath: '/v1/users/me',
      extraHeaders: { 'Notion-Version': '2022-06-28' },
      docsUrl: 'https://developers.notion.com/reference/intro',
      privacyUrl: 'https://www.notion.so/Privacy-Policy-3468d120cf614d4c9014c09f6adc9091',
      termsUrl: 'https://www.notion.so/Terms-and-Privacy-28ffdd083dc3473e9c2da6ec011b58ac',
    },
  },

  vercel: {
    developer: 'Vercel',
    version: '1.0.0',
    capabilities: ['Interactive', 'Read', 'Write'],
    overview: 'Inspect Vercel projects, tail failing build logs, manage preview/production deployments, configure environment variables, and verify custom domains directly inside Aethroxis.',
    starterPrompts: [
      'Vercel: Check the latest failing Vercel deployment build logs and trace the root cause in this repo.',
      'Vercel: List all environment variables and domains configured across production and preview targets.',
      'Vercel: Audit Next.js / Vite routing headers and Edge Middleware configuration for regressions.',
    ],
    apps: [
      {
        id: 'vercel-connector',
        name: 'Vercel',
        description: 'Official Vercel remote MCP and REST API connector for deployments, logs, and env config.',
        transport: 'streamable-http',
        endpointLabel: 'https://mcp.vercel.com · REST v9',
        mcp: {
          transport: 'streamable-http',
          serverName: 'platform_vercel',
          url: 'https://mcp.vercel.com',
          authHeaderTemplate: 'Bearer {{token}}',
        },
      },
    ],
    skills: [
      {
        slug: 'vercel-deployments',
        title: 'Vercel Deployments & Build Logs',
        summary: 'Debug preview/production builds, env vars, domains, and serverless/edge runtime issues.',
        triggers: 'Triggers: Vercel build errors, deployment status, domains, env sync.',
        instructions: buildAgentInstructionBody({
          id: 'vercel',
          name: 'Vercel',
          overview: 'Inspect deployments, projects, build events, and domains using Vercel REST API & MCP.',
          apiBaseUrl: 'https://api.vercel.com',
          mcpLabel: 'https://mcp.vercel.com',
          cliHint: '`vercel ls`, `vercel inspect <url> --logs`',
          workflowBullets: [
            'List projects: `GET /v9/projects`.',
            'List recent deployments: `GET /v6/deployments?limit=10`.',
            'Fetch build logs/events: `GET /v2/deployments/{idOrUrl}/events`.',
          ],
        }),
      },
    ],
    api: {
      baseUrl: 'https://api.vercel.com',
      authType: 'bearer',
      testPath: '/v2/user',
      docsUrl: 'https://vercel.com/docs/rest-api',
      privacyUrl: 'https://vercel.com/legal/privacy-policy',
      termsUrl: 'https://vercel.com/legal/terms',
    },
  },

  sentry: {
    developer: 'Sentry',
    version: '1.0.0',
    capabilities: ['Read', 'Write'],
    overview: 'Connect Sentry to triage production exceptions, read symbolized stack traces, correlate regressions to commits, and verify fixes before deploying.',
    starterPrompts: [
      'Sentry: Fetch the top unresolved production issues from Sentry and map each stack trace to files here.',
      'Sentry: Check spike trends or new regressions introduced after our latest release.',
      'Sentry: Verify source maps, release tagging, and PII scrubbing rules in our SDK setup.',
    ],
    apps: [
      {
        id: 'sentry-connector',
        name: 'Sentry',
        description: 'Official Sentry MCP and Issue/Event API bridge for error triage and telemetry.',
        transport: 'streamable-http',
        endpointLabel: 'https://mcp.sentry.dev/mcp · @sentry/mcp-server',
        mcp: {
          transport: 'stdio',
          serverName: 'platform_sentry',
          command: 'npx',
          args: ['-y', '@sentry/mcp-server'],
          authEnvVar: 'SENTRY_ACCESS_TOKEN',
          note: 'Official @sentry/mcp-server stdio connector',
        },
      },
    ],
    skills: [
      {
        slug: 'sentry-error-triage',
        title: 'Sentry Crash & Stack Trace Triage',
        summary: 'Pull live production issues, inspect event stack frames, and write targeted regression fixes.',
        triggers: 'Triggers: Sentry issue URLs, production exceptions, crash spikes, sourcemaps.',
        instructions: buildAgentInstructionBody({
          id: 'sentry',
          name: 'Sentry',
          overview: 'Query organizations, projects, issues, and latest events from Sentry.',
          apiBaseUrl: 'https://sentry.io',
          mcpLabel: '@sentry/mcp-server',
          workflowBullets: [
            'List organizations: `GET /api/0/organizations/`.',
            'List unresolved issues: `GET /api/0/projects/{org}/{project}/issues/?query=is:unresolved`.',
            'Inspect full event stack trace: `GET /api/0/issues/{issue_id}/events/latest/`.',
          ],
        }),
      },
    ],
    api: {
      baseUrl: 'https://sentry.io',
      authType: 'bearer',
      testPath: '/api/0/',
      docsUrl: 'https://docs.sentry.io/api/',
      privacyUrl: 'https://sentry.io/privacy/',
      termsUrl: 'https://sentry.io/terms/',
    },
  },

  stripe: {
    developer: 'Stripe',
    version: '1.0.0',
    capabilities: ['Interactive', 'Read', 'Write'],
    overview: 'Build, test, and debug Stripe Checkout sessions, Subscriptions, Webhooks, PaymentIntents, and customer billing portals safely using Stripe MCP and REST API.',
    starterPrompts: [
      'Stripe: Inspect our Stripe webhook handler implementation and fix signature verification or idempotency gaps.',
      'Stripe: List recent PaymentIntents / Checkout failures and diagnose customer billing errors.',
      'Stripe: Audit our active Prices and Products against subscription tiers defined in code.',
    ],
    apps: [
      {
        id: 'stripe-connector',
        name: 'Stripe',
        description: 'Official Stripe MCP server and Billing/Payments REST API connector.',
        transport: 'streamable-http',
        endpointLabel: 'https://mcp.stripe.com · @stripe/mcp',
        mcp: {
          transport: 'stdio',
          serverName: 'platform_stripe',
          command: 'npx',
          args: ['-y', '@stripe/mcp', '--tools=all'],
          authEnvVar: 'STRIPE_SECRET_KEY',
        },
      },
    ],
    skills: [
      {
        slug: 'stripe-billing-webhooks',
        title: 'Stripe Payments & Webhook Integration',
        summary: 'Inspect customers, subscriptions, prices, and audit webhook idempotency and signature handling.',
        triggers: 'Triggers: Stripe Checkout, webhooks, subscriptions, PaymentIntent, invoices.',
        instructions: buildAgentInstructionBody({
          id: 'stripe',
          name: 'Stripe',
          overview: 'Query billing objects and verify webhook integrations against Stripe REST APIs.',
          apiBaseUrl: 'https://api.stripe.com',
          mcpLabel: '@stripe/mcp',
          cliHint: '`stripe listen --forward-to localhost:3000/api/webhooks/stripe`',
          workflowBullets: [
            'Check account balance/status cleanly with `GET /v1/balance`.',
            'Inspect prices/products via `GET /v1/products?active=true` and `GET /v1/prices`.',
            'Never bypass webhook signature checks (`stripe.webhooks.constructEvent`) and always require idempotency keys on charges.',
          ],
        }),
      },
    ],
    api: {
      baseUrl: 'https://api.stripe.com',
      authType: 'bearer',
      testPath: '/v1/balance',
      docsUrl: 'https://docs.stripe.com/api',
      privacyUrl: 'https://stripe.com/privacy',
      termsUrl: 'https://stripe.com/legal/consumer',
    },
  },

  cloudflare: {
    developer: 'Cloudflare',
    version: '1.0.0',
    capabilities: ['Read', 'Write'],
    overview: 'Manage Cloudflare Workers, Pages, R2 buckets, KV namespaces, D1 SQL databases, and DNS records directly through Cloudflare MCP and REST v4.',
    starterPrompts: [
      'Cloudflare: Inspect our wrangler.toml and Cloudflare Workers bindings (KV, R2, D1) for deployment readiness.',
      'Cloudflare: Check DNS records, SSL mode, and Worker route triggers on our zone.',
      'Cloudflare: Optimize our Worker bundle size, cold starts, and cache headers.',
    ],
    apps: [
      {
        id: 'cloudflare-connector',
        name: 'Cloudflare',
        description: 'Official Cloudflare MCP server (@cloudflare/mcp-server-cloudflare) and REST API v4 bridge.',
        transport: 'stdio',
        endpointLabel: '@cloudflare/mcp-server-cloudflare · API v4',
        mcp: {
          transport: 'stdio',
          serverName: 'platform_cloudflare',
          command: 'npx',
          args: ['-y', '@cloudflare/mcp-server-cloudflare'],
          authEnvVar: 'CLOUDFLARE_API_TOKEN',
        },
      },
    ],
    skills: [
      {
        slug: 'cloudflare-workers-edge',
        title: 'Cloudflare Workers, D1 & R2',
        summary: 'Deploy and debug Cloudflare Workers, Pages, DNS zones, D1 queries, and R2 object storage.',
        triggers: 'Triggers: wrangler, Cloudflare Workers, D1, R2, KV, DNS records.',
        instructions: buildAgentInstructionBody({
          id: 'cloudflare',
          name: 'Cloudflare',
          overview: 'Verify tokens, inspect zones/DNS, and manage Workers/D1/R2 resources.',
          apiBaseUrl: 'https://api.cloudflare.com',
          mcpLabel: '@cloudflare/mcp-server-cloudflare',
          cliHint: '`npx wrangler deploy --dry-run`, `npx wrangler d1 execute`',
          workflowBullets: [
            'Verify API token: `GET /client/v4/user/tokens/verify`.',
            'List zones/accounts: `GET /client/v4/zones` and `GET /client/v4/accounts`.',
            'Use parameterized queries in D1 and stream large R2 bodies cleanly.',
          ],
        }),
      },
    ],
    api: {
      baseUrl: 'https://api.cloudflare.com',
      authType: 'bearer',
      testPath: '/client/v4/user/tokens/verify',
      docsUrl: 'https://developers.cloudflare.com/api/',
      privacyUrl: 'https://www.cloudflare.com/privacypolicy/',
      termsUrl: 'https://www.cloudflare.com/website-terms/',
    },
  },

  neon: {
    developer: 'Neon',
    version: '1.0.0',
    capabilities: ['Read', 'Write'],
    overview: 'Create serverless Postgres branches, inspect connection strings, run schema migrations, and monitor compute autoscaling in Neon.',
    starterPrompts: [
      'Neon: Create a safe preview database branch and verify pending Drizzle/Prisma migrations against it.',
      'Neon: Inspect slow queries and compute usage across our Neon branches.',
      'Neon: Configure serverless pooled vs direct connection strings properly for our app.',
    ],
    apps: [
      {
        id: 'neon-connector',
        name: 'Neon Postgres',
        description: 'Official Neon remote MCP connector (https://mcp.neon.tech) and REST API v2.',
        transport: 'streamable-http',
        endpointLabel: 'https://mcp.neon.tech · REST v2',
        mcp: {
          transport: 'streamable-http',
          serverName: 'platform_neon',
          url: 'https://mcp.neon.tech',
          authHeaderTemplate: 'Bearer {{token}}',
        },
      },
    ],
    skills: [
      {
        slug: 'neon-branching-postgres',
        title: 'Neon Serverless Postgres & Branching',
        summary: 'Manage Neon projects, preview database branches, roles, and serverless Postgres pooling.',
        triggers: 'Triggers: Neon DB, @neondatabase/serverless, preview branches, pooling.',
        instructions: buildAgentInstructionBody({
          id: 'neon',
          name: 'Neon',
          overview: 'Manage Neon projects, branches, and endpoints via REST v2 and Neon MCP.',
          apiBaseUrl: 'https://console.neon.tech',
          mcpLabel: 'https://mcp.neon.tech',
          workflowBullets: [
            'List projects: `GET /api/v2/projects`.',
            'Inspect branches: `GET /api/v2/projects/{project_id}/branches`.',
            'Always keep pooled URLs (`-pooler`) for app runtime and direct URLs for schema migrations.',
          ],
        }),
      },
    ],
    api: {
      baseUrl: 'https://console.neon.tech',
      authType: 'bearer',
      testPath: '/api/v2/projects',
      docsUrl: 'https://api-docs.neon.tech/reference/getting-started-with-neon-api',
      privacyUrl: 'https://neon.tech/privacy-policy',
      termsUrl: 'https://neon.tech/terms-of-service',
    },
  },

  postgresql: {
    developer: 'PostgreSQL / Open Source',
    version: '1.0.0',
    capabilities: ['Query', 'Schema', 'Inspect'],
    overview: 'Inspect PostgreSQL schemas, audit indexes, explain slow SQL plans, verify migrations, and connect via Postgres MCP or workspace `psql` CLI.',
    starterPrompts: [
      'PostgreSQL: Inspect the database schema, foreign keys, and indexes and flag any migration risks.',
      'PostgreSQL: Analyze slow SQL queries with EXPLAIN ANALYZE recommendations and safe index migrations.',
      'PostgreSQL: Generate clean, reversible SQL migrations matching our ORM models.',
    ],
    apps: [
      {
        id: 'postgresql-connector',
        name: 'PostgreSQL Connector',
        description: 'Direct Postgres inspection and read/query tooling via stdio MCP or workspace CLI.',
        transport: 'database-sql',
        endpointLabel: '@iflow-mcp/postgresql-mcp-server · psql CLI',
      },
    ],
    skills: [
      {
        slug: 'postgres-schema-tuning',
        title: 'PostgreSQL Schema & Query Optimization',
        summary: 'Audit table schemas, constraints, composite indexes, transactions, and lock safety.',
        triggers: 'Triggers: SQL queries, Postgres migrations, EXPLAIN ANALYZE, deadlocks, indexes.',
        instructions: buildAgentInstructionBody({
          id: 'postgresql',
          name: 'PostgreSQL',
          overview: 'Analyze Postgres queries, zero-downtime migrations (`CREATE INDEX CONCURRENTLY`), and schema invariants.',
          apiBaseUrl: 'postgres://localhost:5432',
          cliHint: '`psql`, `pg_dump --schema-only`',
          workflowBullets: [
            'Use `CREATE INDEX CONCURRENTLY` for large existing tables in production migrations.',
            'Inspect table bloat, missing FK indexes, and sequential scans on filtered columns.',
            'Never interpolate untrusted strings into SQL — always use positional `$1, $2` parameters.',
          ],
        }),
      },
    ],
    api: {
      baseUrl: 'https://www.postgresql.org',
      authType: 'none',
      docsUrl: 'https://www.postgresql.org/docs/',
      privacyUrl: 'https://www.postgresql.org/about/policies/privacy/',
      termsUrl: 'https://www.postgresql.org/about/licence/',
    },
  },

  openai: {
    developer: 'OpenAI',
    version: '1.0.0',
    capabilities: ['Inference', 'Read', 'Write'],
    overview: 'Access OpenAI models, inspect available engines, run Responses/Chat Completions evaluations, generate embeddings, and debug structured outputs.',
    starterPrompts: [
      'OpenAI: Verify available OpenAI models on our API key and benchmark latency across mini vs reasoning models.',
      'OpenAI: Review our OpenAI SDK integration for streaming, retries, structured outputs, and token accounting.',
      'OpenAI: Test an embedding or tool-calling prompt pipeline directly against the API.',
    ],
    apps: [
      {
        id: 'openai-connector',
        name: 'OpenAI API',
        description: 'Official OpenAI REST API connector for /v1/models, /v1/responses, and /v1/embeddings.',
        transport: 'rest-api',
        endpointLabel: 'https://api.openai.com/v1',
      },
    ],
    skills: [
      {
        slug: 'openai-api-integration',
        title: 'OpenAI Responses & Model Evaluation',
        summary: 'Use when integrating OpenAI APIs, Structured Outputs, tool calling, or eval harnesses.',
        triggers: 'Triggers: OpenAI SDK, GPT models, Responses API, JSON schema outputs, embeddings.',
        instructions: buildAgentInstructionBody({
          id: 'openai',
          name: 'OpenAI',
          overview: 'Query available OpenAI models and test API calls cleanly using the Responses / Chat Completions APIs.',
          apiBaseUrl: 'https://api.openai.com',
          workflowBullets: [
            'List accessible models: `GET /v1/models`.',
            'Call Responses API: `POST /v1/responses` with `{ model, input }`.',
            'Handle rate limits (`429`) with bounded exponential backoff and honor `Retry-After`.',
          ],
        }),
      },
    ],
    api: {
      baseUrl: 'https://api.openai.com',
      authType: 'bearer',
      testPath: '/v1/models',
      docsUrl: 'https://platform.openai.com/docs/api-reference',
      privacyUrl: 'https://openai.com/policies/privacy-policy/',
      termsUrl: 'https://openai.com/policies/terms-of-use/',
    },
  },

  anthropic: {
    developer: 'Anthropic',
    version: '1.0.0',
    capabilities: ['Inference', 'Read', 'Write'],
    overview: 'Integrate Claude models, verify Messages API payloads, inspect prompt caching & extended thinking configurations, and test tool-use schemas.',
    starterPrompts: [
      'Anthropic: Check available Claude models on our key and verify SDK retry/streaming setup.',
      'Anthropic: Optimize our system prompts with Anthropic prompt caching (`cache_control`) breakpoints.',
      'Anthropic: Audit our Anthropic tool-calling schemas and error recovery logic.',
    ],
    apps: [
      {
        id: 'anthropic-connector',
        name: 'Anthropic Messages API',
        description: 'Direct authenticated connector to api.anthropic.com/v1 with anthropic-version headers.',
        transport: 'rest-api',
        endpointLabel: 'https://api.anthropic.com/v1',
      },
    ],
    skills: [
      {
        slug: 'anthropic-claude-sdk',
        title: 'Anthropic Claude & Prompt Caching',
        summary: 'Optimize Claude Messages API calls, structured tool use, thinking budgets, and prompt caching.',
        triggers: 'Triggers: Claude API, @anthropic-ai/sdk, cache_control, tool_use.',
        instructions: buildAgentInstructionBody({
          id: 'anthropic',
          name: 'Anthropic',
          overview: 'Test Anthropic models and apply best practices for Claude Messages API integrations.',
          apiBaseUrl: 'https://api.anthropic.com',
          workflowBullets: [
            'List models: `GET /v1/models` with `anthropic-version: 2023-06-01`.',
            'Send messages: `POST /v1/messages` with explicit `max_tokens`.',
            'Use ephemeral `cache_control` blocks on static system prompts and tool definitions.',
          ],
        }),
      },
    ],
    api: {
      baseUrl: 'https://api.anthropic.com',
      authType: 'x-api-key',
      authHeaderName: 'x-api-key',
      testPath: '/v1/models',
      extraHeaders: { 'anthropic-version': '2023-06-01' },
      docsUrl: 'https://docs.anthropic.com/en/api/getting-started',
      privacyUrl: 'https://www.anthropic.com/legal/privacy',
      termsUrl: 'https://www.anthropic.com/legal/consumer-terms',
    },
  },

  slack: {
    developer: 'Slack',
    version: '1.0.0',
    capabilities: ['Interactive', 'Read', 'Write'],
    overview: 'Read Slack channels, search team discussions, post deployment notifications, and inspect Block Kit webhook payloads directly from Aethroxis.',
    starterPrompts: [
      'Slack: List recent engineering incidents or deployment discussions across our channels.',
      'Slack: Build and validate a Block Kit notification payload for build/PR alerts.',
      'Slack: Audit our Slack bot OAuth scopes and webhook signature verification.',
    ],
    apps: [
      {
        id: 'slack-connector',
        name: 'Slack Workspace',
        description: 'Official Slack Web API connector (conversations, search, chat.postMessage).',
        transport: 'rest-api',
        endpointLabel: 'https://slack.com/api',
      },
    ],
    skills: [
      {
        slug: 'slack-bot-workflows',
        title: 'Slack Web API & Block Kit',
        summary: 'Query conversations, post formatted updates, and verify Slack signing secrets.',
        triggers: 'Triggers: Slack channels, Block Kit, webhooks, bot alerts.',
        instructions: buildAgentInstructionBody({
          id: 'slack',
          name: 'Slack',
          overview: 'Read channels/history and compose Slack Block Kit alerts.',
          apiBaseUrl: 'https://slack.com',
          workflowBullets: [
            'Verify bot identity: `POST /api/auth.test`.',
            'List channels: `GET /api/conversations.list?types=public_channel,private_channel`.',
            'Always verify `X-Slack-Signature` HMAC-SHA256 headers on incoming webhooks.',
          ],
        }),
      },
    ],
    api: {
      baseUrl: 'https://slack.com',
      authType: 'bearer',
      testPath: '/api/auth.test',
      testMethod: 'POST',
      docsUrl: 'https://api.slack.com/methods',
      privacyUrl: 'https://slack.com/trust/privacy/privacy-policy',
      termsUrl: 'https://slack.com/terms-of-service',
    },
  },

  gitlab: {
    developer: 'GitLab',
    version: '1.0.0',
    capabilities: ['Read', 'Write'],
    overview: 'Manage GitLab repositories, merge requests, CI/CD pipelines, and self-hosted GitLab instances from Aethroxis.',
    starterPrompts: [
      'GitLab: Review open merge requests and inspect failing GitLab CI pipeline jobs.',
      'GitLab: Audit `.gitlab-ci.yml` caching, artifacts, and security scanner stages.',
      'GitLab: Summarize recent merged MRs and open issues for the release milestone.',
    ],
    apps: [
      {
        id: 'gitlab-connector',
        name: 'GitLab & Self-Hosted',
        description: 'REST v4 connector supporting gitlab.com and custom self-managed instance URLs.',
        transport: 'rest-api',
        endpointLabel: 'https://gitlab.com/api/v4',
      },
    ],
    skills: [
      {
        slug: 'gitlab-ci-merge-requests',
        title: 'GitLab MRs & CI/CD Pipelines',
        summary: 'Triage GitLab merge requests, inspect job traces, and debug `.gitlab-ci.yml`.',
        triggers: 'Triggers: GitLab MR, pipeline failure, gitlab-ci.yml.',
        instructions: buildAgentInstructionBody({
          id: 'gitlab',
          name: 'GitLab',
          overview: 'Inspect GitLab projects, MRs, pipelines, and job logs.',
          apiBaseUrl: 'https://gitlab.com',
          workflowBullets: [
            'Inspect current user: `GET /api/v4/user`.',
            'List project MRs: `GET /api/v4/projects/{id}/merge_requests?state=opened`.',
            'Fetch job logs: `GET /api/v4/projects/{id}/jobs/{job_id}/trace`.',
          ],
        }),
      },
    ],
    api: {
      baseUrl: 'https://gitlab.com',
      secondaryBaseUrlField: 'instanceUrl',
      authType: 'private-token',
      authHeaderName: 'PRIVATE-TOKEN',
      testPath: '/api/v4/user',
      docsUrl: 'https://docs.gitlab.com/ee/api/rest/',
      privacyUrl: 'https://about.gitlab.com/privacy/',
      termsUrl: 'https://about.gitlab.com/terms/',
    },
  },

  netlify: {
    developer: 'Netlify',
    version: '1.0.0',
    capabilities: ['Read', 'Write'],
    overview: 'Manage Netlify sites, Functions, Edge Functions, redirects, deploys, and environment variables.',
    starterPrompts: [
      'Netlify: Inspect recent site deploys and diagnose failed build output or function logs.',
      'Netlify: Review `netlify.toml` redirect/header rules and build plugins.',
      'Netlify: List configured site environment variables and custom domains.',
    ],
    apps: [
      {
        id: 'netlify-connector',
        name: 'Netlify Cloud API',
        description: 'Direct Netlify API v1 integration for sites, deploys, forms, and env vars.',
        transport: 'rest-api',
        endpointLabel: 'https://api.netlify.com/api/v1',
      },
    ],
    api: {
      baseUrl: 'https://api.netlify.com',
      authType: 'bearer',
      testPath: '/api/v1/user',
      docsUrl: 'https://docs.netlify.com/api/get-started/',
      privacyUrl: 'https://www.netlify.com/privacy/',
      termsUrl: 'https://www.netlify.com/legal/terms-of-use/',
    },
  },

  railway: {
    developer: 'Railway',
    version: '1.0.0',
    capabilities: ['Read', 'Write'],
    overview: 'Query Railway projects, services, deployments, volumes, and runtime logs using Railway GraphQL API and CLI.',
    apps: [
      {
        id: 'railway-connector',
        name: 'Railway GraphQL API',
        description: 'Backboard GraphQL v2 connector for services, deployments, and variables.',
        transport: 'rest-api',
        endpointLabel: 'https://backboard.railway.app/graphql/v2',
      },
    ],
    api: {
      baseUrl: 'https://backboard.railway.app',
      authType: 'bearer',
      testPath: '/graphql/v2',
      testMethod: 'POST',
      testBody: { query: '{ me { id email name } }' },
      docsUrl: 'https://docs.railway.app/reference/public-api',
      privacyUrl: 'https://railway.app/legal/privacy',
      termsUrl: 'https://railway.app/legal/terms',
    },
  },

  render: {
    developer: 'Render',
    version: '1.0.0',
    capabilities: ['Read', 'Write'],
    overview: 'Manage Render web services, Postgres databases, background workers, cron jobs, and deploy triggers.',
    apps: [
      {
        id: 'render-connector',
        name: 'Render REST API',
        description: 'Official Render v1 API connector for services, deploys, and env groups.',
        transport: 'rest-api',
        endpointLabel: 'https://api.render.com/v1',
      },
    ],
    api: {
      baseUrl: 'https://api.render.com',
      authType: 'bearer',
      testPath: '/v1/owners?limit=1',
      docsUrl: 'https://api-docs.render.com/reference/introduction',
      privacyUrl: 'https://render.com/privacy',
      termsUrl: 'https://render.com/terms',
    },
  },

  firecrawl: {
    developer: 'Firecrawl',
    version: '1.0.0',
    capabilities: ['Search', 'Read'],
    overview: 'Scrape, crawl, map, and extract clean Markdown or structured JSON from dynamic websites using Firecrawl MCP and API v1.',
    apps: [
      {
        id: 'firecrawl-connector',
        name: 'Firecrawl MCP & API',
        description: 'Official firecrawl-mcp server and REST v1 endpoint for web extraction.',
        transport: 'stdio',
        endpointLabel: 'firecrawl-mcp · https://api.firecrawl.dev/v1',
        mcp: {
          transport: 'stdio',
          serverName: 'platform_firecrawl',
          command: 'npx',
          args: ['-y', 'firecrawl-mcp'],
          authEnvVar: 'FIRECRAWL_API_KEY',
        },
      },
    ],
    api: {
      baseUrl: 'https://api.firecrawl.dev',
      authType: 'bearer',
      docsUrl: 'https://docs.firecrawl.dev/api-reference/introduction',
      privacyUrl: 'https://www.firecrawl.dev/privacy-policy',
      termsUrl: 'https://www.firecrawl.dev/terms-of-service',
    },
  },

  tavily: {
    developer: 'Tavily',
    version: '1.0.0',
    capabilities: ['Search', 'Read'],
    overview: 'Real-time AI web search, topic research, and content extraction powered by Tavily MCP and REST API.',
    apps: [
      {
        id: 'tavily-connector',
        name: 'Tavily MCP & Search API',
        description: 'Official tavily-mcp server and https://api.tavily.com research endpoint.',
        transport: 'stdio',
        endpointLabel: 'tavily-mcp · https://mcp.tavily.com/mcp/',
        mcp: {
          transport: 'stdio',
          serverName: 'platform_tavily',
          command: 'npx',
          args: ['-y', 'tavily-mcp@latest'],
          authEnvVar: 'TAVILY_API_KEY',
        },
      },
    ],
    api: {
      baseUrl: 'https://api.tavily.com',
      authType: 'bearer',
      docsUrl: 'https://docs.tavily.com/documentation/api-reference/introduction',
      privacyUrl: 'https://tavily.com/privacy',
      termsUrl: 'https://tavily.com/terms',
    },
  },

  exa: {
    developer: 'Exa',
    version: '1.0.0',
    capabilities: ['Search', 'Read'],
    overview: 'Neural semantic web search, code search, and live websets through Exa MCP and API.',
    apps: [
      {
        id: 'exa-connector',
        name: 'Exa MCP & Search API',
        description: 'Official exa-mcp-server and https://api.exa.ai semantic search integration.',
        transport: 'stdio',
        endpointLabel: 'exa-mcp-server · https://mcp.exa.ai/mcp',
        mcp: {
          transport: 'stdio',
          serverName: 'platform_exa',
          command: 'npx',
          args: ['-y', 'exa-mcp-server'],
          authEnvVar: 'EXA_API_KEY',
        },
      },
    ],
    api: {
      baseUrl: 'https://api.exa.ai',
      authType: 'x-api-key',
      authHeaderName: 'x-api-key',
      docsUrl: 'https://docs.exa.ai/reference/getting-started',
      privacyUrl: 'https://exa.ai/privacy-policy',
      termsUrl: 'https://exa.ai/terms-of-service',
    },
  },

  resend: {
    developer: 'Resend',
    version: '1.0.0',
    capabilities: ['Read', 'Write'],
    overview: 'Send transactional emails, build React Email templates, check domain DNS verification, and inspect delivery logs.',
    api: {
      baseUrl: 'https://api.resend.com',
      authType: 'bearer',
      testPath: '/domains',
      docsUrl: 'https://resend.com/docs/api-reference/introduction',
      privacyUrl: 'https://resend.com/legal/privacy-policy',
      termsUrl: 'https://resend.com/legal/terms-of-service',
    },
  },

  posthog: {
    developer: 'PostHog',
    version: '1.0.0',
    capabilities: ['Read', 'Write'],
    overview: 'Inspect feature flags, HogQL analytics queries, product funnels, session insights, and event capture setup.',
    api: {
      baseUrl: 'https://app.posthog.com',
      secondaryBaseUrlField: 'host',
      authType: 'bearer',
      testPath: '/api/users/@me/',
      docsUrl: 'https://posthog.com/docs/api',
      privacyUrl: 'https://posthog.com/privacy',
      termsUrl: 'https://posthog.com/terms',
    },
  },

  hubspot: {
    developer: 'HubSpot',
    version: '1.0.0',
    capabilities: ['Read', 'Write'],
    overview: 'Query HubSpot CRM contacts, deals, companies, pipelines, and custom properties via HubSpot REST v3.',
    api: {
      baseUrl: 'https://api.hubapi.com',
      authType: 'bearer',
      testPath: '/crm/v3/objects/contacts?limit=1',
      docsUrl: 'https://developers.hubspot.com/docs/api/overview',
      privacyUrl: 'https://legal.hubspot.com/privacy-policy',
      termsUrl: 'https://legal.hubspot.com/terms-of-service',
    },
  },

  airtable: {
    developer: 'Airtable',
    version: '1.0.0',
    capabilities: ['Read', 'Write'],
    overview: 'Read Airtable base schemas, filter structured tables, update records, and automate CRM/ops workflows.',
    api: {
      baseUrl: 'https://api.airtable.com',
      authType: 'bearer',
      testPath: '/v0/meta/bases',
      docsUrl: 'https://airtable.com/developers/web/api/introduction',
      privacyUrl: 'https://www.airtable.com/company/privacy',
      termsUrl: 'https://www.airtable.com/company/terms-of-service',
    },
  },

  clerk: {
    developer: 'Clerk',
    version: '1.0.0',
    capabilities: ['Read', 'Write'],
    overview: 'Manage Clerk users, organizations, JWT session templates, and auth middleware directly from Aethroxis.',
    api: {
      baseUrl: 'https://api.clerk.com',
      authType: 'bearer',
      testPath: '/v1/users?limit=1',
      docsUrl: 'https://clerk.com/docs/reference/backend-api',
      privacyUrl: 'https://clerk.com/legal/privacy',
      termsUrl: 'https://clerk.com/legal/terms',
    },
  },

  auth0: {
    developer: 'Auth0 / Okta',
    version: '1.0.0',
    capabilities: ['Read', 'Write'],
    overview: 'Configure Auth0 tenants, RBAC roles, Management API apps, and OAuth/OIDC rules.',
    api: {
      baseUrl: 'https://auth0.com',
      secondaryBaseUrlField: 'domain',
      authType: 'bearer',
      docsUrl: 'https://auth0.com/docs/api/management/v2',
      privacyUrl: 'https://www.okta.com/privacy-policy/',
      termsUrl: 'https://www.okta.com/terms-of-service/',
    },
  },
}

interface CategoryDefaults {
  readonly capabilities: readonly string[]
  readonly appTransport: PlatformAppTransport
  readonly skillSuffix: string
  readonly skillTitle: (name: string) => string
  readonly skillSummary: (name: string) => string
  readonly triggers: (name: string) => string
  readonly prompts: (name: string) => readonly [string, string, string]
  readonly workflowBullets: (name: string) => readonly string[]
}

const DEFAULT_CATEGORY_SPEC: CategoryDefaults = {
  capabilities: ['Interactive', 'Read', 'Write'],
  appTransport: 'rest-api',
  skillSuffix: 'integration',
  skillTitle: name => `${name} Integration`,
  skillSummary: name => `Use when automating workflows, inspecting API state, or building integrations with ${name}.`,
  triggers: name => `Triggers: ${name} API calls, SDK setup, webhook verification, configuration.`,
  prompts: name => [
    `${name}: Inspect how ${name} is configured in this project and verify connectivity using our saved integration.`,
    `${name}: Build or fix the ${name} API integration with typed request validation and proper error retries.`,
    `${name}: Audit our ${name} webhook/auth flow for security, secret handling, and rate-limit safety.`,
  ],
  workflowBullets: name => [
    `Inspect existing ${name} client code and environment references in the repository before modifying anything.`,
    `Use \`platform_list_connected\` and \`platform_api_call\` to verify live API state against ${name}.`,
    'Ensure secrets remain on the Host/environment side and validate external responses strictly.',
  ],
}

const CATEGORY_DEFAULTS: Record<string, CategoryDefaults> = {
  'Developer Tools & Coding': {
    capabilities: ['Interactive', 'Read', 'Write'],
    appTransport: 'rest-api',
    skillSuffix: 'dev',
    skillTitle: name => `${name} Developer Workflows`,
    skillSummary: name => `Use when integrating SDKs, debugging pipelines, calling APIs, or shipping code with ${name}.`,
    triggers: name => `Triggers: ${name} SDK, API endpoints, CI/CD, developer tooling.`,
    prompts: name => [
      `${name}: Audit how ${name} is integrated in this repo and verify live API authentication.`,
      `${name}: Diagnose recent ${name} errors or failing checks and map them back to workspace code.`,
      `${name}: Implement a typed wrapper and tests for ${name} using current best practices.`,
    ],
    workflowBullets: name => [
      `Verify ${name} live connectivity and inspect active resources using \`platform_api_call\`.`,
      'Keep SDK wrappers typed, handle rate-limits (`429`) cleanly, and add focused integration tests.',
    ],
  },
  'Database Systems': {
    capabilities: ['Query', 'Schema', 'Inspect'],
    appTransport: 'database-sql',
    skillSuffix: 'database',
    skillTitle: name => `${name} Schema & Query Best Practices`,
    skillSummary: name => `Use when designing schemas, writing queries, tuning indexes, or debugging ${name} connections.`,
    triggers: name => `Triggers: ${name} queries, schema design, indexing, connection pooling, migrations.`,
    prompts: name => [
      `${name}: Audit our ${name} schema, indexes, and connection pooling configuration in this codebase.`,
      `${name}: Optimize our slow ${name} queries and propose safe, backwards-compatible index migrations.`,
      `${name}: Verify parameterized query safety and retry handling for ${name}.`,
    ],
    workflowBullets: name => [
      `Inspect connection configuration and schema definitions for ${name} across the project.`,
      'Verify parameterized queries, explicit timeouts, and bounded connection pool sizes.',
      'Recommend safe online migrations and explain query plans cleanly.',
    ],
  },
  'Backend-as-a-Service (BaaS)': {
    capabilities: ['Read', 'Write'],
    appTransport: 'rest-api',
    skillSuffix: 'baas',
    skillTitle: name => `${name} Backend & Auth Workflows`,
    skillSummary: name => `Use when building collections, realtime subscriptions, auth rules, or storage with ${name}.`,
    triggers: name => `Triggers: ${name} collections, auth tokens, security rules, serverless hooks.`,
    prompts: name => [
      `${name}: Review our ${name} security rules, authentication guards, and data schema.`,
      `${name}: Sync our frontend/backend SDK calls cleanly with ${name} collections and storage.`,
      `${name}: Test live connectivity and list current ${name} resources.`,
    ],
    workflowBullets: name => [
      `Validate access rules and row/document authorization policies in ${name}.`,
      'Separate public client keys from privileged service credentials on the Host.',
    ],
  },
  'Auth & Identity': {
    capabilities: ['Read', 'Write'],
    appTransport: 'rest-api',
    skillSuffix: 'auth',
    skillTitle: name => `${name} Auth & RBAC Security`,
    skillSummary: name => `Use when implementing login flows, JWT verification, RBAC roles, or SSO with ${name}.`,
    triggers: name => `Triggers: ${name} OAuth, OIDC, JWT middleware, webhooks, user roles.`,
    prompts: name => [
      `${name}: Audit our JWT verification, session cookies, and ${name} middleware for security issues.`,
      `${name}: Implement RBAC organization/role checks backed by ${name}.`,
      `${name}: Verify webhook signatures and user sync endpoints for ${name}.`,
    ],
    workflowBullets: () => [
      'Always verify token issuer (`iss`), audience (`aud`), expiry (`exp`), and JWKS signature cleanly.',
      'Never expose secret client credentials in frontend bundles or logs.',
    ],
  },
  'Hosting & Infrastructure': {
    capabilities: ['Interactive', 'Read', 'Write'],
    appTransport: 'rest-api',
    skillSuffix: 'infra',
    skillTitle: name => `${name} Deployments & Infrastructure`,
    skillSummary: name => `Use when deploying containers, checking runtime logs, DNS, or scaling ${name} infrastructure.`,
    triggers: name => `Triggers: ${name} deploy, Dockerfiles, health checks, scaling, logs.`,
    prompts: name => [
      `${name}: Review our Dockerfile / deployment manifest for ${name} and fix startup/healthcheck issues.`,
      `${name}: Inspect active ${name} services/deployments and diagnose recent failures.`,
      `${name}: Audit environment variables, secrets, and zero-downtime rollout settings on ${name}.`,
    ],
    workflowBullets: name => [
      `Inspect live deployments/clusters on ${name} before proposing rollout changes.`,
      'Verify graceful shutdown (`SIGTERM`), non-root containers, and explicit healthcheck endpoints.',
    ],
  },
}

/**
 * Derive complete system details, starter prompts, apps, skills, and HTTP API rules
 * for any platform in PLATFORMS_CATALOG.
 * @param platform - Catalog entry from PLATFORMS_CATALOG.
 * @returns Fully populated PlatformSystemSpec with zero missing fields.
 */
export function resolvePlatformSystemSpec(platform: PlatformCatalogItem): PlatformSystemSpec {
  const curated = CURATED_SPECS[platform.id]
  const catDefaults = CATEGORY_DEFAULTS[platform.category] ?? DEFAULT_CATEGORY_SPEC
  const origin = normalizeOrigin(platform.url)

  const developer = curated?.developer ?? platform.name
  const version = curated?.version ?? '1.0.0'
  const capabilities = curated?.capabilities ?? catDefaults.capabilities
  const overview =
    curated?.overview ??
    `${platform.description}. Connect ${platform.name} with Aethroxis to give your coding agent authenticated API access, structured skills, and direct troubleshooting workflows across your workspace.`
  const starterPrompts = curated?.starterPrompts ?? catDefaults.prompts(platform.name)

  const apps: readonly PlatformAppSpec[] = curated?.apps ?? [
    {
      id: `${platform.id}-connector`,
      name: platform.name,
      description: `Official ${platform.name} integration connector enabling authenticated queries and actions directly from Aethroxis.`,
      transport: catDefaults.appTransport,
      endpointLabel: curated?.api?.baseUrl ?? origin,
    },
  ]

  const primaryMcp = apps.find(app => app.mcp !== undefined)?.mcp
  const apiBaseUrl = curated?.api?.baseUrl ?? deriveApiOrigin(origin)

  const skills: readonly PlatformSkillSpec[] = curated?.skills ?? [
    {
      slug: skillSlug(platform.id, catDefaults.skillSuffix),
      title: catDefaults.skillTitle(platform.name),
      summary: catDefaults.skillSummary(platform.name),
      triggers: catDefaults.triggers(platform.name),
      instructions: buildAgentInstructionBody({
        id: platform.id,
        name: platform.name,
        overview,
        apiBaseUrl,
        mcpLabel: primaryMcp ? `${primaryMcp.command ?? primaryMcp.url}` : undefined,
        workflowBullets: catDefaults.workflowBullets(platform.name),
      }),
    },
  ]

  const api: PlatformApiSpec = {
    baseUrl: apiBaseUrl,
    secondaryBaseUrlField: curated?.api?.secondaryBaseUrlField,
    authType: curated?.api?.authType ?? 'bearer',
    authHeaderName: curated?.api?.authHeaderName,
    authQueryParam: curated?.api?.authQueryParam,
    testPath: curated?.api?.testPath,
    testMethod: curated?.api?.testMethod,
    testBody: curated?.api?.testBody,
    extraHeaders: curated?.api?.extraHeaders,
    docsUrl: curated?.api?.docsUrl ?? `${origin}/docs`,
    privacyUrl: curated?.api?.privacyUrl ?? `${origin}/privacy`,
    termsUrl: curated?.api?.termsUrl ?? `${origin}/terms`,
  }

  return {
    developer,
    version,
    capabilities,
    overview,
    starterPrompts,
    apps,
    skills,
    api,
  }
}

function deriveApiOrigin(origin: string): string {
  try {
    const parsed = new URL(origin)
    if (parsed.hostname.startsWith('api.')) return parsed.origin
    if (parsed.hostname.startsWith('www.')) {
      return `${parsed.protocol}//api.${parsed.hostname.slice(4)}`
    }
    return parsed.origin
  } catch {
    return origin
  }
}
