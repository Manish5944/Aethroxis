import { describe, expect, it } from 'vitest'
import type { NpmPackageLock, RegistryIndex } from './benchmark-npm-resolution.ts'
import {
  assertDualDshInstallLayout,
  assertResolutionWorkBudget,
  buildDualDshRegistry,
  MAX_RESOLUTION_WORK_UNITS,
} from './verify-npm-install-layout.ts'

function validLayout(): NpmPackageLock {
  return {
    lockfileVersion: 3,
    packages: {
      '': { dependencies: { '@aethroxis/cli': '0.2.0', 'dsh-previous': 'npm:@aethroxis/cli@0.1.0' } },
      'node_modules/@aethroxis/cordis': { version: '4.0.1' },
      'node_modules/@aethroxis/cli': {
        version: '0.2.0',
        dependencies: { '@aethroxis/child': '^0.2.0' },
        peerDependencies: { '@aethroxis/cordis': '^4.0.1' },
      },
      'node_modules/@aethroxis/child': {
        version: '0.2.0',
        dependencies: { '@aethroxis/leaf': '^0.2.0' },
      },
      'node_modules/@aethroxis/leaf': { version: '0.2.0' },
      'node_modules/dsh-previous': {
        name: '@aethroxis/cli',
        version: '0.1.0',
        dependencies: { '@aethroxis/child': '^0.1.0' },
        peerDependencies: { '@aethroxis/cordis': '^4.0.1' },
      },
      'node_modules/dsh-previous/node_modules/@aethroxis/child': {
        version: '0.1.0',
        dependencies: { '@aethroxis/leaf': '^0.1.0' },
      },
      'node_modules/dsh-previous/node_modules/@aethroxis/leaf': { version: '0.1.0' },
    },
  }
}

describe('npm install layout verifier', () => {
  it('creates two incompatible versions of every DSH package', () => {
    const index: RegistryIndex = new Map([
      ['@aethroxis/cli', new Map([['0.1.1-rc.2', {
        name: '@aethroxis/cli',
        version: '0.1.1-rc.2',
        dependencies: { '@aethroxis/child': '^0.1.1-rc.2' },
        peerDependencies: { '@aethroxis/cordis': '^4.0.1' },
      }]])],
      ['@aethroxis/child', new Map([['0.1.1-rc.2', {
        name: '@aethroxis/child',
        version: '0.1.1-rc.2',
      }]])],
      ['@aethroxis/cordis', new Map([['4.0.1', {
        name: '@aethroxis/cordis',
        version: '4.0.1',
      }]])],
    ])

    const dual = buildDualDshRegistry(index, '0.1.1-rc.2')

    expect([...dual.get('@aethroxis/cli')?.keys() ?? []]).toEqual(['0.1.0', '0.2.0'])
    expect(dual.get('@aethroxis/cli')?.get('0.1.0')).toMatchObject({
      version: '0.1.0',
      dependencies: { '@aethroxis/child': '^0.1.0' },
      peerDependencies: { '@aethroxis/cordis': '^4.0.1' },
    })
    expect(dual.get('@aethroxis/cli')?.get('0.2.0')).toMatchObject({
      version: '0.2.0',
      dependencies: { '@aethroxis/child': '^0.2.0' },
    })
    expect(dual.get('@aethroxis/cordis')).toBe(index.get('@aethroxis/cordis'))
  })

  it('accepts isolated DSH releases with one shared Cordis installation', () => {
    expect(assertDualDshInstallLayout(validLayout())).toEqual({
      dshPackagesPerVersion: 3,
      checkedDshEdges: 4,
    })
  })

  it.each([
    ['react', 'node_modules/react'],
    ['react-dom', 'node_modules/react-dom'],
    ['react', 'node_modules/dsh-previous/node_modules/react'],
    ['react-dom', 'node_modules/dsh-previous/node_modules/react-dom'],
  ])('rejects browser runtime %s installed at %s in the DSH-only consumer', (name, path) => {
    const layout = validLayout()
    const packages = { ...layout.packages, [path]: { version: '18.3.1' } }
    expect(() => assertDualDshInstallLayout({ ...layout, packages })).toThrow(
      `${path}: ${name} is a browser build input`,
    )
  })

  it('rejects an internal edge that crosses release versions', () => {
    const layout = validLayout()
    const packages = { ...layout.packages }
    Reflect.deleteProperty(packages, 'node_modules/dsh-previous/node_modules/@aethroxis/leaf')

    expect(() => assertDualDshInstallLayout({ ...layout, packages })).toThrow(
      'node_modules/dsh-previous/node_modules/@aethroxis/child: dependencies '
      + '@aethroxis/leaf resolves to node_modules/@aethroxis/leaf@0.2.0, expected 0.1.0',
    )
  })

  it('rejects a second Cordis installation', () => {
    const layout = validLayout()
    const packages = {
      ...layout.packages,
      'node_modules/dsh-previous/node_modules/@aethroxis/cordis': { version: '4.0.1' },
    }

    expect(() => assertDualDshInstallLayout({ ...layout, packages })).toThrow(
      'expected one shared @aethroxis/cordis',
    )
  })
})

describe('resolution work budget', () => {
  it('accepts the measured dual-release graph', () => {
    expect(assertResolutionWorkBudget({ dshPackagesPerVersion: 277, checkedDshEdges: 2524 }))
      .toBe(699_148)
  })

  it('accepts a graph exactly at the budget and rejects one internal edge above it', () => {
    const packages = 350
    const edgesAtBudget = Math.floor(MAX_RESOLUTION_WORK_UNITS / packages)

    expect(packages * edgesAtBudget).toBe(MAX_RESOLUTION_WORK_UNITS)
    expect(assertResolutionWorkBudget({ dshPackagesPerVersion: packages, checkedDshEdges: edgesAtBudget }))
      .toBe(MAX_RESOLUTION_WORK_UNITS)
    expect(() => assertResolutionWorkBudget({
      dshPackagesPerVersion: packages,
      checkedDshEdges: edgesAtBudget + 1,
    })).toThrow(`= ${String(MAX_RESOLUTION_WORK_UNITS + packages)} unit(s), budget ${String(MAX_RESOLUTION_WORK_UNITS)} unit(s)`)
  })

  it('accepts the headroom and rejects a runaway graph with its own measured counts', () => {
    expect(assertResolutionWorkBudget({ dshPackagesPerVersion: 300, checkedDshEdges: 2800 }))
      .toBe(840_000)
    expect(() => assertResolutionWorkBudget({ dshPackagesPerVersion: 400, checkedDshEdges: 3000 }))
      .toThrow('400 package(s) per release x 3000 internal edge(s) = 1200000 unit(s), budget 875000 unit(s)')
  })
})
