const SUPPORTED_SCHEMA_KEYWORDS = new Set([
  '$schema', '$id', '$ref', '$defs',
  'title', 'description', 'default', 'examples',
  'type', 'const', 'enum',
  'allOf', 'anyOf', 'oneOf', 'not',
  'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf',
  'minLength', 'maxLength', 'pattern', 'format',
  'minItems', 'maxItems', 'uniqueItems', 'items',
  'minProperties', 'maxProperties', 'required', 'properties', 'additionalProperties'
]);

const JSON_TYPES = new Set(['null', 'boolean', 'object', 'array', 'number', 'integer', 'string']);

export function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (isPlainObject(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function jsonEqual(first, second) {
  return canonicalJson(first) === canonicalJson(second);
}

function valueType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Number.isInteger(value)) return 'integer';
  if (typeof value === 'number') return 'number';
  if (isPlainObject(value)) return 'object';
  return typeof value;
}

function matchesType(value, expected) {
  if (expected === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (expected === 'integer') return Number.isInteger(value) && Number.isFinite(value);
  if (expected === 'object') return isPlainObject(value);
  if (expected === 'array') return Array.isArray(value);
  if (expected === 'null') return value === null;
  return typeof value === expected;
}

function childPath(path, key) {
  return /^[A-Za-z_$][A-Za-z0-9_$-]*$/.test(key)
    ? `${path}.${key}`
    : `${path}[${JSON.stringify(key)}]`;
}

function resolveLocalReference(rootSchema, reference) {
  if (reference === '#') return rootSchema;
  if (!reference.startsWith('#/')) return null;
  let current = rootSchema;
  for (const encodedPart of reference.slice(2).split('/')) {
    const part = encodedPart.replace(/~1/g, '/').replace(/~0/g, '~');
    if (!isPlainObject(current) || !Object.hasOwn(current, part)) return null;
    current = current[part];
  }
  return current;
}

function validDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function validDateTime(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!match || !validDate(`${match[1]}-${match[2]}-${match[3]}`)) return false;
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (hour > 23 || minute > 59 || second > 59) return false;
  if (match[7] !== 'Z' && (Number(match[8]) > 23 || Number(match[9]) > 59)) return false;
  return Number.isFinite(Date.parse(value));
}

function validateFormat(value, format) {
  if (format === 'date') return validDate(value);
  if (format === 'date-time') return validDateTime(value);
  return null;
}

function validateValue(value, schema, path, rootSchema, errors) {
  if (schema === true) return;
  if (schema === false) {
    errors.push(`${path}: value is forbidden by the schema`);
    return;
  }
  if (!isPlainObject(schema)) {
    errors.push(`${path}: validator received an invalid schema node`);
    return;
  }

  if (schema.$ref !== undefined) {
    const target = typeof schema.$ref === 'string' ? resolveLocalReference(rootSchema, schema.$ref) : null;
    if (target === null) errors.push(`${path}: schema reference ${JSON.stringify(schema.$ref)} cannot be resolved`);
    else validateValue(value, target, path, rootSchema, errors);
  }

  if (schema.allOf) {
    for (const branch of schema.allOf) validateValue(value, branch, path, rootSchema, errors);
  }
  if (schema.anyOf) {
    const matches = schema.anyOf.filter((branch) => {
      const branchErrors = [];
      validateValue(value, branch, path, rootSchema, branchErrors);
      return branchErrors.length === 0;
    }).length;
    if (matches === 0) errors.push(`${path}: must match at least one allowed shape`);
  }
  if (schema.oneOf) {
    const matches = schema.oneOf.filter((branch) => {
      const branchErrors = [];
      validateValue(value, branch, path, rootSchema, branchErrors);
      return branchErrors.length === 0;
    }).length;
    if (matches !== 1) errors.push(`${path}: must match exactly one allowed shape (matched ${matches})`);
  }
  if (schema.not !== undefined) {
    const branchErrors = [];
    validateValue(value, schema.not, path, rootSchema, branchErrors);
    if (branchErrors.length === 0) errors.push(`${path}: matches a forbidden shape`);
  }

  if (schema.const !== undefined && !jsonEqual(value, schema.const)) {
    errors.push(`${path}: must equal ${canonicalJson(schema.const)}`);
  }
  if (schema.enum && !schema.enum.some((candidate) => jsonEqual(value, candidate))) {
    errors.push(`${path}: must be one of ${schema.enum.map(canonicalJson).join(', ')}`);
  }

  if (schema.type !== undefined) {
    const expectedTypes = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!expectedTypes.some((expected) => matchesType(value, expected))) {
      errors.push(`${path}: expected ${expectedTypes.join(' or ')}, got ${valueType(value)}`);
      return;
    }
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: must be at least ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path}: must be at most ${schema.maximum}`);
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) errors.push(`${path}: must be greater than ${schema.exclusiveMinimum}`);
    if (schema.exclusiveMaximum !== undefined && value >= schema.exclusiveMaximum) errors.push(`${path}: must be less than ${schema.exclusiveMaximum}`);
    if (schema.multipleOf !== undefined && Math.abs(value / schema.multipleOf - Math.round(value / schema.multipleOf)) > Number.EPSILON) {
      errors.push(`${path}: must be a multiple of ${schema.multipleOf}`);
    }
  }

  if (typeof value === 'string') {
    const length = [...value].length;
    if (schema.minLength !== undefined && length < schema.minLength) errors.push(`${path}: must contain at least ${schema.minLength} characters`);
    if (schema.maxLength !== undefined && length > schema.maxLength) errors.push(`${path}: must contain at most ${schema.maxLength} characters`);
    if (schema.pattern !== undefined && !(new RegExp(schema.pattern, 'u')).test(value)) errors.push(`${path}: does not match the required pattern`);
    if (schema.format !== undefined) {
      const valid = validateFormat(value, schema.format);
      if (valid === false) errors.push(`${path}: is not a valid ${schema.format}`);
      if (valid === null) errors.push(`${path}: schema uses unsupported format ${JSON.stringify(schema.format)}`);
    }
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${path}: must contain at least ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${path}: must contain at most ${schema.maxItems} items`);
    if (schema.uniqueItems === true) {
      const seen = new Set();
      for (let index = 0; index < value.length; index += 1) {
        const key = canonicalJson(value[index]);
        if (seen.has(key)) errors.push(`${path}[${index}]: duplicates an earlier item`);
        seen.add(key);
      }
    }
    if (schema.items !== undefined) {
      for (let index = 0; index < value.length; index += 1) validateValue(value[index], schema.items, `${path}[${index}]`, rootSchema, errors);
    }
  }

  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    if (schema.minProperties !== undefined && keys.length < schema.minProperties) errors.push(`${path}: must contain at least ${schema.minProperties} properties`);
    if (schema.maxProperties !== undefined && keys.length > schema.maxProperties) errors.push(`${path}: must contain at most ${schema.maxProperties} properties`);

    for (const required of schema.required ?? []) {
      if (!Object.hasOwn(value, required)) errors.push(`${path}: missing required property ${JSON.stringify(required)}`);
    }

    const properties = schema.properties ?? {};
    for (const [key, propertySchema] of Object.entries(properties)) {
      if (Object.hasOwn(value, key)) validateValue(value[key], propertySchema, childPath(path, key), rootSchema, errors);
    }

    const extras = keys.filter((key) => !Object.hasOwn(properties, key));
    if (schema.additionalProperties === false) {
      for (const key of extras) errors.push(`${childPath(path, key)}: additional property is not allowed`);
    } else if (isPlainObject(schema.additionalProperties) || typeof schema.additionalProperties === 'boolean') {
      for (const key of extras) validateValue(value[key], schema.additionalProperties, childPath(path, key), rootSchema, errors);
    }
  }
}

