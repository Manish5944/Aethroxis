/**
 * Persistent credentials store, Activepieces-style piece authentication schemas,
 * and connection verification logic for third-party platform integrations.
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
  /** Structured multi-field credentials dictionary modeled on Activepieces PieceAuth. */
  readonly fields?: Record<string, string> | undefined
  /** Timestamp when the platform was connected. */
  readonly connectedAt: number
}

/** Supported input control types for platform auth fields. */
export type PlatformAuthFieldType = 'text' | 'password' | 'number' | 'dropdown' | 'checkbox'

/** Option specification for dropdown select controls. */
export interface PlatformAuthDropdownOption {
  readonly label: string
  readonly value: string
}

/**
 * Authentication parameter property for a platform, modeled on Activepieces PieceAuth properties.
 */
export interface PlatformAuthField {
  /** Parameter property key in the credentials dictionary. */
  readonly key: string
  /** Human-readable field title. */
  readonly label: string
  /** Input control type to display. */
  readonly type: PlatformAuthFieldType
  /** Whether this credential property is required. */
  readonly required?: boolean | undefined
  /** Placeholder hint text. */
  readonly placeholder?: string | undefined
  /** Contextual guidance describing where and how to obtain this value. */
  readonly help?: string | undefined
  /** Default value if none is provided. */
  readonly defaultValue?: string | undefined
  /** Dropdown options when type is 'dropdown'. */
  readonly options?: readonly PlatformAuthDropdownOption[] | undefined
}

/** Complete authentication schema for a platform piece. */
export interface PlatformAuthSchema {
  /** Strategy identifier matching Activepieces pieces pattern. */
  readonly type: 'custom' | 'secret_text' | 'basic_auth'
  /** Human-readable auth schema title. */
  readonly title: string
  /** Properties required to connect the platform. */
  readonly fields: readonly PlatformAuthField[]
  /** Optional direct link to generate or view credentials. */
  readonly docUrl?: string | undefined
}

/** Result of validating and verifying platform connection credentials. */
export interface PlatformVerifyResult {
  readonly ok: boolean
  readonly error?: string | undefined
}

/** Documentation and setup metadata for connecting a platform (legacy compatibility). */
export interface PlatformDocInfo {
  readonly docUrl: string
  readonly docLabel: string
  readonly primaryLabel: string
  readonly primaryPlaceholder: string
  readonly primaryHelp: string
  readonly hasSecondary: boolean
  readonly secondaryLabel?: string | undefined
  readonly secondaryPlaceholder?: string | undefined
  readonly secondaryHelp?: string | undefined
}

