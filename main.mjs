// Bulk IBAN checksum validator: one candidate per line in,
// "<CC> VALID" / "<CC> INVALID" (or "XX INVALID") per line out.
// Single pass over the raw bytes: spaces dropped, letters uppercased,
// shape checked while scanning, mod-97 accumulated incrementally
// (digit: rem*10+d, letter: rem*100+value) over the rearranged string.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const codes = new Uint8Array(34); // normalized char codes, capped at max IBAN length
const VALID = Buffer.from(' VALID\n');
const INVALID = Buffer.from(' INVALID\n');
const XX = Buffer.from('XX INVALID\n');

function processBuffer(buf) {
  let out = Buffer.alloc(Math.max(1024, buf.length));
  let o = 0;
  const grow = (need) => {
    if (o + need <= out.length) return;
    const bigger = Buffer.alloc(Math.max(out.length * 2, o + need));
    out.copy(bigger, 0, 0, o);
    out = bigger;
  };
  const n = buf.length;
  let i = 0;
  while (i < n) {
    let len = 0;          // normalized length of this line
    let shapeOk = true;   // pattern CCdd[A-Z0-9]+ so far
    let c0 = 0, c1 = 0;   // first two normalized codes
    while (i < n) {
      let b = buf[i++];
      if (b === 10) break;              // newline ends the candidate
      if (b === 32 || b === 13) continue; // strip spaces (and CR of CRLF)
      if (b >= 97 && b <= 122) b -= 32; // uppercase
      if (len === 0) c0 = b; else if (len === 1) c1 = b;
      if (len < 34) codes[len] = b;
      if (len < 2) { if (b < 65 || b > 90) shapeOk = false; }
      else if (len < 4) { if (b < 48 || b > 57) shapeOk = false; }
      else if (!((b >= 48 && b <= 57) || (b >= 65 && b <= 90))) shapeOk = false;
      len++;
    }
    const ccOk = c0 >= 65 && c0 <= 90 && c1 >= 65 && c1 <= 90;
    let valid = false;
    if (shapeOk && len >= 15 && len <= 34) {
      let rem = 0;
      for (let k = 4; k < len; k++) {
        const b = codes[k];
        rem = b <= 57 ? (rem * 10 + b - 48) % 97 : (rem * 100 + b - 55) % 97;
      }
      for (let k = 0; k < 4; k++) {
        const b = codes[k];
        rem = b <= 57 ? (rem * 10 + b - 48) % 97 : (rem * 100 + b - 55) % 97;
      }
      valid = rem === 1;
    }
    grow(11);
    if (ccOk) {
      out[o++] = c0; out[o++] = c1;
      const tail = valid ? VALID : INVALID;
      tail.copy(out, o); o += tail.length;
    } else {
      XX.copy(out, o); o += XX.length;
    }
  }
  return out.subarray(0, o);
}

// Grader mode: every /input/<id>.in becomes /output/<id>.out
// (MAKEFUN_OUTPUT_DIR overrides the output directory when set).
// Otherwise: a file argument, or stdin, answered on stdout.
const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
let graderFiles = [];
try { graderFiles = readdirSync(inDir).filter((f) => f.endsWith('.in')); } catch { /* no input dir */ }
if (!process.argv[2] && graderFiles.length) {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  try { mkdirSync(outDir, { recursive: true }); } catch { /* already there */ }
  for (const f of graderFiles) {
    const result = processBuffer(readFileSync(join(inDir, f)));
    writeFileSync(join(outDir, f.slice(0, -3) + '.out'), result);
  }
} else {
  const input = process.argv[2] ? readFileSync(process.argv[2]) : readFileSync(0);
  process.stdout.write(processBuffer(input));
}