export function validateJsonAgainstSchema(value, schema, { label = 'document' } = {}) {
  const errors = [];
  validateValue(value, schema, label, schema, errors);
  return errors;
}

function inspectSchemaNode(schema, path, errors) {
  if (typeof schema === 'boolean') return;
  if (!isPlainObject(schema)) {
    errors.push(`${path}: schema node must be an object or boolean`);
    return;
  }

  for (const key of Object.keys(schema)) {
    if (!SUPPORTED_SCHEMA_KEYWORDS.has(key)) errors.push(`${path}: unsupported schema keyword ${JSON.stringify(key)}`);
  }

  const types = schema.type === undefined ? [] : (Array.isArray(schema.type) ? schema.type : [schema.type]);
  for (const type of types) {
    if (!JSON_TYPES.has(type)) errors.push(`${path}.type: unsupported JSON type ${JSON.stringify(type)}`);
  }

  if (schema.pattern !== undefined) {
    try { new RegExp(schema.pattern, 'u'); } catch (error) { errors.push(`${path}.pattern: invalid regular expression (${error.message})`); }
  }
  if (schema.format !== undefined && !['date', 'date-time'].includes(schema.format)) {
    errors.push(`${path}.format: unsupported format ${JSON.stringify(schema.format)}`);
  }
  if (schema.minimum !== undefined && schema.maximum !== undefined && schema.minimum > schema.maximum) errors.push(`${path}: minimum exceeds maximum`);
  if (schema.minLength !== undefined && schema.maxLength !== undefined && schema.minLength > schema.maxLength) errors.push(`${path}: minLength exceeds maxLength`);
  if (schema.minItems !== undefined && schema.maxItems !== undefined && schema.minItems > schema.maxItems) errors.push(`${path}: minItems exceeds maxItems`);
  if (schema.minProperties !== undefined && schema.maxProperties !== undefined && schema.minProperties > schema.maxProperties) errors.push(`${path}: minProperties exceeds maxProperties`);

  for (const [key, child] of Object.entries(schema.$defs ?? {})) inspectSchemaNode(child, `${path}.$defs.${key}`, errors);
  for (const [key, child] of Object.entries(schema.properties ?? {})) inspectSchemaNode(child, `${path}.properties.${key}`, errors);
  for (const keyword of ['allOf', 'anyOf', 'oneOf']) {
    if (schema[keyword] !== undefined) {
      if (!Array.isArray(schema[keyword]) || schema[keyword].length === 0) errors.push(`${path}.${keyword}: must be a non-empty array`);
      else schema[keyword].forEach((child, index) => inspectSchemaNode(child, `${path}.${keyword}[${index}]`, errors));
    }
  }
  for (const keyword of ['items', 'not']) {
    if (schema[keyword] !== undefined) inspectSchemaNode(schema[keyword], `${path}.${keyword}`, errors);
  }
  if (isPlainObject(schema.additionalProperties)) inspectSchemaNode(schema.additionalProperties, `${path}.additionalProperties`, errors);
}

export function validateSchemaDefinition(schema, { label = 'schema' } = {}) {
  const errors = [];
  inspectSchemaNode(schema, label, errors);
  return errors;
}
