// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  loadPlatformCredentials,
  PLATFORM_CREDENTIALS_STORAGE_KEY,
  removePlatformCredential,
  resolvePlatformDocInfo,
  savePlatformCredential,
} from '../src/client/platform-credentials-store.ts'
import type { PlatformCatalogItem } from '../src/client/platforms-catalog.ts'

describe('Platform Credentials Store and Documentation Resolver', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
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
    expect(info.docLabel).toBe('GitHub Personal Access Tokens')
    expect(info.primaryLabel).toBe('Personal Access Token / API Key')
    expect(info.hasSecondary).toBe(false)
  })

  it('resolves specialized labels and secondary fields for BaaS platforms', () => {
    const supabaseItem: PlatformCatalogItem = {
      id: 'supabase',
      name: 'Supabase',
      category: 'Backend-as-a-Service (BaaS)',
      url: 'https://supabase.com',
      description: 'Firebase alternative',
      iconUri: 'data:image/svg+xml;utf8,<svg/>',
    }
    const info = resolvePlatformDocInfo(supabaseItem)
    expect(info.primaryLabel).toBe('API Key / Secret Token')
    expect(info.hasSecondary).toBe(true)
    expect(info.secondaryLabel).toBe('Project URL / Instance Endpoint')
  })

  it('resolves database connection string for Database Systems', () => {
    const dbItem: PlatformCatalogItem = {
      id: 'postgresql',
      name: 'PostgreSQL',
      category: 'Database Systems',
      url: 'https://www.postgresql.org',
      description: 'Relational DB',
      iconUri: 'data:image/svg+xml;utf8,<svg/>',
    }
    const info = resolvePlatformDocInfo(dbItem)
    expect(info.primaryLabel).toBe('Connection URI / Connection String')
    expect(info.hasSecondary).toBe(false)
  })

  it('saves, retrieves, and deletes platform credentials in localStorage', () => {
    expect(loadPlatformCredentials()).toEqual({})

    savePlatformCredential('github', {
      apiKey: 'ghp_secret_token_12345',
    })

    const loaded1 = loadPlatformCredentials()
    expect(loaded1['github']?.apiKey).toBe('ghp_secret_token_12345')
    expect(loaded1['github']?.secondaryKey).toBeUndefined()
    expect(typeof loaded1['github']?.connectedAt).toBe('number')

    savePlatformCredential('supabase', {
      apiKey: 'eyJhbGciOi...',
      secondaryKey: 'https://project.supabase.co',
    })

    const loaded2 = loadPlatformCredentials()
    expect(loaded2['supabase']?.apiKey).toBe('eyJhbGciOi...')
    expect(loaded2['supabase']?.secondaryKey).toBe('https://project.supabase.co')

    removePlatformCredential('github')
    const loaded3 = loadPlatformCredentials()
    expect(loaded3['github']).toBeUndefined()
    expect(loaded3['supabase']?.apiKey).toBe('eyJhbGciOi...')
  })

  it('handles corrupted localStorage data without throwing', () => {
    localStorage.setItem(PLATFORM_CREDENTIALS_STORAGE_KEY, 'invalid-json-content{')
    expect(loadPlatformCredentials()).toEqual({})
  })
})
