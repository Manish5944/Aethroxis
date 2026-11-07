// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  loadPlatformCredentials,
  PLATFORM_CREDENTIALS_STORAGE_KEY,
  removePlatformCredential,
  resolvePlatformAuthSchema,
  resolvePlatformDocInfo,
  savePlatformCredential,
  verifyPlatformConnection,
} from '../src/client/platform-credentials-store.ts'
import { resolvePlatformStarterPrompt, type PlatformCatalogItem } from '../src/client/platforms-catalog.ts'

describe('Platform Credentials Store and Activepieces-Style Authentication', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('resolves authentic multi-field authentication schemas modeled on Activepieces', () => {
    const ghSchema = resolvePlatformAuthSchema('github')
    expect(ghSchema.title).toBe('GitHub Personal Access Token')
    expect(ghSchema.fields).toHaveLength(2)
    expect(ghSchema.fields[0]?.key).toBe('token')
    expect(ghSchema.fields[0]?.required).toBe(true)
    expect(ghSchema.fields[0]?.type).toBe('password')

    const pgSchema = resolvePlatformAuthSchema('postgresql')
    expect(pgSchema.title).toBe('PostgreSQL Database Connection')
    const keys = pgSchema.fields.map(f => f.key)
    expect(keys).toEqual(['host', 'port', 'database', 'user', 'password', 'ssl'])

    const awsSchema = resolvePlatformAuthSchema('aws')
    expect(awsSchema.title).toBe('AWS IAM Credentials')
    expect(awsSchema.fields.map(f => f.key)).toEqual(['accessKeyId', 'secretAccessKey', 'region'])

    const dockerSchema = resolvePlatformAuthSchema('docker')
    expect(dockerSchema.title).toBe('Docker Daemon Connection')
    expect(dockerSchema.fields[0]?.key).toBe('host')

    const k8sSchema = resolvePlatformAuthSchema('kubernetes')
    expect(k8sSchema.title).toBe('Kubernetes Cluster Access')
    expect(k8sSchema.fields.find(f => f.key === 'token')?.required).toBe(true)
  })

  it('validates and verifies credentials with schema checking and simulation', async () => {
    // Missing required field
    const invalidResult = await verifyPlatformConnection('postgresql', {
      host: 'localhost',
      port: '5432',
      // missing database, user, password
    })
    expect(invalidResult.ok).toBe(false)
    expect(invalidResult.error).toContain('is required')

    // Invalid port
    const badPortResult = await verifyPlatformConnection('postgresql', {
      host: 'localhost',
      port: '999999',
      database: 'test',
      user: 'admin',
      password: 'secret_password',
    })
    expect(badPortResult.ok).toBe(false)
    expect(badPortResult.error).toContain('valid port number')

    // Valid postgres credentials
    const validResult = await verifyPlatformConnection('postgresql', {
      host: 'localhost',
      port: '5432',
      database: 'app_production',
      user: 'postgres',
      password: 'mypassword123',
    })
    expect(validResult.ok).toBe(true)
    expect(validResult.error).toBeUndefined()
  })

  it('resolves curated documentation links and instructions for known platforms', () => {
    const githubItem: PlatformCatalogItem = {
      id: 'github',
      name: 'GitHub',
      category: 'Developer Tools & Coding',
      url: 'https://github.com',
      description: 'Code and PRs',
      iconUri: 'data:image/svg+xml;utf8,<svg/>',
    }
    const info = resolvePlatformDocInfo(githubItem)
    expect(info.docUrl).toBe('https://github.com/settings/tokens')
    expect(info.docLabel).toBe('GitHub Official Documentation')
    expect(info.primaryLabel).toBe('Personal Access Token')
    expect(info.hasSecondary).toBe(true)
  })

  it('saves, retrieves, and deletes structured multi-field platform credentials in localStorage', () => {
    expect(loadPlatformCredentials()).toEqual({})

    savePlatformCredential('postgresql', {
      fields: {
        host: 'db.production.internal',
        port: '5432',
        database: 'main',
        user: 'service',
        password: 'secure_password_abc',
        ssl: 'require',
      },
    })

    const loaded1 = loadPlatformCredentials()
    expect(loaded1['postgresql']?.fields?.['host']).toBe('db.production.internal')
    expect(loaded1['postgresql']?.fields?.['database']).toBe('main')
    expect(loaded1['postgresql']?.fields?.['user']).toBe('service')
    expect(loaded1['postgresql']?.apiKey).toBe('secure_password_abc')
    expect(typeof loaded1['postgresql']?.connectedAt).toBe('number')

    savePlatformCredential('supabase', {
      apiKey: 'eyJhbGciOi...',
      secondaryKey: 'https://project.supabase.co',
    })

    const loaded2 = loadPlatformCredentials()
    expect(loaded2['supabase']?.apiKey).toBe('eyJhbGciOi...')
    expect(loaded2['supabase']?.secondaryKey).toBe('https://project.supabase.co')

    removePlatformCredential('postgresql')
    const loaded3 = loadPlatformCredentials()
    expect(loaded3['postgresql']).toBeUndefined()
    expect(loaded3['supabase']?.apiKey).toBe('eyJhbGciOi...')
  })

  it('handles corrupted localStorage data without throwing', () => {
    localStorage.setItem(PLATFORM_CREDENTIALS_STORAGE_KEY, 'invalid-json-content{')
    expect(loadPlatformCredentials()).toEqual({})
  })

  it('resolves tailored starter prompts for platforms and fallbacks', () => {
    const dockerItem: PlatformCatalogItem = {
      id: 'docker',
      name: 'Docker',
      category: 'Hosting & Infrastructure',
      url: 'https://www.docker.com',
      description: 'Containerization',
      iconUri: 'data:image/svg+xml;utf8,<svg/>',
    }
    expect(resolvePlatformStarterPrompt(dockerItem)).toBe(
      'Inspect local running containers, check Dockerfile configuration, and optimize image builds',
    )

    const k8sItem: PlatformCatalogItem = {
      id: 'kubernetes',
      name: 'Kubernetes',
      category: 'Hosting & Infrastructure',
      url: 'https://kubernetes.io',
      description: 'Cluster orchestration',
      iconUri: 'data:image/svg+xml;utf8,<svg/>',
    }
    expect(resolvePlatformStarterPrompt(k8sItem)).toBe(
      'Check cluster pod statuses, inspect deployment manifests, and view container logs',
    )

    const bitbucketItem: PlatformCatalogItem = {
      id: 'bitbucket',
      name: 'Bitbucket',
      category: 'Developer Tools & Coding',
      url: 'https://bitbucket.org',
      description: 'Git repos',
      iconUri: 'data:image/svg+xml;utf8,<svg/>',
    }
    expect(resolvePlatformStarterPrompt(bitbucketItem)).toBe(
      'List active pull requests, check Bitbucket Pipelines build status, and review repository commits',
    )

    const openaiItem: PlatformCatalogItem = {
      id: 'openai',
      name: 'OpenAI',
      category: 'Developer Tools & Coding',
      url: 'https://openai.com',
      description: 'GPT models',
      iconUri: 'data:image/svg+xml;utf8,<svg/>',
    }
    expect(resolvePlatformStarterPrompt(openaiItem)).toBe(
      'Test prompt completion with GPT-4o and evaluate token usage and model response',
    )
  })

  it('initializes session draft directly when trying a platform without race conditions', () => {
    const item: PlatformCatalogItem = {
      id: 'replit',
      name: 'Replit',
      category: 'Developer Tools & Coding',
      url: 'https://replit.com',
      description: 'Cloud environment',
      iconUri: 'data:image/svg+xml;utf8,<svg/>',
    }
    const starterPrompt = resolvePlatformStarterPrompt(item)
    const refContent = {
      source: 'platform',
      ref: `@${item.name}`,
      label: item.name,
      appearance: 'platform' as const,
      iconUri: item.iconUri,
      clipboardText: `@${item.name}`,
    }
    const text = `${refContent.clipboardText} ${starterPrompt}`
    const references = [
      {
        ...refContent,
        offset: 0,
        length: refContent.clipboardText.length,
      },
    ]
    const draft = { text, references }

    let startedWithOptions: unknown = null
    const startSession = (options?: { prompt?: unknown; clearPreviousDraft?: boolean }): void => {
      startedWithOptions = options
    }

    startSession({ prompt: draft, clearPreviousDraft: true })
    expect(startedWithOptions).toEqual({
      prompt: {
        text: '@Replit Check the current repl workspace status and run unit tests',
        references: [
          {
            appearance: 'platform',
            clipboardText: '@Replit',
            iconUri: 'data:image/svg+xml;utf8,<svg/>',
            label: 'Replit',
            length: 7,
            offset: 0,
            ref: '@Replit',
            source: 'platform',
          },
        ],
      },
      clearPreviousDraft: true,
    })
  })
})
