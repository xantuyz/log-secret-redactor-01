// CommonJS require, not an import: a typeless main.ts with import syntax
// is reparsed as an ES module, which costs start-up time on every run.
const { readdirSync, readFileSync, writeFileSync } = require('node:fs');

// The harness puts exactly one file in /input and expects the sanitized
// text in /output under the same id with a .out suffix. The input is
// valid UTF-8 and every character the three patterns can match is ASCII,
// so the text is handled as latin1: each byte becomes one code unit, the
// patterns see exactly the ASCII bytes they would see in the decoded
// text, and writing latin1 puts every untouched byte back unchanged.
const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir)[0];
let text = readFileSync(inDir + '/' + name, 'latin1');

// Pass 1, keys. [-\w] is the brief's [A-Za-z0-9_-] (\w without the u
// flag is [A-Za-z0-9_]); the non-capturing group changes nothing else.
text = text.replace(/(?:sk|pk|mfk)_[-\w]{12,}/g, '[KEY]');

// Pass 2, emails, as a hand scanner instead of the brief's regex
// /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g. The regex is
// quadratic on long runs of local-part characters with no '@' after
// them (it retries from every position), which dominates the run time
// on real logs. This scanner anchors on '@' and is linear, while
// taking exactly the matches the regex takes:
//   - the local part is the maximal run of local characters ending
//     just before the '@', never starting before the previous match's
//     end (the regex's leftmost start for this '@');
//   - the domain part ends at the rightmost dot that still has two
//     letters after it, with at least one domain character before
//     that dot (the regex's greedy domain giving back characters),
//     and the match then takes every consecutive letter after the dot;
//   - after a match the search resumes right after it, and an '@'
//     whose local part is empty or whose domain has no such dot is
//     passed over, exactly as the regex's left-to-right search does.
const LOCAL = new Uint8Array(256);
const DOMAIN = new Uint8Array(256);
const LETTER = new Uint8Array(256);
for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._%+-') LOCAL[c.charCodeAt(0)] = 1;
for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.-') DOMAIN[c.charCodeAt(0)] = 1;
for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz') LETTER[c.charCodeAt(0)] = 1;

function redactEmails(t) {
  const n = t.length;
  let parts = null;
  let lastEnd = 0;
  let copied = 0;
  let p = t.indexOf('@');
  while (p !== -1) {
    let s = p;
    while (s > lastEnd && LOCAL[t.charCodeAt(s - 1)]) s--;
    if (s < p) {
      let e = p + 1;
      while (e < n && DOMAIN[t.charCodeAt(e)]) e++;
      let q = -1;
      for (let i = p + 2; i < e - 2; i++) {
        if (t.charCodeAt(i) === 46 && LETTER[t.charCodeAt(i + 1)] && LETTER[t.charCodeAt(i + 2)]) q = i;
      }
      if (q !== -1) {
        let m = q + 3;
        while (m < n && LETTER[t.charCodeAt(m)]) m++;
        if (parts === null) parts = [];
        parts.push(t.slice(copied, s), '[EMAIL]');
        copied = m;
        lastEnd = m;
        p = t.indexOf('@', m);
        continue;
      }
    }
    p = t.indexOf('@', p + 1);
  }
  if (parts === null) return t;
  parts.push(t.slice(copied));
  return parts.join('');
}

text = redactEmails(text);

// Pass 3, cards. The brief's (?:\d{4}[- ]?){3}\d{4} unrolled; the
// separator choices and the word boundaries are the same.
text = text.replace(/\b\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{4}\b/g, '[CARD]');

writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', text, 'latin1');
