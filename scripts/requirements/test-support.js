// Test support: an issue body as GitHub renders it from one of our issue forms, untouched.
// GitHub writes each field as "### <label>", a blank line, then the text or "_No response_".
// The forms use few YAML shapes (`- type:`, `label:`, a `value: |` block), so this reads only
// those, with no YAML dependency. requirements-forms.test.js tests it.
'use strict';

function formFields(yaml) {
  const fields = [];
  let field = null;
  let block = null; // indent of the open `value: |` block
  for (const line of String(yaml).split('\n')) {
    const indent = line.length - line.trimStart().length;
    if (block !== null) {
      if (line.trim() === '' || indent > block) {
        field.value += `${line.slice(block + 2)}\n`;
        continue;
      }
      block = null;
    }
    const item = line.match(/^ {2}- type: (\w+)\s*$/);
    if (item) {
      field = { type: item[1], label: null, value: null };
      fields.push(field);
      continue;
    }
    const kv = field && line.match(/^( {4,})(label|value):\s?(.*)$/);
    if (!kv) continue;
    if (kv[2] === 'label') field.label = kv[3].replace(/^(["'])(.*)\1$/, '$2');
    else if (field.type === 'markdown') continue;
    else if (kv[3] === '|') {
      field.value = '';
      block = kv[1].length;
    } else field.value = kv[3];
  }
  return fields.filter((f) => f.type !== 'markdown');
}

function formBody(yaml, { crlf = false } = {}) {
  const body = formFields(yaml)
    .map((f) => `### ${f.label}\n\n${f.value ? f.value.trim() : '_No response_'}`)
    .join('\n\n');
  return crlf ? body.replace(/\n/g, '\r\n') : body;
}

module.exports = { formFields, formBody };
