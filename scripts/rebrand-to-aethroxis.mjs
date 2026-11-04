#!/usr/bin/env node
/**
 * rebrand-to-aethroxis.mjs
 *
 * Safely replaces "Aethroxis" / "Aethroxis" with "Aethroxis"
 * across all project files, directories, and documentation, while preserving
 * DeepSeek API credentials, model IDs, and pnpm workspace scopes intact.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const isDryRun = process.argv.includes('--dry-run');

// Directories to skip
const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  '.pnpm-store',
  'lib',
  'dist',
  '.gemini',
  '.system_generated',
  'coverage',
]);

// File extensions to process
const ALLOWED_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.md',
  '.yml',
  '.yaml',
  '.html',
  '.css',
  '.txt',
  '.toml',
  '.env',
]);

// Specific files to never touch (lockfiles, binaries)
const IGNORE_FILES = new Set([
  'pnpm-lock.yaml',
  'package-lock.json',
  'yarn.lock',
]);

const REPLACEMENTS = [
  // Exact case patterns
  { regex: /AETHROXIS/g, replacement: 'AETHROXIS' },
  { regex: /Aethroxis/g, replacement: 'Aethroxis' },
  { regex: /Aethroxis/g, replacement: 'Aethroxis' },
  { regex: /Aethroxis/g, replacement: 'Aethroxis' },
  { regex: /Aethroxis/g, replacement: 'Aethroxis' },
  { regex: /aethroxis/g, replacement: 'aethroxis' },
  { regex: /Aethroxis/g, replacement: 'Aethroxis' },
  { regex: /aethroxis/g, replacement: 'aethroxis' },
];

let totalFilesScanned = 0;
let totalFilesModified = 0;
let totalReplacements = 0;

function processFile(filePath) {
  totalFilesScanned++;
  const relativePath = path.relative(ROOT_DIR, filePath);

  try {
    const originalContent = fs.readFileSync(filePath, 'utf8');
    let modifiedContent = originalContent;
    let fileReplacements = 0;

    for (const { regex, replacement } of REPLACEMENTS) {
      const matches = modifiedContent.match(regex);
      if (matches) {
        fileReplacements += matches.length;
        modifiedContent = modifiedContent.replace(regex, replacement);
      }
    }

    if (fileReplacements > 0 && modifiedContent !== originalContent) {
      totalFilesModified++;
      totalReplacements += fileReplacements;

      if (isDryRun) {
        console.log(`[DRY-RUN] Would modify: ${relativePath} (${fileReplacements} matches)`);
      } else {
        fs.writeFileSync(filePath, modifiedContent, 'utf8');
        console.log(`[REPLACED] ${relativePath} (${fileReplacements} matches)`);
      }
    }
  } catch (err) {
    console.error(`[ERROR] Failed to process ${relativePath}:`, err.message);
  }
}

function walkDir(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    if (IGNORE_DIRS.has(entry.name)) continue;

    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      walkDir(fullPath);
    } else if (entry.isFile()) {
      if (IGNORE_FILES.has(entry.name)) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (ALLOWED_EXTENSIONS.has(ext) || entry.name.startsWith('.env')) {
        processFile(fullPath);
      }
    }
  }
}

console.log('='.repeat(60));
console.log(`Aethroxis Rebranding Tool ${isDryRun ? '(DRY RUN MODE)' : ''}`);
console.log(`Target: Replacing "Aethroxis" with "Aethroxis"`);
console.log(`Preserving DeepSeek API models, credentials, and endpoints`);
console.log('='.repeat(60));

walkDir(ROOT_DIR);

console.log('='.repeat(60));
console.log(`Total files scanned:    ${totalFilesScanned}`);
console.log(`Files modified:         ${totalFilesModified}`);
console.log(`Replacements made:      ${totalReplacements}`);
if (isDryRun) {
  console.log('Note: Dry run completed. No files were written to disk.');
} else {
  console.log('Rebranding complete! All occurrences of "Aethroxis" have been replaced with "Aethroxis".');
}
console.log('='.repeat(60));