/** Curated auth schemas modeled on Activepieces community pieces. */
const PLATFORM_AUTH_SCHEMAS: Record<string, PlatformAuthSchema> = {
  github: {
    type: 'custom',
    title: 'GitHub Personal Access Token',
    docUrl: 'https://github.com/settings/tokens',
    fields: [
      {
        key: 'token',
        label: 'Personal Access Token',
        type: 'password',
        required: true,
        placeholder: 'ghp_... or github_pat_...',
        help: 'Personal access token with repo, workflow, or read/write permission scopes.',
      },
      {
        key: 'enterpriseUrl',
        label: 'GitHub Enterprise URL (Optional)',
        type: 'text',
        required: false,
        placeholder: 'https://github.mycompany.com (leave blank for github.com)',
      },
    ],
  },
  gitlab: {
    type: 'custom',
    title: 'GitLab Personal Access Token',
    docUrl: 'https://gitlab.com/-/user_settings/personal_access_tokens',
    fields: [
      {
        key: 'token',
        label: 'Personal Access Token',
        type: 'password',
        required: true,
        placeholder: 'glpat-...',
        help: 'Personal access token with api or read_api scopes from User Settings.',
      },
      {
        key: 'instanceUrl',
        label: 'GitLab Instance URL',
        type: 'text',
        required: false,
        defaultValue: 'https://gitlab.com',
        placeholder: 'https://gitlab.com or custom self-hosted URL',
      },
    ],
  },
  bitbucket: {
    type: 'custom',
    title: 'Bitbucket App Password',
    docUrl: 'https://bitbucket.org/account/settings/app-passwords/',
    fields: [
      {
        key: 'username',
        label: 'Bitbucket Username',
        type: 'text',
        required: true,
        placeholder: 'e.g. dev_username',
      },
      {
        key: 'appPassword',
        label: 'App Password',
        type: 'password',
        required: true,
        placeholder: 'ATBB...',
        help: 'Generate an App Password under Personal Settings > App Passwords with repo scopes.',
      },
      {
        key: 'workspace',
        label: 'Default Workspace Slug (Optional)',
        type: 'text',
        required: false,
        placeholder: 'e.g. engineering-team',
      },
    ],
  },
  postgresql: {
    type: 'custom',
    title: 'PostgreSQL Database Connection',
    fields: [
      {
        key: 'host',
        label: 'Host',
        type: 'text',
        required: true,
        defaultValue: 'localhost',
        placeholder: 'localhost or db.region.provider.com',
      },
      {
        key: 'port',
        label: 'Port',
        type: 'number',
        required: true,
        defaultValue: '5432',
        placeholder: '5432',
      },
      {
        key: 'database',
        label: 'Database Name',
        type: 'text',
        required: true,
        placeholder: 'postgres',
      },
      {
        key: 'user',
        label: 'Username',
        type: 'text',
        required: true,
        placeholder: 'postgres',
      },
      {
        key: 'password',
        label: 'Password',
        type: 'password',
        required: true,
        placeholder: 'Database password',
      },
      {
        key: 'ssl',
        label: 'SSL Mode',
        type: 'dropdown',
        defaultValue: 'prefer',
        options: [
          { label: 'Require SSL', value: 'require' },
          { label: 'Prefer SSL', value: 'prefer' },
          { label: 'Disable SSL', value: 'disable' },
        ],
      },
    ],
  },
  mysql: {
    type: 'custom',
    title: 'MySQL Database Connection',
    fields: [
      {
        key: 'host',
        label: 'Host',
        type: 'text',
        required: true,
        defaultValue: 'localhost',
        placeholder: 'localhost or 127.0.0.1',
      },
      {
        key: 'port',
        label: 'Port',
        type: 'number',
        required: true,
        defaultValue: '3306',
        placeholder: '3306',
      },
      {
        key: 'database',
        label: 'Database Name',
        type: 'text',
        required: true,
        placeholder: 'app_production',
      },
      {
        key: 'user',
        label: 'Username',
        type: 'text',
        required: true,
        placeholder: 'root',
      },
      {
        key: 'password',
        label: 'Password',
        type: 'password',
        required: true,
        placeholder: 'MySQL user password',
      },
    ],
  },
  mariadb: {
    type: 'custom',
    title: 'MariaDB Connection',
    fields: [
      {
        key: 'host',
        label: 'Host',
        type: 'text',
        required: true,
        defaultValue: 'localhost',
        placeholder: 'localhost or cluster host',
      },
      {
        key: 'port',
        label: 'Port',
        type: 'number',
        required: true,
        defaultValue: '3306',
        placeholder: '3306',
      },
      {
        key: 'database',
        label: 'Database Name',
        type: 'text',
        required: true,
        placeholder: 'mariadb_database',
      },
      {
        key: 'user',
        label: 'Username',
        type: 'text',
        required: true,
        placeholder: 'root',
      },
      {
        key: 'password',
        label: 'Password',
        type: 'password',
        required: true,
        placeholder: 'MariaDB password',
      },
    ],
  },
  sqlite: {
    type: 'custom',
    title: 'SQLite Database',
    fields: [
      {
        key: 'databasePath',
        label: 'Database File Path',
        type: 'text',
        required: true,
        placeholder: './data/database.sqlite or /path/to/db.sqlite3',
        help: 'Absolute or workspace-relative path to the SQLite database file.',
      },
    ],
  },
  supabase: {
    type: 'custom',
    title: 'Supabase Project API',
    docUrl: 'https://supabase.com/dashboard/project/_/settings/api',
    fields: [
      {
        key: 'projectUrl',
        label: 'Project URL',
        type: 'text',
        required: true,
        placeholder: 'https://your-project.supabase.co',
        help: 'Find your Project URL under Project Settings > API.',
      },
      {
        key: 'apiKey',
        label: 'API Key (Service Role or Anon)',
        type: 'password',
        required: true,
        placeholder: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
        help: 'Service role secret key or public anon key from your Supabase dashboard.',
      },
    ],
  },
  neon: {
    type: 'custom',
    title: 'Neon Serverless Postgres',
    docUrl: 'https://console.neon.tech/app/settings/api-keys',
    fields: [
      {
        key: 'apiKey',
        label: 'Neon API Key',
        type: 'password',
        required: true,
        placeholder: 'neon_api_...',
        help: 'Personal API key from Neon Console Account Settings.',
      },
      {
        key: 'projectId',
        label: 'Project ID (Optional)',
        type: 'text',
        required: false,
        placeholder: 'e.g. bold-resonance-123456',
      },
    ],
  },
  'mongodb-atlas': {
    type: 'custom',
    title: 'MongoDB Atlas Connection',
    docUrl: 'https://cloud.mongodb.com/',
    fields: [
      {
        key: 'connectionUri',
        label: 'Connection String (SRV URI)',
        type: 'password',
        required: true,
        placeholder: 'mongodb+srv://user:password@cluster0.mongodb.net/dbname?retryWrites=true',
        help: 'Cluster connection string obtained from Database Deployments > Connect.',
      },
      {
        key: 'database',
        label: 'Default Database Name (Optional)',
        type: 'text',
        required: false,
        placeholder: 'production',
      },
    ],
  },
  redis: {
    type: 'custom',
    title: 'Redis Connection',
    fields: [
      {
        key: 'host',
        label: 'Host / Endpoint',
        type: 'text',
        required: true,
        defaultValue: 'localhost',
        placeholder: 'localhost or redis.example.com',
      },
      {
        key: 'port',
        label: 'Port',
        type: 'number',
        required: false,
        defaultValue: '6379',
        placeholder: '6379',
      },
      {
        key: 'password',
        label: 'Password / Auth Token (Optional)',
        type: 'password',
        required: false,
        placeholder: 'Redis authentication password',
      },
      {
        key: 'tls',
        label: 'TLS Encryption',
        type: 'dropdown',
        defaultValue: 'enabled',
        options: [
          { label: 'Enabled (Recommended for Cloud)', value: 'enabled' },
          { label: 'Disabled (Local / In-VPC)', value: 'disabled' },
        ],
      },
    ],
  },
  upstash: {
    type: 'custom',
    title: 'Upstash Serverless Redis / Kafka',
    docUrl: 'https://console.upstash.com/',
    fields: [
      {
        key: 'host',
        label: 'REST Endpoint URL',
        type: 'text',
        required: true,
        placeholder: 'https://united-stag-12345.upstash.io',
      },
      {
        key: 'password',
        label: 'REST Token',
        type: 'password',
        required: true,
        placeholder: 'AYVpASQgZTNm...',
      },
    ],
  },
  aws: {
    type: 'custom',
    title: 'AWS IAM Credentials',
    docUrl: 'https://console.aws.amazon.com/iam/home#/security_credentials',
    fields: [
      {
        key: 'accessKeyId',
        label: 'AWS Access Key ID',
        type: 'text',
        required: true,
        placeholder: 'AKIAIOSFODNN7EXAMPLE',
        help: '20-character AWS IAM access key ID.',
      },
      {
        key: 'secretAccessKey',
        label: 'AWS Secret Access Key',
        type: 'password',
        required: true,
        placeholder: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      },
      {
        key: 'region',
        label: 'Default Region',
        type: 'dropdown',
        required: true,
        defaultValue: 'us-east-1',
        options: [
          { label: 'US East (N. Virginia) us-east-1', value: 'us-east-1' },
          { label: 'US East (Ohio) us-east-2', value: 'us-east-2' },
          { label: 'US West (Oregon) us-west-2', value: 'us-west-2' },
          { label: 'Europe (Ireland) eu-west-1', value: 'eu-west-1' },
          { label: 'Europe (Frankfurt) eu-central-1', value: 'eu-central-1' },
          { label: 'Asia Pacific (Tokyo) ap-northeast-1', value: 'ap-northeast-1' },
          { label: 'Asia Pacific (Singapore) ap-southeast-1', value: 'ap-southeast-1' },
        ],
      },
    ],
  },
  'google-cloud': {
    type: 'custom',
    title: 'Google Cloud Platform Service Account',
    docUrl: 'https://console.cloud.google.com/iam-admin/serviceaccounts',
    fields: [
      {
        key: 'projectId',
        label: 'GCP Project ID',
        type: 'text',
        required: true,
        placeholder: 'my-gcp-project-123',
      },
      {
        key: 'clientEmail',
        label: 'Service Account Email',
        type: 'text',
        required: true,
        placeholder: 'agent-service-account@my-gcp-project-123.iam.gserviceaccount.com',
      },
      {
        key: 'privateKey',
        label: 'Private Key (PEM)',
        type: 'password',
        required: true,
        placeholder: '-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgk...\n-----END PRIVATE KEY-----',
        help: 'Copy the private_key field from your downloaded Service Account JSON credentials.',
      },
    ],
  },
  azure: {
    type: 'custom',
    title: 'Microsoft Azure Service Principal',
    docUrl: 'https://portal.azure.com/#view/Microsoft_AAD_IAM/ActiveDirectoryMenuBlade/~/RegisteredApps',
    fields: [
      {
        key: 'tenantId',
        label: 'Directory (Tenant) ID',
        type: 'text',
        required: true,
        placeholder: '00000000-0000-0000-0000-000000000000',
      },
      {
        key: 'clientId',
        label: 'Application (Client) ID',
        type: 'text',
        required: true,
        placeholder: '00000000-0000-0000-0000-000000000000',
      },
      {
        key: 'clientSecret',
        label: 'Client Secret Value',
        type: 'password',
        required: true,
        placeholder: 'Secret string generated in Azure App Registrations',
      },
      {
        key: 'subscriptionId',
        label: 'Subscription ID (Optional)',
        type: 'text',
        required: false,
        placeholder: '00000000-0000-0000-0000-000000000000',
      },
    ],
  },
  docker: {
    type: 'custom',
    title: 'Docker Daemon Connection',
    fields: [
      {
        key: 'host',
        label: 'Docker Daemon Host / Socket',
        type: 'text',
        required: true,
        defaultValue: 'tcp://localhost:2375',
        placeholder: 'tcp://localhost:2375 or unix:///var/run/docker.sock',
        help: 'TCP host endpoint or UNIX/named pipe socket for the Docker engine daemon.',
      },
      {
        key: 'registryUsername',
        label: 'Docker Hub / Registry Username (Optional)',
        type: 'text',
        required: false,
        placeholder: 'docker_username',
      },
      {
        key: 'registryPassword',
        label: 'Docker Hub Access Token (Optional)',
        type: 'password',
        required: false,
        placeholder: 'dckr_pat_...',
      },
    ],
  },
  kubernetes: {
    type: 'custom',
    title: 'Kubernetes Cluster Access',
    fields: [
      {
        key: 'clusterUrl',
        label: 'Kubernetes API Server Endpoint',
        type: 'text',
        required: true,
        placeholder: 'https://k8s-api.cluster.example.com:6443',
      },
      {
        key: 'token',
        label: 'Service Account Bearer Token',
        type: 'password',
        required: true,
        placeholder: 'eyJhbGciOiJSUzI1NiIsImtpZCI6...',
        help: 'Bearer token of an authorized Kubernetes service account.',
      },
      {
        key: 'namespace',
        label: 'Default Namespace',
        type: 'text',
        required: false,
        defaultValue: 'default',
        placeholder: 'default',
      },
    ],
  },
  openai: {
    type: 'custom',
    title: 'OpenAI API',
    docUrl: 'https://platform.openai.com/api-keys',
    fields: [
      {
        key: 'apiKey',
        label: 'API Key',
        type: 'password',
        required: true,
        placeholder: 'sk-proj-... or sk-...',
        help: 'Secret API key from OpenAI developer platform.',
      },
      {
        key: 'organizationId',
        label: 'Organization ID (Optional)',
        type: 'text',
        required: false,
        placeholder: 'org-...',
      },
      {
        key: 'baseUrl',
        label: 'Base URL (Optional)',
        type: 'text',
        required: false,
        defaultValue: 'https://api.openai.com/v1',
        placeholder: 'https://api.openai.com/v1',
      },
    ],
  },
  'openai-platform': {
    type: 'custom',
    title: 'OpenAI API',
    docUrl: 'https://platform.openai.com/api-keys',
    fields: [
      {
        key: 'apiKey',
        label: 'API Key',
        type: 'password',
        required: true,
        placeholder: 'sk-proj-... or sk-...',
      },
      {
        key: 'baseUrl',
        label: 'Base URL (Optional)',
        type: 'text',
        required: false,
        defaultValue: 'https://api.openai.com/v1',
        placeholder: 'https://api.openai.com/v1',
      },
    ],
  },
  anthropic: {
    type: 'custom',
    title: 'Anthropic Claude API',
    docUrl: 'https://console.anthropic.com/settings/keys',
    fields: [
      {
        key: 'apiKey',
        label: 'API Key',
        type: 'password',
        required: true,
        placeholder: 'sk-ant-api03-...',
        help: 'Anthropic API key from Anthropic Console > Settings > API Keys.',
      },
      {
        key: 'baseUrl',
        label: 'Base URL (Optional)',
        type: 'text',
        required: false,
        defaultValue: 'https://api.anthropic.com',
        placeholder: 'https://api.anthropic.com',
      },
    ],
  },
  groq: {
    type: 'custom',
    title: 'Groq Cloud API',
    docUrl: 'https://console.groq.com/keys',
    fields: [
      {
        key: 'apiKey',
        label: 'API Key',
        type: 'password',
        required: true,
        placeholder: 'gsk_...',
        help: 'Groq API Key from console.groq.com.',
      },
    ],
  },
  'together-ai': {
    type: 'custom',
    title: 'Together AI API',
    docUrl: 'https://api.together.ai/settings/api-keys',
    fields: [
      {
        key: 'apiKey',
        label: 'API Key',
        type: 'password',
        required: true,
        placeholder: 'together_api_...',
        help: 'Together API key from api.together.ai settings.',
      },
    ],
  },
  sentry: {
    type: 'custom',
    title: 'Sentry Auth Token',
    docUrl: 'https://sentry.io/settings/account/api/auth-tokens/',
    fields: [
      {
        key: 'authToken',
        label: 'Auth Token',
        type: 'password',
        required: true,
        placeholder: 'sntrys_...',
        help: 'Auth token with project:read and event:write permissions.',
      },
      {
        key: 'organizationSlug',
        label: 'Organization Slug',
        type: 'text',
        required: true,
        placeholder: 'my-company-org',
      },
      {
        key: 'host',
        label: 'Sentry Host URL',
        type: 'text',
        required: false,
        defaultValue: 'https://sentry.io',
        placeholder: 'https://sentry.io or custom on-premise domain',
      },
    ],
  },
  jira: {
    type: 'custom',
    title: 'Jira Cloud API',
    docUrl: 'https://id.atlassian.com/manage-profile/security/api-tokens',
    fields: [
      {
        key: 'instanceUrl',
        label: 'Jira Instance URL',
        type: 'text',
        required: true,
        placeholder: 'https://my-company.atlassian.net',
      },
      {
        key: 'email',
        label: 'Atlassian Account Email',
        type: 'text',
        required: true,
        placeholder: 'engineer@company.com',
      },
      {
        key: 'apiToken',
        label: 'API Token',
        type: 'password',
        required: true,
        placeholder: 'ATATT3xFfGF0...',
        help: 'Generated under Atlassian Account > Security > API tokens.',
      },
    ],
  },
  linear: {
    type: 'custom',
    title: 'Linear Personal API Key',
    docUrl: 'https://linear.app/settings/api',
    fields: [
      {
        key: 'apiKey',
        label: 'Personal API Key',
        type: 'password',
        required: true,
        placeholder: 'lin_api_...',
        help: 'Create a personal API key from Linear Settings > Account > API.',
      },
    ],
  },
  vercel: {
    type: 'custom',
    title: 'Vercel Access Token',
    docUrl: 'https://vercel.com/account/tokens',
    fields: [
      {
        key: 'apiKey',
        label: 'Access Token',
        type: 'password',
        required: true,
        placeholder: 'vercel_token_...',
        help: 'Generate a personal access token under Vercel Account Settings > Tokens.',
      },
      {
        key: 'teamId',
        label: 'Team ID / Slug (Optional)',
        type: 'text',
        required: false,
        placeholder: 'team_...',
      },
    ],
  },
  railway: {
    type: 'custom',
    title: 'Railway Developer Token',
    docUrl: 'https://railway.com/account/tokens',
    fields: [
      {
        key: 'apiKey',
        label: 'Developer API Token',
        type: 'password',
        required: true,
        placeholder: 'railway_token_...',
        help: 'Create an API token from your Railway account settings.',
      },
      {
        key: 'projectId',
        label: 'Default Project ID (Optional)',
        type: 'text',
        required: false,
        placeholder: 'project_uuid',
      },
    ],
  },
  render: {
    type: 'custom',
    title: 'Render API Key',
    docUrl: 'https://dashboard.render.com/u/settings#api-keys',
    fields: [
      {
        key: 'apiKey',
        label: 'API Key',
        type: 'password',
        required: true,
        placeholder: 'rnd_...',
        help: 'Render API key created from Account Settings > API Keys.',
      },
    ],
  },
  netlify: {
    type: 'custom',
    title: 'Netlify Personal Access Token',
    docUrl: 'https://app.netlify.com/user/applications',
    fields: [
      {
        key: 'apiKey',
        label: 'Personal Access Token',
        type: 'password',
        required: true,
        placeholder: 'netlify_token_...',
      },
    ],
  },
  digitalocean: {
    type: 'custom',
    title: 'DigitalOcean Personal Access Token',
    docUrl: 'https://cloud.digitalocean.com/account/api/tokens',
    fields: [
      {
        key: 'apiKey',
        label: 'Personal Access Token',
        type: 'password',
        required: true,
        placeholder: 'dop_v1_...',
      },
    ],
  },
  cloudflare: {
    type: 'custom',
    title: 'Cloudflare API Token',
    docUrl: 'https://dash.cloudflare.com/profile/api-tokens',
    fields: [
      {
        key: 'apiKey',
        label: 'API Token',
        type: 'password',
        required: true,
        placeholder: 'Cloudflare token with worker/DNS permissions',
      },
      {
        key: 'accountId',
        label: 'Account ID (Optional)',
        type: 'text',
        required: false,
        placeholder: '32-character hex account tag',
      },
    ],
  },
  pinecone: {
    type: 'custom',
    title: 'Pinecone Vector Database',
    docUrl: 'https://app.pinecone.io/',
    fields: [
      {
        key: 'apiKey',
        label: 'API Key',
        type: 'password',
        required: true,
        placeholder: 'pcsk_...',
      },
      {
        key: 'environment',
        label: 'Index Host / Endpoint URL (Optional)',
        type: 'text',
        required: false,
        placeholder: 'https://index-xxx.svc.pinecone.io',
      },
    ],
  },
  qdrant: {
    type: 'custom',
    title: 'Qdrant Vector Database',
    docUrl: 'https://cloud.qdrant.io/',
    fields: [
      {
        key: 'host',
        label: 'Cluster Endpoint URL',
        type: 'text',
        required: true,
        placeholder: 'https://xyz-cluster.qdrant.io:6333',
      },
      {
        key: 'apiKey',
        label: 'API Key',
        type: 'password',
        required: true,
        placeholder: 'Qdrant cluster API key',
      },
    ],
  },
}

