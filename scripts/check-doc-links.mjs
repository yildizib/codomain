import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();

// GitHub slug of a heading: drops HTML, code spans, link destinations and
// emphasis markers (underscores only at word boundaries, so foo_bar is kept).
function slugHeading(text) {
  return text
    .toLowerCase()
    .replace(/<[^>]*>/g, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, "")
    .replace(/[^\p{L}\p{N}_\-\s]/gu, "")
    .trim()
    .replace(/\s/g, "-");
}

// A tab may be only partly consumed by a container prefix. Keep its remaining
// columns separate from the source offset instead of expanding the source text.
function consumeIndentColumn(body, cursor) {
  if (cursor.remaining === 0) {
    const character = body[cursor.offset];
    if (character !== " " && character !== "\t") return false;
    cursor.offset++;
    cursor.remaining = character === "\t" ? 4 - (cursor.column % 4) : 1;
  }
  cursor.remaining--;
  cursor.column++;
  return true;
}

function consumeQuote(body, cursor) {
  const next = { ...cursor };
  for (let indent = 0; indent < 3; indent++) {
    if (!consumeIndentColumn(body, next)) break;
  }
  if (next.remaining || body[next.offset] !== ">") return false;
  next.offset++;
  next.column++;
  consumeIndentColumn(body, next);
  Object.assign(cursor, next);
  return true;
}

function logicalContent(body, cursor) {
  return " ".repeat(cursor.remaining) + body.slice(cursor.offset);
}

// Only block-leading whitespace is normalized, and only for classification.
// Source offsets and all text passed to the link checker remain unchanged.
function blockContent(body, cursor) {
  const next = { ...cursor };
  while (consumeIndentColumn(body, next)) {}
  return {
    text: " ".repeat(next.column - cursor.column) + body.slice(next.offset),
    contentOffset: next.offset,
  };
}

function consumeListMarker(body, cursor) {
  const next = { ...cursor };
  for (let indent = 0; indent < 3; indent++) {
    if (!consumeIndentColumn(body, next)) break;
  }
  if (next.remaining) return null;
  const marker = body.slice(next.offset).match(/^(?:[*+-]|\d{1,9}[.)])(?=[ \t]|$)/);
  if (!marker) return null;
  next.offset += marker[0].length;
  next.column += marker[0].length;
  const afterMarker = { ...next };
  let padding = 0;
  while (padding < 5 && consumeIndentColumn(body, next)) padding++;
  // Five or more columns are content indentation, not marker padding.
  if (padding > 4) {
    Object.assign(next, afterMarker);
    consumeIndentColumn(body, next);
  } else if (padding === 0) {
    next.column++;
  }
  const width = next.column - cursor.column;
  Object.assign(cursor, next);
  return { type: "list", width };
}

function continueList(body, cursor, width) {
  const next = { ...cursor };
  if (/^[ \t]*$/.test(logicalContent(body, next))) {
    while (consumeIndentColumn(body, next)) {}
    Object.assign(cursor, next);
    return true;
  }
  for (let i = 0; i < width; i++) {
    if (!consumeIndentColumn(body, next)) return false;
  }
  Object.assign(cursor, next);
  return true;
}

