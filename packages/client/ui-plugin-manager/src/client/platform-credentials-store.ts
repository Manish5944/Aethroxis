/**
 * Persistent credentials store and documentation metadata resolver for public platform integrations.
 */

import type { PlatformCatalogItem } from './platforms-catalog.ts'

/** LocalStorage key for persisting platform credentials. */
export const PLATFORM_CREDENTIALS_STORAGE_KEY = 'dsh_platform_credentials'

/** Credential record persisted for a connected platform. */
export interface PlatformCredentialRecord {
  /** The primary secret, access token, API key, or connection string. */
  readonly apiKey: string
  /** Optional secondary credential such as host URL, project domain, or client ID. */
  readonly secondaryKey?: string | undefined
  /** Timestamp when the platform was connected. */
  readonly connectedAt: number
}

/** Documentation and setup metadata for connecting a platform. */
export interface PlatformDocInfo {
  /** Direct link to the platform documentation, token creation dashboard, or API settings. */
  readonly docUrl: string
  /** Label for the documentation link. */
  readonly docLabel: string
  /** Label for the primary credential input field. */
  readonly primaryLabel: string
  /** Placeholder text for the primary credential input. */
  readonly primaryPlaceholder: string
  /** Contextual guidance explaining what credential to retrieve. */
  readonly primaryHelp: string
  /** Whether a secondary parameter (like project URL or host) is required or accepted. */
  readonly hasSecondary: boolean
  /** Label for the secondary parameter. */
  readonly secondaryLabel?: string | undefined
  /** Placeholder for the secondary parameter. */
  readonly secondaryPlaceholder?: string | undefined
  /** Contextual guidance for the secondary parameter. */
  readonly secondaryHelp?: string | undefined
}