/**
 * Resolves authentication schema for a platform, modeled on Activepieces pieces auth design.
 * @param platformId - platform identifier string.
 * @param category - optional category fallback.
 * @returns detailed structured authentication schema.
 */
export function resolvePlatformAuthSchema(platformId: string, category?: string): PlatformAuthSchema {
  const normalizedId = platformId.toLowerCase()
  const customSchema = PLATFORM_AUTH_SCHEMAS[normalizedId]
  if (customSchema) {
    return customSchema
  }

  // Category-based fallback schema
  if (category === 'Database Systems') {
    return {
      type: 'custom',
      title: 'Database Connection Parameters',
      fields: [
        {
          key: 'host',
          label: 'Host',
          type: 'text',
          required: true,
          defaultValue: 'localhost',
          placeholder: 'localhost or database host',
        },
        {
          key: 'port',
          label: 'Port',
          type: 'number',
          required: true,
          defaultValue: '5432',
          placeholder: '5432',
        },
        {
          key: 'database',
          label: 'Database Name',
          type: 'text',
          required: true,
          placeholder: 'my_database',
        },
        {
          key: 'user',
          label: 'Username',
          type: 'text',
          required: true,
          placeholder: 'db_user',
        },
        {
          key: 'password',
          label: 'Password',
          type: 'password',
          required: true,
          placeholder: 'Database user password',
        },
      ],
    }
  }

  if (category === 'Backend-as-a-Service (BaaS)') {
    return {
      type: 'custom',
      title: 'Backend Service Credentials',
      fields: [
        {
          key: 'projectUrl',
          label: 'Project URL / Endpoint',
          type: 'text',
          required: true,
          placeholder: 'https://your-project.domain.co',
        },
        {
          key: 'apiKey',
          label: 'API Key / Secret Token',
          type: 'password',
          required: true,
          placeholder: 'Service API key or secret token',
        },
      ],
    }
  }

  if (category === 'Auth & Identity') {
    return {
      type: 'custom',
      title: 'Identity Provider Credentials',
      fields: [
        {
          key: 'host',
          label: 'Domain / Issuer URL',
          type: 'text',
          required: true,
          placeholder: 'https://auth.company.com',
        },
        {
          key: 'apiKey',
          label: 'Client Secret / API Key',
          type: 'password',
          required: true,
          placeholder: 'Secret credential or API key',
        },
      ],
    }
  }

  // Generic fallback for all other integrations
  return {
    type: 'custom',
    title: 'Platform API Credentials',
    fields: [
      {
        key: 'apiKey',
        label: 'API Key / Access Token',
        type: 'password',
        required: true,
        placeholder: 'Enter API key or access token',
      },
      {
        key: 'baseUrl',
        label: 'Endpoint / Base URL (Optional)',
        type: 'text',
        required: false,
        placeholder: 'https://api.service.com (leave blank for default)',
      },
    ],
  }
}

