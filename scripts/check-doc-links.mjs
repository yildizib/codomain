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

// One left-to-right scan: a fence (at line start), an HTML comment or an inline code span
// blanks its own text, so a marker inside an earlier construct is literal. Newlines are kept
// so line numbers hold. Inline code keeps its text when keepCode is set (headings).
const markup = /(?<![^\n])[ ]{0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n {0,3}\1[^\n]*|$)|<!--[\s\S]*?-->|(?<!`)(`+)(?!`)[^\n]*?(?<!`)\2(?!`)/g;
function mask(text, keepCode) {
  return text.replace(markup, (m, fence, code) => (keepCode && code !== undefined ? m : m.replace(/[^\n]/g, " ")));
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
