// Turns what V8 recorded into the lines of the original files that ran, and those that never did.
import { eachMapping, TraceMap } from '@jridgewell/trace-mapping';

// What one recording knows about a place. The highest answer of all recordings counts: a recording
// in which nobody called the function says nothing about its parts, and neither does one in which V8
// only noted that the function was called.
const NOT_CALLED = 0;
const CALLED = 1;
const SKIPPED = 2;
const RAN = 3;

/**
 * Every place in a file that the compiler turned into code, by line and column, and what is known
 * about it. Types and comments have none, so they never count.
 *
 * @typedef {Map<string, Map<number, Map<number, number>>>} Places
 */

/**
 * Adds what one script ran. Add the same build as often as it was recorded. Another build needs
 * places of its own, because its source map may name other columns.
 *
 * @param {Places} places
 * @param {{ functions: import('node:inspector').Profiler.FunctionCoverage[], code: string, map: object, pathOf: (source: string) => string | null }} script
 */
export function addScript(places, { functions, code, map, pathOf }) {
  const lineStarts = [0];
  for (const line of code.split('\n')) lineStarts.push(lineStarts.at(-1) + line.length + 1);
  const known = new Uint8Array(code.length + 1);
  // An inner range corrects the one around it, so it has to come later.
  const ranges = functions
    .flatMap(({ ranges: [whole, ...parts], isBlockCoverage }) => [
      { ...whole, knows: whole.count === 0 ? NOT_CALLED : isBlockCoverage ? RAN : CALLED },
      ...parts.map((part) => ({ ...part, knows: part.count === 0 ? SKIPPED : RAN })),
    ])
    .sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
  for (const { startOffset, endOffset, knows } of ranges) known.fill(knows, startOffset, endOffset);

  const paths = new Map();
  eachMapping(new TraceMap(map), (mapping) => {
    const { source, originalLine, originalColumn } = mapping;
    if (source === null) return;
    if (!paths.has(source)) paths.set(source, pathOf(source));
    const path = paths.get(source);
    if (path === null) return;
    // The compiler may point to the space in front of the code it means.
    let offset = lineStarts[mapping.generatedLine - 1] + mapping.generatedColumn;
    while (/\s/.test(code[offset] ?? '')) offset++;
    // The end of a block may point back to the last statement in it.
    if (code[offset] === '}') return;
    if (!places.has(path)) places.set(path, new Map());
    const lines = places.get(path);
    if (!lines.has(originalLine)) lines.set(originalLine, new Map());
    const columns = lines.get(originalLine);
    columns.set(originalColumn, Math.max(known[offset], columns.get(originalColumn) ?? NOT_CALLED));
  });
}

/**
 * A bracket or a closing tag may count with what is before it or with what is behind it. No build says
 * where a `finally` block begins.
 */
const WORD = /^(?!<\/|finally \{)[\w$'"`<]/;
/** What comes behind these is a choice inside an expression, such as the fallback in `?? []`. */
const CHOICE = /(\?\?|\|\||&&|\?|^\s*:|\s\?\s.*:)[\s{[]*$/;

/** Whether an expression ends in this text, as the condition does in `b) return`. */
function hasEnded(text) {
  let depth = 0;
  for (const sign of text) {
    if ('([{'.includes(sign)) depth++;
    if (')]}'.includes(sign)) depth--;
    if (depth < 0 || (depth === 0 && ',;'.includes(sign))) return true;
  }
  return false;
}

/** The lines of imports and re-exports, where a bundler may point to when it runs what was imported. */
function importLines(text) {
  const imports = new Set();
  let isInside = false;
  for (const [index, line] of text.entries()) {
    isInside ||= /^(import\b(?!\()|export\s*[*{])/.test(line);
    if (isInside) imports.add(index + 1);
    if (/;\s*$/.test(line)) isInside = false;
  }
  return imports;
}

/**
 * Whether each line ran. One that ran only in part did not: nobody pressed the button in
 * `onClick={() => save()}`, or the `return` in `if (!file) return;` never happened. A choice inside
 * an expression is let through, because the compiler asks for many that never happen. One with a line
 * of its own counts.
 *
 * @param {Map<number, Map<number, number>>} lines
 * @param {string[]} text
 * @returns {Map<number, boolean>}
 */
export function reachedLines(lines, text) {
  const reached = new Map();
  const imports = importLines(text);
  for (const [number, columns] of [...lines].sort(([a], [b]) => a - b)) {
    const line = text[number - 1] ?? '';
    if (imports.has(number)) continue;
    const words = [...columns]
      .filter(([column]) => WORD.test(line.slice(column)))
      .map(([column, knows]) => [column, knows === RAN || knows === CALLED])
      .sort(([a], [b]) => a - b);
    if (words.length === 0) continue;
    let choice = null;
    const isMissed = words.some(([column, hasRun], index) => {
      if (hasRun) choice = null;
      else if (index > 0 && CHOICE.test(line.slice(0, column))) choice = column;
      else return choice === null || hasEnded(line.slice(choice, column));
      return false;
    });
    reached.set(number, !isMissed);
  }
  return reached;
}
