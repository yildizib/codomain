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

// Masks fenced blocks, HTML comments and inline code, line by line, following CommonMark
// opener and closer rules. Masked text becomes spaces, so line endings and numbers hold.
// Inside a comment, a fence marker is literal; inline code wins over a comment marker that
// starts after it. Inline code keeps its text when keepCode is set (headings).
function mask(text, keepCode) {
  const literal = new Set();
  for (;;) {
    const { masked, open } = scan(text, keepCode, literal);
    if (open === null) return masked;
    // An unclosed comment hides nothing: its opener is literal, so the text is scanned again.
    literal.add(open);
  }
}

function scan(text, keepCode, literal) {
  let fence = null;
  let comment = false;
  let openAt = null;
  const masked = text
    .split(/(?<=\n)/)
    .map((line, lineNo) => {
      const body = line.replace(/\r?\n$/, "");
      const ending = line.slice(body.length);
      if (fence) {
        const container = blockquoteContent(body);
        if (fence.quoteDepth > 0 && container.depth < fence.quoteDepth) {
          // A fenced block cannot outlive the blockquote that contains it.
          fence = null;
        } else {
          const fenceBody = removeBlockquotes(body, fence.quoteDepth);
          if (closesFence(fenceBody, fence.marker)) fence = null;
          return " ".repeat(body.length) + ending;
        }
      }
      const container = blockquoteContent(body);
      const opener = comment ? null : container.content.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (opener && !(opener[1][0] === "`" && opener[2].includes("`"))) {
        fence = { marker: opener[1], quoteDepth: container.depth };
        return " ".repeat(body.length) + ending;
      }
      const chars = body.split("");
      const hide = (from, to) => chars.fill(" ", from, to);
      let i = 0;
      while (i < body.length) {
        if (comment) {
          const end = body.indexOf("-->", i);
          if (end < 0) {
            hide(i, body.length);
            break;
          }
          hide(i, end + 3);
          comment = false;
          i = end + 3;
        } else if (body.startsWith("<!--", i) && !literal.has(`${lineNo}:${i}`)) {
          hide(i, i + 4);
          comment = true;
          openAt = `${lineNo}:${i}`;
          i += 4;
        } else if (body[i] === "`") {
          const len = body.slice(i).match(/^`+/)[0].length;
          const close = body.slice(i + len).search(new RegExp("(?<!`)`{" + len + "}(?!`)"));
          if (close < 0) {
            i += len;
          } else {
            const end = i + len + close + len;
            if (!keepCode) hide(i, end);
            i = end;
          }
        } else {
          i++;
        }
      }
      return chars.join("") + ending;
    })
    .join("");
  return { masked, open: comment ? openAt : null };
}

// Remove blockquote container markers for fence parsing only. Ordinary quoted
// lines remain unchanged so links outside fenced code are still checked.
function blockquoteContent(body) {
  let content = body;
  let depth = 0;
  for (;;) {
    const marker = content.match(/^ {0,3}> ?/);
    if (!marker) return { content, depth };
    content = content.slice(marker[0].length);
    depth++;
  }
}

function removeBlockquotes(body, depth) {
  let content = body;
  for (let level = 0; level < depth; level++) {
    const marker = content.match(/^ {0,3}> ?/);
    if (!marker) break;
    content = content.slice(marker[0].length);
  }
  return content;
}

// A closing fence has 0-3 spaces, the opener's character, at least the opener's length, and nothing else but spaces or tabs.
function closesFence(body, fence) {
  const closer = body.match(/^ {0,3}(`+|~+)[ \t]*$/);
  return closer !== null && closer[1][0] === fence[0] && closer[1].length >= fence.length;
}

function headingsFor(source) {
  const used = new Map();
  const anchors = new Set();
  // Headings are read from the masked text, so fenced or commented lines are not anchors.
  for (const line of mask(source, true).split(/\r?\n/)) {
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
  const anchors = new Map([...contents].map(([f, t]) => [f, headingsFor(t)]));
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
    const source = contents.get(file);
    const text = mask(source, false);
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