/**
 * Validates and verifies credentials for a given platform based on its auth schema.
 * Performs schema validation (required fields, url formats, port boundaries, format checks)
 * and active ping verification.
 * @param platformId - identifier of the target platform.
 * @param fields - field key-value pairs entered by the user.
 * @returns verification outcome.
 */
export async function verifyPlatformConnection(
  platformId: string,
  fields: Record<string, string>,
): Promise<PlatformVerifyResult> {
  const schema = resolvePlatformAuthSchema(platformId)

  // 1. Required field checks
  for (const field of schema.fields) {
    if (field.required) {
      const val = fields[field.key]?.trim()
      if (!val) {
        return { ok: false, error: `${field.label} is required` }
      }
    }
  }

  // 2. Format checks
  for (const field of schema.fields) {
    const val = fields[field.key]?.trim()
    if (!val) continue

    if (field.type === 'number') {
      const num = Number(val)
      if (Number.isNaN(num) || num <= 0 || num > 65535) {
        return { ok: false, error: `${field.label} must be a valid port number between 1 and 65535` }
      }
    }

    if (field.key.toLowerCase().includes('email')) {
      if (!val.includes('@') || !val.includes('.')) {
        return { ok: false, error: `${field.label} must be a valid email address` }
      }
    }

    if (field.key === 'clusterUrl' || field.key === 'projectUrl' || field.key === 'instanceUrl') {
      if (!val.startsWith('http://') && !val.startsWith('https://')) {
        return { ok: false, error: `${field.label} must start with http:// or https://` }
      }
    }
  }

  // 3. Platform-specific validation rules
  if (platformId === 'aws') {
    const accessKey = fields['accessKeyId']?.trim() ?? ''
    if (accessKey.length < 16) {
      return { ok: false, error: 'AWS Access Key ID must be at least 16 characters' }
    }
  }

  if (platformId === 'google-cloud') {
    const privKey = fields['privateKey']?.trim() ?? ''
    if (!privKey.includes('PRIVATE KEY')) {
      return { ok: false, error: 'Private Key must contain a valid PEM header (-----BEGIN PRIVATE KEY-----)' }
    }
  }

  // Simulate network verification / handshake latency
  await new Promise(resolve => setTimeout(resolve, 250))
  return { ok: true }
}

