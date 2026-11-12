import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { canonicalJson, isPlainObject, validateJsonAgainstSchema, validateSchemaDefinition } from '../../lib/json-schema-validation.mjs';

const SCHEMA_FILES = Object.freeze({
  manifest: 'candidate-manifest.schema.json',
  gate: 'gate-result.schema.json',
  evidence: 'evidence-bundle.schema.json',
  claim: 'claim-record.schema.json'
});

const EXPECTED_KINDS = Object.freeze({
  manifest: 'candidate-manifest',
  gate: 'gate-result',
  evidence: 'evidence-bundle',
  claim: 'claim-record'
});

const NON_WAIVABLE_CATEGORIES = new Set([
  'security', 'privacy', 'signing', 'licensing', 'data-loss', 'installation', 'severe-crash'
]);
const SECRET_FIELD = /(?:password|passphrase|secret|token|credential|private[-_]?key|signing[-_]?key)/i;
const FORBIDDEN_COMMAND = /(?:^|[^a-z])(?:publish|deploy|sign|signing|codesign|notarize|notarization|upload)(?:$|[^a-z])/i;
const schemaCache = new Map();

export function serializedJson(document) {
  return `${JSON.stringify(document, null, 2)}\n`;
}

export function sha256Text(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function sha256Document(document) {
  return sha256Text(serializedJson(document));
}

export function calculateInventoryHash(files) {
  return sha256Text(files.map(({ path, bytes, sha256 }) => `${path}\0${bytes}\0${sha256}\n`).join(''));
}

function validPortablePath(value) {
  if (typeof value !== 'string' || value.startsWith('/') || value.startsWith('\\')) return false;
  if (/^[A-Za-z]:/.test(value) || value.includes('\\') || /[\u0000-\u001F\u007F]/.test(value)) return false;
  const parts = value.split('/');
  return parts.every((part) => part.length > 0 && part !== '.' && part !== '..');
}

function inspectSecretFields(value, path, errors) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => inspectSecretFields(item, `${path}[${index}]`, errors));
    return;
  }
  if (!isPlainObject(value)) return;
  for (const [key, child] of Object.entries(value)) {
    if (SECRET_FIELD.test(key)) errors.push(`${path}.${key}: secret-bearing fields are prohibited`);
    inspectSecretFields(child, `${path}.${key}`, errors);
  }
}

async function loadSchema(type) {
  if (!Object.hasOwn(SCHEMA_FILES, type)) throw new TypeError(`unknown release document type: ${type}`);
  if (!schemaCache.has(type)) {
    const source = await readFile(new URL(`../schemas/${SCHEMA_FILES[type]}`, import.meta.url), 'utf8');
    schemaCache.set(type, JSON.parse(source));
  }
  return schemaCache.get(type);
}

function validatePortablePaths(records, basePath, errors) {
  for (let index = 0; index < (records ?? []).length; index += 1) {
    if (!validPortablePath(records[index]?.path)) errors.push(`${basePath}[${index}].path: must be a normalized repository-relative path`);
  }
}

function validateManifest(document, errors) {
  if (!isPlainObject(document)) return;
  if (document.source?.clean === true && document.source.revision === null) {
    errors.push('manifest.source: a clean candidate needs an immutable source revision');
  }

  validatePortablePaths(document.files, 'manifest.files', errors);
  validatePortablePaths(document.lockInputs, 'manifest.lockInputs', errors);

  if (Array.isArray(document.files)) {
    const paths = document.files.map(({ path }) => path);
    if (new Set(paths).size !== paths.length) errors.push('manifest.files: paths must be unique');
    const sorted = [...paths].sort((first, second) => first.localeCompare(second, 'en'));
    if (canonicalJson(paths) !== canonicalJson(sorted)) errors.push('manifest.files: paths must use stable lexical order');
    if (document.treeSha256 !== calculateInventoryHash(document.files)) errors.push('manifest.treeSha256: does not match the file inventory');
    const sharedFiles = document.files.filter(({ path }) => path.startsWith('shared/'));
    const expectedSharedHash = sharedFiles.length > 0 ? calculateInventoryHash(sharedFiles) : null;
    if (document.sharedTreeSha256 !== expectedSharedHash) errors.push('manifest.sharedTreeSha256: does not match the shared file inventory');
  }

  if (Array.isArray(document.lockInputs)) {
    const paths = document.lockInputs.map(({ path }) => path);
    if (new Set(paths).size !== paths.length) errors.push('manifest.lockInputs: paths must be unique');
    for (let index = 0; index < document.lockInputs.length; index += 1) {
      const lock = document.lockInputs[index];
      if (lock.present === true && lock.sha256 === null) errors.push(`manifest.lockInputs[${index}]: a present input needs a hash`);
      if (lock.present === false && lock.sha256 !== null) errors.push(`manifest.lockInputs[${index}]: a missing input cannot have a hash`);
    }
    const hasIncompleteIdentity = document.source?.clean !== true || document.source?.revision === null;
    const hasMissingRequiredLock = document.lockInputs.some((lock) => lock.required && !lock.present);
    if ((hasIncompleteIdentity || hasMissingRequiredLock) && (document.limitations?.length ?? 0) === 0) {
      errors.push('manifest.limitations: incomplete source identity and required locks must be disclosed');
    }
  }
}

