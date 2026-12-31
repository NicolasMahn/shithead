// Turns what V8 recorded into the lines of the original files that ran, and those that never did.
// The same file as in NicolasMahn/butler, which has the test for it.
import { eachMapping, TraceMap } from '@jridgewell/trace-mapping';

/**
 * Every place in a file that the compiler turned into code, by line and column, and whether it ran.
 * Types and comments have none, so they never count.
 *
 * @typedef {Map<string, Map<number, Map<number, boolean>>>} Places
 */

/**
 * Adds what one script ran. Add the same build as often as it was recorded: a place ran if it did
 * once. Another build needs places of its own, because its source map may name other columns.
 *
 * @param {Places} places
 * @param {{ functions: import('node:inspector').Profiler.FunctionCoverage[], map: object, lineLengths: number[], pathOf: (source: string) => string | null }} script
 */
export function addScript(places, { functions, map, lineLengths, pathOf }) {
  const lineStarts = [0];
  for (const length of lineLengths) lineStarts.push(lineStarts.at(-1) + length + 1);
  const ran = new Uint8Array(lineStarts.at(-1) + 1);
  // An inner range corrects the one around it, so it has to come later.
  const ranges = functions
    .flatMap((fn) => fn.ranges)
    .sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
  for (const { startOffset, endOffset, count } of ranges)
    ran.fill(count > 0 ? 1 : 0, startOffset, endOffset);

  const paths = new Map();
  eachMapping(new TraceMap(map), (mapping) => {
    const { source, originalLine, originalColumn } = mapping;
    if (source === null) return;
    if (!paths.has(source)) paths.set(source, pathOf(source));
    const path = paths.get(source);
    if (path === null) return;
    if (!places.has(path)) places.set(path, new Map());
    const lines = places.get(path);
    if (!lines.has(originalLine)) lines.set(originalLine, new Map());
    const columns = lines.get(originalLine);
    const hasRun = ran[lineStarts[mapping.generatedLine - 1] + mapping.generatedColumn] === 1;
    columns.set(originalColumn, hasRun || columns.get(originalColumn) === true);
  });
}

/** A bracket or a closing tag may count with what is before it or with what is behind it. */
const WORD = /^(?!<\/)[\w$'"`<]/;
/** What comes behind these is a choice inside an expression, such as the fallback in `?? []`. */
const CHOICE = /(\?\?|\|\||&&|\?|(?<!^\s*(case\b.*|default)):)\s*$/;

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
 * an expression is let through, because the compiler asks for many that never happen.
 *
 * @param {Map<number, Map<number, boolean>>} lines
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
      .sort(([a], [b]) => a - b);
    if (words.length === 0) continue;
    const isMissed = words.some(
      ([column, hasRun], index) =>
        !hasRun && (index === 0 || (words[index - 1][1] && !CHOICE.test(line.slice(0, column)))),
    );
    reached.set(number, !isMissed);
  }
  return reached;
}