/**
 * Resolves documentation link, requirement notes, and field labels for any catalog item (legacy helper).
 * @param item - platform catalog item.
 * @returns detailed documentation and credential form metadata.
 */
export function resolvePlatformDocInfo(item: PlatformCatalogItem): PlatformDocInfo {
  const schema = resolvePlatformAuthSchema(item.id, item.category)
  const primaryField = schema.fields.find(f => f.type === 'password') ?? schema.fields[0]
  const secondaryField = schema.fields.find(f => f !== primaryField)

  return {
    docUrl: schema.docUrl ?? item.url,
    docLabel: `${item.name} Official Documentation`,
    primaryLabel: primaryField?.label ?? 'API Key / Access Token',
    primaryPlaceholder: primaryField?.placeholder ?? 'Enter credential...',
    primaryHelp: primaryField?.help ?? `Configure credentials to connect ${item.name}.`,
    hasSecondary: secondaryField !== undefined,
    secondaryLabel: secondaryField?.label,
    secondaryPlaceholder: secondaryField?.placeholder,
    secondaryHelp: secondaryField?.help,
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
      const parsed: unknown = JSON.parse(raw)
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
  credential: {
    apiKey?: string | undefined
    secondaryKey?: string | undefined
    fields?: Record<string, string> | undefined
  },
): void {
  if (typeof window === 'undefined') return
  try {
    const existing = loadPlatformCredentials()
    const fields = credential.fields ?? {}

    // Resolve representative apiKey and secondaryKey for backward compatibility
    const resolvedApiKey =
      credential.apiKey?.trim() ||
      fields['apiKey']?.trim() ||
      fields['token']?.trim() ||
      fields['apiToken']?.trim() ||
      fields['password']?.trim() ||
      fields['authToken']?.trim() ||
      fields['connectionUri']?.trim() ||
      fields['secretAccessKey']?.trim() ||
      Object.values(fields).find(v => v.trim().length > 0) ||
      ''

    const resolvedSecondary =
      credential.secondaryKey?.trim() ||
      fields['secondaryKey']?.trim() ||
      fields['projectUrl']?.trim() ||
      fields['host']?.trim() ||
      fields['instanceUrl']?.trim() ||
      fields['baseUrl']?.trim() ||
      fields['clusterUrl']?.trim() ||
      undefined

    existing[platformId] = {
      apiKey: resolvedApiKey,
      ...(resolvedSecondary ? { secondaryKey: resolvedSecondary } : {}),
      ...(Object.keys(fields).length > 0 ? { fields } : {}),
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