function validateGate(document, errors) {
  if (!isPlainObject(document)) return;
  const started = Date.parse(document.startedAt);
  const finished = Date.parse(document.finishedAt);
  if (Number.isFinite(started) && Number.isFinite(finished) && finished < started) errors.push('gate.finishedAt: must not precede startedAt');

  if (Array.isArray(document.command) && document.command.some((argument) => FORBIDDEN_COMMAND.test(argument))) {
    errors.push('gate.command: signing, upload, deploy, and publish commands are prohibited in verification');
  }

  switch (document.outcome) {
    case 'pass':
      if (document.exitCode !== 0) errors.push('gate.exitCode: a passing gate must record exit code 0');
      if (document.waiver !== null) errors.push('gate.waiver: a passing gate cannot have a waiver');
      break;
    case 'fail':
      if (!Number.isInteger(document.exitCode) || document.exitCode === 0) errors.push('gate.exitCode: a failed gate must record a nonzero exit code');
      if (document.waiver !== null) errors.push('gate.waiver: a failed gate cannot have a waiver');
      break;
    case 'not-applicable':
      if (document.exitCode !== null) errors.push('gate.exitCode: a not-applicable gate must use null');
      if (document.waiver !== null) errors.push('gate.waiver: a not-applicable gate cannot have a waiver');
      if (document.limitation === null) errors.push('gate.limitation: a not-applicable gate must explain why');
      break;
    case 'waived':
      if (!isPlainObject(document.waiver)) errors.push('gate.waiver: a waived gate needs waiver details');
      if (NON_WAIVABLE_CATEGORIES.has(document.category)) errors.push(`gate.category: ${document.category} gates cannot be waived`);
      break;
    default:
      break;
  }

  if (isPlainObject(document.waiver)) {
    const expiry = Date.parse(document.waiver.expiresAt);
    if (Number.isFinite(expiry) && Number.isFinite(finished) && expiry <= finished) errors.push('gate.waiver.expiresAt: waiver must remain valid after the gate record time');
  }

  validatePortablePaths(document.evidence, 'gate.evidence', errors);
}

