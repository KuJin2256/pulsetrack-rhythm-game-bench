import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const manifestPath = path.join(repoRoot, 'manifest.sha256');
const reportPath = path.join(__dirname, 'evidence', 'scope_report.json');
const isGenerate = process.argv.includes('--generate');

const EXCLUDED_DIRS = new Set(['node_modules', 'dist', '.git']);
const EXCLUDED_FILES = new Set(['manifest.sha256', '04_rubric/evidence/scope_report.json']);

const REQUIRED_PATHS = [
  'README.md',
  'metadata.json',
  'ATTRIBUTION_AND_RIGHTS.md',
  'THIRD_PARTY_NOTICES.md',
  'UNIQUENESS_AND_SCOPE_CHECK.md',
  'LICENSE',
  '01_prompt/round1_core_rhythm.md',
  '01_prompt/round2_hold_chord_calibration.md',
  '01_prompt/round3_charts_results_polish.md',
  '02_inputs/rhythm_spec.svg',
  '02_inputs/charts/01_neon_pulse_105bpm.json',
  '02_inputs/charts/02_cyber_drift_128bpm.json',
  '02_inputs/charts/03_hyper_rail_152bpm.json',
  '03_reference_solution/package.json',
  '03_reference_solution/package-lock.json',
  '03_reference_solution/README.md',
  '03_reference_solution/src/core/judge_engine.js',
  '03_reference_solution/src/audio/synth.js',
  '03_reference_solution/src/game/renderer.js',
  '03_reference_solution/src/ui/hud.js',
  '04_rubric/package.json',
  '04_rubric/package-lock.json',
  '04_rubric/rubric.json',
  '04_rubric/rubric.md',
  '04_rubric/verify_rubric.mjs',
  '04_rubric/verify_ui.mjs',
  '04_rubric/check_scope_and_manifest.mjs'
];

function walkFiles(dir, relPrefix = '') {
  const out = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const ent of entries) {
    if (EXCLUDED_DIRS.has(ent.name)) continue;
    const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      out.push(...walkFiles(full, rel));
    } else if (ent.isFile()) {
      if (!EXCLUDED_FILES.has(rel)) out.push(rel);
    }
  }
  return out;
}

function sha256(absPath) {
  return crypto.createHash('sha256').update(fs.readFileSync(absPath)).digest('hex');
}

if (isGenerate) {
  const files = walkFiles(repoRoot);
  const lines = files.map((rel) => `${sha256(path.join(repoRoot, rel))}  ${rel}`);
  fs.writeFileSync(manifestPath, `${lines.join('\n')}\n`, 'utf8');
  console.log(`Generated manifest.sha256 with ${files.length} files.`);
  process.exit(0);
}

const missingRequired = REQUIRED_PATHS.filter((rel) => !fs.existsSync(path.join(repoRoot, rel)));
const metadataPath = path.join(repoRoot, 'metadata.json');
let metadata = null;
let metadataValid = false;
if (fs.existsSync(metadataPath)) {
  metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
  metadataValid =
    metadata.problem_id === 10134 &&
    metadata.difficulty === 'hard' &&
    typeof metadata.codename === 'string' &&
    metadata.zero_cross_order_reuse === true;
}

const mismatched = [];
const missingInManifest = [];
const unlistedFiles = [];
let verifiedCount = 0;

if (!fs.existsSync(manifestPath)) {
  missingRequired.push('manifest.sha256');
} else {
  const expected = new Map();
  for (const line of fs.readFileSync(manifestPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const m = /^([0-9a-f]{64})\s{2}(.+)$/.exec(trimmed);
    if (!m) {
      mismatched.push({ file: trimmed, reason: 'invalid_manifest_line' });
      continue;
    }
    expected.set(m[2], m[1]);
  }

  for (const [rel, expectedHash] of expected.entries()) {
    const abs = path.join(repoRoot, rel);
    if (!fs.existsSync(abs)) {
      missingInManifest.push(rel);
      continue;
    }
    const actualHash = sha256(abs);
    if (actualHash !== expectedHash) {
      mismatched.push({ file: rel, expected: expectedHash, actual: actualHash });
    } else {
      verifiedCount++;
    }
  }

  const currentFiles = walkFiles(repoRoot);
  for (const rel of currentFiles) {
    if (!expected.has(rel)) {
      unlistedFiles.push(rel);
    }
  }
}

const passed =
  missingRequired.length === 0 &&
  metadataValid &&
  mismatched.length === 0 &&
  missingInManifest.length === 0 &&
  unlistedFiles.length === 0;

const report = {
  generated_at: new Date().toISOString(),
  problem_id: 10134,
  passed,
  metadata_valid: metadataValid,
  required_checked: REQUIRED_PATHS.length,
  missing_required: missingRequired,
  verified_files: verifiedCount,
  mismatched: mismatched.length,
  mismatched_details: mismatched,
  missing_in_manifest: missingInManifest,
  unlisted_files: unlistedFiles
};

fs.mkdirSync(path.dirname(reportPath), { recursive: true });
fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

console.log(
  `check_scope_and_manifest: passed=${passed} verified=${verifiedCount} mismatched=${mismatched.length} missing=${missingRequired.length + missingInManifest.length} unlisted=${unlistedFiles.length}`
);
if (!passed) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(1);
}
