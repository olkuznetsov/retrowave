import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { storedZip } from '../src/lib/zip.js';

test('storedZip is a valid zip with the exact entry names (BIOS hand-off)', () => {
  const bios = Uint8Array.from({ length: 4096 }, (_, i) => (i * 7) & 0xff);
  const zip = storedZip(['bios_CD_U.bin', 'bios_CD_E.bin', 'bios_CD_J.bin'].map(n => [n, bios]));
  const dir = mkdtempSync(join(tmpdir(), 'rw-zip-'));
  try {
    writeFileSync(join(dir, 'b.zip'), zip);
    const listing = execFileSync('unzip', ['-Z1', join(dir, 'b.zip')], { encoding: 'utf8' }).trim().split('\n');
    assert.deepEqual(listing, ['bios_CD_U.bin', 'bios_CD_E.bin', 'bios_CD_J.bin']);
    execFileSync('unzip', ['-q', '-t', join(dir, 'b.zip')]); // CRCs check out
    execFileSync('unzip', ['-q', join(dir, 'b.zip'), 'bios_CD_E.bin', '-d', dir]);
    assert.deepEqual(new Uint8Array(readFileSync(join(dir, 'bios_CD_E.bin'))), bios);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
