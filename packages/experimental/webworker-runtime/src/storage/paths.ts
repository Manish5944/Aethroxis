/**
 * Virtual root of the worker host's in-memory filesystem. Kept
 * in one module so the process shim, the path/os shims, and the VFS image
 * collector cannot drift apart.
 */

/** Virtual filesystem root; `process.cwd()` and every absolute path start here. */
export const AETHROXIS_ROOT = '/dsh'

/** `$AETHROXIS_HOME`: durable-state directory inside the image. */
export const AETHROXIS_HOME = `${AETHROXIS_ROOT}/home`

/** Flat, symlink-free package tree resolved by the worker module loader. */
export const AETHROXIS_NODE_MODULES = `${AETHROXIS_ROOT}/node_modules`

/** Image configuration directory: the VFS manifest and the shipped agent presets. */
export const AETHROXIS_CONFIG = `${AETHROXIS_ROOT}/config`

/** Default (empty) workspace directory. */
export const AETHROXIS_WORKSPACE = `${AETHROXIS_ROOT}/workspace`

/** Temporary directory reported by `os.tmpdir()`. */
export const AETHROXIS_TMP = `${AETHROXIS_ROOT}/tmp`