function closesFence(body, fence) {
  const closer = body.match(/^ {0,3}(`+|~+)[ \t]*$/);
  return closer !== null && closer[1][0] === fence[0] && closer[1].length >= fence.length;
}

function openingFence(content) {
  const opener = content.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
  if (!opener || (opener[1][0] === "`" && opener[2].includes("`"))) return null;
  return opener[1];
}

function isThematicBreak(content) {
  return /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(content);
}

function isLazyParagraphContinuation(body, cursor) {
  const content = blockContent(body, cursor).text;
  if (/^[ \t]*$/.test(content)) return false;
  if (isThematicBreak(content) || openingFence(content) || /^ {0,3}(?:>|#{1,6}(?:[ \t]|$))/.test(content)) return false;
  return consumeListMarker(body, { ...cursor }) === null;
}

// The block scan owns container and fence lifetime. Both consumers receive
// source-aligned masks; heading content also records its logical start.
function scanDocument(source) {
  const literalComments = new Set();
  for (;;) {
    const result = scanBlocks(source, literalComments);
    if (result.openComment === null) return result;
    literalComments.add(result.openComment);
  }
}

// Inline constructs are matched within one logical paragraph, including soft
// line breaks. Position entries map every character back to the source.
function maskInlineParagraph(source, parts, comment, literalComments, hide) {
  let text = "";
  const positions = [];
  for (const part of parts) {
    for (let i = part.start; i < part.end; i++) {
      text += source[i];
      positions.push(i);
    }
    text += "\n";
    positions.push(null);
  }
  const hideRange = (start, end, both) => {
    for (let i = start; i < end; i++) {
      if (positions[i] !== null) hide(positions[i], positions[i] + 1, both);
    }
  };
  for (let i = 0; i < text.length;) {
    if (comment !== null) {
      const end = text.indexOf("-->", i);
      const until = end < 0 ? text.length : end + 3;
      hideRange(i, until, true);
      i = until;
      if (end >= 0) comment = null;
    } else if (text.startsWith("<!--", i) && !literalComments.has(positions[i])) {
      comment = positions[i];
      hideRange(i, i + 4, true);
      i += 4;
    } else if (text[i] === "`") {
      let escapes = 0;
      for (let j = i - 1; j >= 0 && text[j] === "\\"; j--) escapes++;
      const length = text.slice(i).match(/^`+/)[0].length;
      if (escapes % 2) {
        i += length;
        continue;
      }
      let end = i + length;
      let closed = false;
      while (end < text.length) {
        const next = text.indexOf("`", end);
        if (next < 0) break;
        const run = text.slice(next).match(/^`+/)[0].length;
        if (run === length) {
          hideRange(i, next + run, false);
          end = next + run;
          closed = true;
          break;
        }
        end = next + run;
      }
      i = closed ? end : i + length;
    } else {
      i++;
    }
  }
  return comment;
}

function scanBlocks(source, literalComments) {
  const links = source.split("");
  const headings = source.split("");
  const headingLines = [];
  const containers = [];
  let fence = null;
  let paragraph = [];
  let comment = null;
  let offset = 0;
  let indented = false;

  function hide(from, to, both = true) {
    for (let i = from; i < to; i++) {
      if (source[i] === "\n" || source[i] === "\r") continue;
      links[i] = " ";
      if (both) headings[i] = " ";
    }
  }

  function flushParagraph() {
    if (!paragraph.length) return;
    comment = maskInlineParagraph(source, paragraph, comment, literalComments, hide);
    paragraph = [];
  }

  for (const line of source.split(/(?<=\n)/)) {
    const body = line.replace(/\r?\n$/, "");
    const cursor = { offset: 0, column: 0, remaining: 0 };
    let matched = 0;
    for (; matched < containers.length; matched++) {
      const container = containers[matched];
      const ok = container.type === "quote"
        ? consumeQuote(body, cursor)
        : continueList(body, cursor, container.width);
      if (!ok) break;
    }
    const lazy = matched < containers.length && paragraph.length > 0 && !fence && !indented
      && isLazyParagraphContinuation(body, cursor);
    if (matched < containers.length && !lazy) {
      flushParagraph();
      containers.length = matched;
      fence = null;
      indented = false;
    }

    // An active fence accepts only its existing path; its content cannot open
    // nested containers. A failed path above reprocesses this same line.
    if (fence) {
      if (closesFence(blockContent(body, cursor).text, fence)) fence = null;
      hide(offset, offset + body.length);
      offset += line.length;
      continue;
    }
    let entered = false;
    while (!lazy) {
      const next = { ...cursor };
      if (consumeQuote(body, next)) {
        flushParagraph();
        Object.assign(cursor, next);
        containers.push({ type: "quote" });
        entered = true;
        continue;
      }
      if (isThematicBreak(blockContent(body, next).text)) break;
      const list = consumeListMarker(body, next);
      if (!list) break;
      flushParagraph();
      Object.assign(cursor, next);
      containers.push(list);
      entered = true;
    }
    if (entered) indented = false;
    const block = blockContent(body, cursor);
    const content = block.text;
    const blank = /^[ \t]*$/.test(content);
    const opener = openingFence(content);
    const heading = /^ {0,3}#{1,6}(?:[ \t]+|$)/.test(content);
    const thematicBreak = isThematicBreak(content);
    const codeIndent = /^(?: {4}|\t)/.test(content);
    if (blank || opener || heading || thematicBreak || (codeIndent && (!paragraph.length || indented))) {
      flushParagraph();
    }
    if (comment === null && opener) {
      fence = opener;
      indented = false;
      hide(offset, offset + body.length);
    } else if (comment === null && codeIndent && (indented || (!paragraph.length && !heading))) {
      indented = true;
      hide(offset, offset + body.length);
    } else {
      if (!blank) indented = false;
      if (heading && comment === null) {
        headingLines.push({ start: offset + block.contentOffset, end: offset + body.length });
      }
      paragraph.push({ start: offset + cursor.offset, end: offset + body.length });
      if (blank || heading || thematicBreak) flushParagraph();
    }
    offset += line.length;
  }
  flushParagraph();
  return { links: links.join(""), headings: headings.join(""), headingLines, openComment: comment };
}

function headingsFor(document) {
  const used = new Map();
  const anchors = new Set();
  // Headings are read from the masked text, so fenced or commented lines are not anchors.
  for (const { start, end } of document.headingLines) {
    const line = document.headings.slice(start, end);
    const match = line.match(/^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
    if (!match) continue;
    const slug = slugHeading(match[1]);
    const count = used.get(slug) ?? 0;
    anchors.add(count ? `${slug}-${count}` : slug);
    used.set(slug, count + 1);
  }
  return anchors;
}

function caseCorrectPath(base, target) {
  const absolute = path.resolve(base, target);
  const relative = path.relative(root, absolute);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return { exists: false };
  let current = root;
  for (const part of relative.split(path.sep).filter(Boolean)) {
    let entries;
    try {
      entries = readdirSync(current);
    } catch {
      return { exists: false };
    }
    if (!entries.includes(part)) return { exists: false, wrongCase: entries.some((e) => e.toLowerCase() === part.toLowerCase()) };
    current = path.join(current, part);
  }
  try {
    return { exists: statSync(current).isFile(), path: current };
  } catch {
    return { exists: false };
  }
}

function run() {
  const files = execFileSync("git", ["ls-files", "-z", "--", "*.md"], { cwd: root })
    .toString("utf8").split("\0").filter(Boolean);
  const contents = new Map(files.map((f) => [path.resolve(root, f), readFileSync(path.resolve(root, f), "utf8")]));
  const documents = new Map([...contents].map(([f, t]) => [f, scanDocument(t)]));
  const anchors = new Map([...documents].map(([f, document]) => [f, headingsFor(document)]));
  const decode = (value) => {
    try {
      return decodeURIComponent(value);
    } catch {
      return null;
    }
  };
  const errors = [];

  for (const relFile of files) {
    const file = path.resolve(root, relFile);
    const text = documents.get(file).links;
    const lines = text.split(/\r?\n/);
    const links = /!?\[[^\]]*\]\((?:<([^>]+)>|((?:\\.|[^()\s])*(?:\([^)]*\)(?:\\.|[^()\s])*)*))(?:(?:\s+["'][^"']*["'])?)\)/g;
    for (let n = 0; n < lines.length; n++) {
      for (const match of lines[n].matchAll(links)) {
        const dest = (match[1] ?? match[2] ?? "").replace(/\\([()\\])/g, "$1");
        if (/^(?:https?:|mailto:)/i.test(dest)) continue;
        const hashAt = dest.indexOf("#");
        const pathname = decode(hashAt < 0 ? dest : dest.slice(0, hashAt));
        const anchor = hashAt < 0 ? "" : decode(dest.slice(hashAt + 1));
        if (pathname === null || anchor === null) {
          errors.push(`${relFile}:${n + 1}: malformed link: ${dest}`);
          continue;
        }
        let target = file;
        if (pathname) {
          const checked = caseCorrectPath(path.dirname(file), pathname);
          if (!checked.exists) {
            errors.push(`${relFile}:${n + 1}: ${checked.wrongCase ? "wrong filename case" : "missing file"}: ${pathname}`);
            continue;
          }
          target = checked.path;
        }
        if (anchor && target.toLowerCase().endsWith(".md") && !anchors.get(target)?.has(anchor)) {
          errors.push(`${relFile}:${n + 1}: missing anchor: #${anchor}`);
        }
      }
    }
  }
  for (const error of errors) console.error(error);
  return errors.length ? 1 : 0;
}

try {
  process.exitCode = run();
} catch (error) {
  console.error(`check-doc-links internal failure: ${error?.message ?? error}`);
  process.exitCode = 2;
}