/** Curated direct documentation and token generation dashboards for high-traffic developer platforms. */
const KNOWN_DOC_LINKS: Record<string, { docUrl: string; docLabel: string; help: string }> = {
  github: {
    docUrl: 'https://github.com/settings/tokens',
    docLabel: 'GitHub Personal Access Tokens',
    help: 'Generate a Personal Access Token (classic or fine-grained) with repo, workflow, or read/write scopes.',
  },
  gitlab: {
    docUrl: 'https://gitlab.com/-/user_settings/personal_access_tokens',
    docLabel: 'GitLab Personal Access Tokens',
    help: 'Create a personal access token with api or read_api permission scopes.',
  },
  supabase: {
    docUrl: 'https://supabase.com/dashboard/project/_/settings/api',
    docLabel: 'Supabase Project API Keys',
    help: 'Copy your Project URL and service_role or anon JWT from your project settings.',
  },
  vercel: {
    docUrl: 'https://vercel.com/account/tokens',
    docLabel: 'Vercel Access Tokens',
    help: 'Generate a Vercel personal access token with full or scope-restricted permissions.',
  },
  railway: {
    docUrl: 'https://railway.com/account/tokens',
    docLabel: 'Railway Developer Tokens',
    help: 'Create a personal or team API token from your Railway account settings.',
  },
  render: {
    docUrl: 'https://dashboard.render.com/u/settings#api-keys',
    docLabel: 'Render API Keys',
    help: 'Generate an API key to deploy services, manage databases, and query endpoints.',
  },
  netlify: {
    docUrl: 'https://app.netlify.com/user/applications',
    docLabel: 'Netlify Personal Access Tokens',
    help: 'Generate a personal access token under OAuth applications to access sites and deploys.',
  },
  neon: {
    docUrl: 'https://console.neon.tech/app/settings/api-keys',
    docLabel: 'Neon API Keys',
    help: 'Create an API key or use your project connection string (postgresql://...) to manage Serverless Postgres.',
  },
  digitalocean: {
    docUrl: 'https://cloud.digitalocean.com/account/api/tokens',
    docLabel: 'DigitalOcean Personal Access Tokens',
    help: 'Generate a personal access token with read/write access to droplets, apps, and spaces.',
  },
  aws: {
    docUrl: 'https://console.aws.amazon.com/iam/home#/security_credentials',
    docLabel: 'AWS IAM Security Credentials',
    help: 'Use your AWS Access Key ID & Secret Access Key or IAM role credentials.',
  },
  firebase: {
    docUrl: 'https://console.firebase.google.com/',
    docLabel: 'Firebase Project Console',
    help: 'Generate a private key JSON or obtain your Web API Key from Project Settings.',
  },
  'mongodb-atlas': {
    docUrl: 'https://cloud.mongodb.com/',
    docLabel: 'MongoDB Atlas Database Access',
    help: 'Copy your cluster connection string (mongodb+srv://...) with database user credentials.',
  },
  'hugging-face': {
    docUrl: 'https://huggingface.co/settings/tokens',
    docLabel: 'Hugging Face Access Tokens',
    help: 'Create a user access token with read or write permissions for models and datasets.',
  },
  postman: {
    docUrl: 'https://go.postman.co/settings/me/api-keys',
    docLabel: 'Postman API Keys',
    help: 'Generate an API key to sync collections, environments, and mock servers.',
  },
  cloudflare: {
    docUrl: 'https://dash.cloudflare.com/profile/api-tokens',
    docLabel: 'Cloudflare API Tokens',
    help: 'Create an API token with Workers, Pages, DNS, or Account Analytics permissions.',
  },
  upstash: {
    docUrl: 'https://console.upstash.com/',
    docLabel: 'Upstash Console',
    help: 'Copy the REST URL and token for your Redis, Kafka, or QStash instance.',
  },
  stripe: {
    docUrl: 'https://dashboard.stripe.com/apikeys',
    docLabel: 'Stripe API Keys',
    help: 'Copy your Secret Key (sk_live_... or sk_test_...) from the Developers dashboard.',
  },
  clerk: {
    docUrl: 'https://dashboard.clerk.com/',
    docLabel: 'Clerk API Keys',
    help: 'Copy your Secret Key (sk_test_... / sk_live_...) and publishable API keys.',
  },
  auth0: {
    docUrl: 'https://manage.auth0.com/',
    docLabel: 'Auth0 Management Dashboard',
    help: 'Retrieve your Auth0 Domain and Client Secret from Applications settings.',
  },
  linear: {
    docUrl: 'https://linear.app/settings/api',
    docLabel: 'Linear API Settings',
    help: 'Create a personal API key (lin_api_...) to read and create issues, projects, and cycles.',
  },
  notion: {
    docUrl: 'https://www.notion.so/my-integrations',
    docLabel: 'Notion Integrations',
    help: 'Create an internal integration and copy the Internal Integration Secret (secret_...).',
  },
  sentry: {
    docUrl: 'https://sentry.io/settings/account/api/auth-tokens/',
    docLabel: 'Sentry Auth Tokens',
    help: 'Generate an Auth Token with project:read and event:write permissions, or provide your DSN.',
  },
  twilio: {
    docUrl: 'https://console.twilio.com/',
    docLabel: 'Twilio Console',
    help: 'Retrieve your Account SID and Auth Token from the primary account dashboard.',
  },
  slack: {
    docUrl: 'https://api.slack.com/apps',
    docLabel: 'Slack API Apps Dashboard',
    help: 'Create an app and copy your Bot User OAuth Token (xoxb-...) with required bot scopes.',
  },
  discord: {
    docUrl: 'https://discord.com/developers/applications',
    docLabel: 'Discord Developer Portal',
    help: 'Create an application, navigate to Bot, and copy the Bot Token.',
  },
  resend: {
    docUrl: 'https://resend.com/api-keys',
    docLabel: 'Resend API Keys',
    help: 'Generate a Resend API key (re_...) with full access or sending access.',
  },
  sendgrid: {
    docUrl: 'https://app.sendgrid.com/settings/api_keys',
    docLabel: 'SendGrid API Keys',
    help: 'Generate a Full Access or Restricted API key (SG....) from settings.',
  },
  pinecone: {
    docUrl: 'https://app.pinecone.io/',
    docLabel: 'Pinecone Console',
    help: 'Obtain your API Key and host URL to connect to vector indices.',
  },
  weaviate: {
    docUrl: 'https://console.weaviate.cloud/',
    docLabel: 'Weaviate Cloud Console',
    help: 'Copy your cluster URL and Admin/Read-Only API key.',
  },
  qdrant: {
    docUrl: 'https://cloud.qdrant.io/',
    docLabel: 'Qdrant Cloud Console',
    help: 'Retrieve your Qdrant cluster endpoint and API key.',
  },
}

/**
 * Resolves documentation link, requirement notes, and field labels for any catalog item.
 * @param item - platform catalog item.
 * @returns detailed documentation and credential form metadata.
 */
