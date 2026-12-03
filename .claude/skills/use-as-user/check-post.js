#!/usr/bin/env node
// `node .claude/skills/use-as-user/check-post.js < draft.md`
//
// The last look before a user pass's results reach GitHub (the repo is public).
// It redacts the known secret shapes, with the command log's own patterns, then
// refuses the text if anything that could identify the test account or the
// project is still in it. Prints the redacted text; exit 1 names what was left.

const { redact } = require('../../hooks/command-log');

/** What must never be posted, even redacted: label → test. */
function leftovers(text, env = process.env) {
  const found = [];
  const email = env.JAMLY_TEST_EMAIL;
  if (email && text.toLowerCase().includes(email.toLowerCase())) found.push('the test email');
  if (/supabase\.co\b/i.test(text)) found.push('a supabase.co address');
  if (/\beyJ[A-Za-z0-9_-]{8,}/.test(text)) found.push('a JWT (eyJ…)');
  if (/\bsb_[A-Za-z0-9_]{6,}/.test(text)) found.push('a Supabase key (sb_…)');
  return found;
}

function check(text, env = process.env) {
  const redacted = redact(text);
  return { redacted, left: leftovers(redacted, env) };
}

if (require.main === module) {
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (c) => (raw += c));
  process.stdin.on('end', () => {
    const { redacted, left } = check(raw);
    if (left.length > 0) {
      process.stderr.write(`check-post: not safe to post, it still holds ${left.join(', ')}\n`);
      process.exit(1);
    }
    process.stdout.write(redacted);
  });
}

module.exports = { check, leftovers };