function validateEvidence(document, errors, context) {
  if (!isPlainObject(document)) return;
  validatePortablePaths(document.manifest ? [document.manifest] : [], 'evidence.manifest', errors);
  validatePortablePaths(document.gateRecords, 'evidence.gateRecords', errors);
  validatePortablePaths(document.artifacts, 'evidence.artifacts', errors);

  const gateIds = (document.gateRecords ?? []).map(({ gateId }) => gateId);
  if (new Set(gateIds).size !== gateIds.length) errors.push('evidence.gateRecords: gate IDs must be unique');
  const gatePaths = (document.gateRecords ?? []).map(({ path }) => path);
  if (new Set(gatePaths).size !== gatePaths.length) errors.push('evidence.gateRecords: paths must be unique');

  if (document.metadataRevision === 1 && document.supersedes !== null) errors.push('evidence.supersedes: revision 1 cannot supersede another record');
  if (document.metadataRevision > 1 && document.supersedes === null) errors.push('evidence.supersedes: later metadata revisions must identify the record they replace');

  const outcomes = (document.gateRecords ?? []).map(({ outcome }) => outcome);
  const platforms = new Set((document.gateRecords ?? []).map(({ platform }) => platform));
  if (document.overallOutcome === 'passed') {
    const requiredPlatforms = new Set(['root']);
    if (document.scope === 'windows' || document.scope === 'all') requiredPlatforms.add('windows');
    if (document.scope === 'android' || document.scope === 'all') requiredPlatforms.add('android');
    for (const platform of requiredPlatforms) {
      if (!platforms.has(platform)) errors.push(`evidence.gateRecords: a passed ${document.scope} scope needs a ${platform} gate record`);
    }
  }
  const expectedOutcome = outcomes.includes('fail')
    ? 'failed'
    : outcomes.includes('not-applicable') || (document.limitations?.length ?? 0) > 0
      ? 'incomplete'
      : 'passed';
  if (document.overallOutcome !== expectedOutcome) errors.push(`evidence.overallOutcome: expected ${expectedOutcome} from the recorded gates and limitations`);

  if (context.manifestDocument) {
    if (context.manifestDocument.candidateId !== document.candidateId) errors.push('evidence.manifest: candidate ID differs from the manifest');
    if (sha256Document(context.manifestDocument) !== document.manifest?.sha256) errors.push('evidence.manifest: hash differs from the supplied manifest');
  }

  if (context.gateDocuments) {
    const byId = new Map(context.gateDocuments.map((gate) => [gate.gateId, gate]));
    for (const reference of document.gateRecords ?? []) {
      const gate = byId.get(reference.gateId);
      if (!gate) {
        errors.push(`evidence.gateRecords: missing supplied gate ${reference.gateId}`);
        continue;
      }
      if (gate.candidateId !== document.candidateId) errors.push(`evidence.gateRecords: ${reference.gateId} belongs to another candidate`);
      if (gate.platform !== reference.platform || gate.outcome !== reference.outcome) errors.push(`evidence.gateRecords: ${reference.gateId} metadata differs from its gate record`);
      if (sha256Document(gate) !== reference.sha256) errors.push(`evidence.gateRecords: ${reference.gateId} hash differs from its gate record`);
    }
  }
}

function validateClaim(document, errors) {
  if (!isPlainObject(document)) return;
  if (document.status === 'active' && document.revocation !== null) errors.push('claim.revocation: an active claim cannot have revocation details');
  if (document.status === 'revoked' && !isPlainObject(document.revocation)) errors.push('claim.revocation: a revoked claim needs revocation details');
  if (['implemented', 'measured'].includes(document.classification) && (document.evidenceSha256?.length ?? 0) === 0) {
    errors.push(`claim.evidenceSha256: ${document.classification} claims need retained evidence`);
  }
  if (document.classification === 'measured' && document.expiresAt === null) errors.push('claim.expiresAt: measured claims need an expiry for engine and device drift');

  const reviewed = Date.parse(document.reviewedAt);
  const expires = document.expiresAt === null ? Number.NaN : Date.parse(document.expiresAt);
  if (Number.isFinite(reviewed) && Number.isFinite(expires) && expires <= reviewed) errors.push('claim.expiresAt: must be later than reviewedAt');
  const revoked = document.revocation ? Date.parse(document.revocation.revokedAt) : Number.NaN;
  if (Number.isFinite(reviewed) && Number.isFinite(revoked) && revoked < reviewed) errors.push('claim.revocation.revokedAt: must not precede reviewedAt');
}

export async function validateReleaseDocument(type, document, context = {}) {
  const schema = await loadSchema(type);
  const errors = [
    ...validateSchemaDefinition(schema, { label: `tools/release/schemas/${SCHEMA_FILES[type]}` }),
    ...validateJsonAgainstSchema(document, schema, { label: type })
  ];

  inspectSecretFields(document, type, errors);
  if (document?.kind !== undefined && document.kind !== EXPECTED_KINDS[type]) errors.push(`${type}.kind: does not match document type ${type}`);

  if (type === 'manifest') validateManifest(document, errors);
  if (type === 'gate') validateGate(document, errors);
  if (type === 'evidence') validateEvidence(document, errors, context);
  if (type === 'claim') validateClaim(document, errors);
  return [...new Set(errors)];
}

export async function validateReleaseSchemas() {
  const errors = [];
  for (const type of Object.keys(SCHEMA_FILES)) {
    const schema = await loadSchema(type);
    errors.push(...validateSchemaDefinition(schema, { label: `tools/release/schemas/${SCHEMA_FILES[type]}` }));
  }
  return errors;
}

export const releaseDocumentTypes = Object.freeze(Object.keys(SCHEMA_FILES));