export function resolvePlatformDocInfo(item: PlatformCatalogItem): PlatformDocInfo {
  const known = KNOWN_DOC_LINKS[item.id]

  if (item.category === 'Database Systems') {
    return {
      docUrl: known?.docUrl ?? item.url,
      docLabel: known?.docLabel ?? `${item.name} Connection Documentation`,
      primaryLabel: 'Connection URI / Connection String',
      primaryPlaceholder: 'e.g. postgresql://user:pass@host:5432/dbname or mongodb+srv://...',
      primaryHelp: known?.help ?? 'Copy your database connection URI or credentials from your cluster or instance settings.',
      hasSecondary: false,
    }
  }

  if (item.category === 'Backend-as-a-Service (BaaS)') {
    return {
      docUrl: known?.docUrl ?? item.url,
      docLabel: known?.docLabel ?? `${item.name} API & Project Settings`,
      primaryLabel: 'API Key / Secret Token',
      primaryPlaceholder: 'e.g. eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
      primaryHelp: known?.help ?? 'Copy your API key, service role secret, or admin key from your project dashboard.',
      hasSecondary: true,
      secondaryLabel: 'Project URL / Instance Endpoint',
      secondaryPlaceholder: 'e.g. https://your-project.domain.co',
      secondaryHelp: 'The REST or GraphQL base URL for your cloud project.',
    }
  }

  if (item.category === 'Auth & Identity') {
    return {
      docUrl: known?.docUrl ?? item.url,
      docLabel: known?.docLabel ?? `${item.name} Developer Dashboard`,
      primaryLabel: 'Client Secret / API Key',
      primaryPlaceholder: 'e.g. secret_key_... or private token',
      primaryHelp: known?.help ?? 'Generate or copy your Client Secret or Secret API Key from your auth provider console.',
      hasSecondary: true,
      secondaryLabel: 'Domain / Issuer URL / Client ID',
      secondaryPlaceholder: 'e.g. https://auth.example.com or client_id_123',
      secondaryHelp: 'The issuer domain or public client identifier.',
    }
  }

  if (item.category === 'Developer Tools & Coding' || item.category === 'Hosting & Infrastructure') {
    return {
      docUrl: known?.docUrl ?? item.url,
      docLabel: known?.docLabel ?? `${item.name} Developer Settings`,
      primaryLabel: 'Personal Access Token / API Key',
      primaryPlaceholder: 'e.g. token_... or Bearer key',
      primaryHelp: known?.help ?? 'Generate an API access token with required project or account permissions.',
      hasSecondary: false,
    }
  }

  // Default for all other categories (Communication, Productivity, Business, Data, Design, Search, Finance)
  return {
    docUrl: known?.docUrl ?? item.url,
    docLabel: known?.docLabel ?? `${item.name} Official Documentation`,
    primaryLabel: 'API Key / Access Token',
    primaryPlaceholder: 'e.g. sk_... or Bearer token',
    primaryHelp: known?.help ?? `Obtain an API key or access token from the ${item.name} developer portal or settings page.`,
    hasSecondary: true,
    secondaryLabel: 'Base URL / Endpoint (Optional)',
    secondaryPlaceholder: 'e.g. https://api.service.com (leave blank for default)',
    secondaryHelp: 'Specify a custom proxy or private enterprise endpoint if applicable.',
  }
}

/**
 * Loads all saved platform credentials from localStorage.
 * @returns dictionary mapping platformId to credential record.
 */
export function loadPlatformCredentials(): Record<string, PlatformCredentialRecord> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = localStorage.getItem(PLATFORM_CREDENTIALS_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, PlatformCredentialRecord>
      }
    }
  } catch {
    // Return empty on corrupt or unavailable storage
  }
  return {}
}

/**
 * Saves or updates credentials for a platform in localStorage.
 * @param platformId - platform identifier.
 * @param credential - credentials to store.
 */
export function savePlatformCredential(
  platformId: string,
  credential: { apiKey: string; secondaryKey?: string | undefined },
): void {
  if (typeof window === 'undefined') return
  try {
    const existing = loadPlatformCredentials()
    existing[platformId] = {
      apiKey: credential.apiKey.trim(),
      ...(credential.secondaryKey?.trim() ? { secondaryKey: credential.secondaryKey.trim() } : {}),
      connectedAt: Date.now(),
    }
    localStorage.setItem(PLATFORM_CREDENTIALS_STORAGE_KEY, JSON.stringify(existing))
  } catch {
    // Fail safe on quota or permission errors
  }
}

/**
 * Removes saved credentials for a platform from localStorage.
 * @param platformId - platform identifier.
 */
export function removePlatformCredential(platformId: string): void {
  if (typeof window === 'undefined') return
  try {
    const existing = loadPlatformCredentials()
    const { [platformId]: _, ...remaining } = existing
    localStorage.setItem(PLATFORM_CREDENTIALS_STORAGE_KEY, JSON.stringify(remaining))
  } catch {
    // Fail safe
  }
}
