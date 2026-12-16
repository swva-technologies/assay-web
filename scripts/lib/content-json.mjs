/* Content files as untrusted data (plan §7). Every JSON file under content/
   is read through readContentJson(), which refuses, before any format check
   runs:

   - a file larger than its limit;
   - a key that appears twice in one object: JSON.parse keeps the last, so a
     reviewer reading the first would approve text the site never shows;
   - nesting deeper than DEPTH;
   - in any key or string value, not only in the text fields the markup
     reads: a bidirectional override, an invisible format character, or a
     control character other than tab and newline. Such characters make
     what a reviewer reads differ from what the build uses (an id, a URL, a
     pattern), and a JSON escape (‮) hides them from a plain grep. */

export const LIMITS = {
  content: 256 * 1024, // an overlay, manifest, concept page or pointer
  derived: 2 * 1024 * 1024, // a snapshot the ingest writes
};
const DEPTH = 32;
const FORBIDDEN = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F؜​-‏‪-‮⁠-⁩﻿]/;

/** The forbidden character in `s`, as U+XXXX, or null. */
export function forbiddenCharacter(s) {
  const m = FORBIDDEN.exec(s);
  return m ? `U+${m[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}` : null;
}

/** Parses `text` as JSON with the checks above; throws an Error listing
    every problem, each prefixed with `path`. */
export function parseContentJson(text, path, { maxBytes = LIMITS.content } = {}) {
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > maxBytes) throw new Error(`${path}: ${bytes} bytes; the limit is ${maxBytes}`);
  const problems = [];
  let i = 0;
  const ws = () => { while (/[ \t\n\r]/.test(text[i] ?? '')) i += 1; };
  const fail = (what) => { throw new Error(`${path}: ${what} at offset ${i}`); };
  const string = (where) => {
    const m = /^"(?:[^"\\\u0000-\u001F]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/.exec(text.slice(i, i + maxBytes));
    if (!m) fail('malformed string');
    i += m[0].length;
    const s = JSON.parse(m[0]);
    const bad = forbiddenCharacter(s);
    if (bad) problems.push(`${where} contains ${bad}, a control, bidirectional or invisible character`);
    return s;
  };
  const value = (where, depth) => {
    if (depth > DEPTH) fail(`nesting deeper than ${DEPTH}`);
    ws();
    const c = text[i];
    if (c === '{') {
      i += 1;
      const out = {};
      const seen = new Set();
      ws();
      if (text[i] === '}') { i += 1; return out; }
      for (;;) {
        ws();
        if (text[i] !== '"') fail('expected a key');
        const key = string(`${where} key`);
        if (seen.has(key)) problems.push(`${where}: key ${JSON.stringify(key)} appears twice`);
        seen.add(key);
        ws();
        if (text[i] !== ':') fail('expected :');
        i += 1;
        // Own property even for "__proto__": the object never gains a prototype from data.
        Object.defineProperty(out, key, { value: value(`${where}.${key}`, depth + 1), enumerable: true, writable: true, configurable: true });
        ws();
        if (text[i] === ',') { i += 1; continue; }
        if (text[i] === '}') { i += 1; return out; }
        fail('expected , or }');
      }
    }
    if (c === '[') {
      i += 1;
      const out = [];
      ws();
      if (text[i] === ']') { i += 1; return out; }
      for (;;) {
        out.push(value(`${where}[${out.length}]`, depth + 1));
        ws();
        if (text[i] === ',') { i += 1; continue; }
        if (text[i] === ']') { i += 1; return out; }
        fail('expected , or ]');
      }
    }
    if (c === '"') return string(where);
    const m = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(text.slice(i, i + 400));
    if (!m) fail('unexpected character');
    i += m[0].length;
    return JSON.parse(m[0]);
  };
  const out = value('$', 0);
  ws();
  if (i !== text.length) fail('text after the value');
  if (problems.length) throw new Error(problems.map((p) => `${path}: ${p}`).join('\n'));
  return out;
}
