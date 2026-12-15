import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const checker = fileURLToPath(new URL("./check-doc-links.mjs", import.meta.url));

// Builds a temporary Git repository with docs/a.md (the markdown under test)
// and docs/b.md (a cross-file target). Returns the checker result.
function check(markdown, target = "# Target\n", extraFiles = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "doc-links-"));
  try {
    mkdirSync(path.join(dir, "docs"));
    writeFileSync(path.join(dir, "docs", "a.md"), markdown);
    writeFileSync(path.join(dir, "docs", "b.md"), target);
    for (const [name, content] of Object.entries(extraFiles)) {
      mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      writeFileSync(path.join(dir, name), content);
    }
    const init = spawnSync("git", ["init", "-q"], { cwd: dir });
    assert.equal(init.status, 0);
    spawnSync("git", ["add", "."], { cwd: dir });
    return spawnSync(process.execPath, [checker, dir], { encoding: "utf8" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("valid relative link passes", () => {
  assert.equal(check("[target](b.md)").status, 0);
});
test("missing file fails", () => {
  assert.match(check("[target](absent.md)").stderr, /docs\/a\.md:1: missing file: absent\.md/);
});
test("wrong filename case fails", () => {
  assert.match(check("[target](B.md)").stderr, /wrong filename case/);
});
test("wrong-case directory segment fails", () => {
  const files = { "docs/sub/c.md": "# C\n" };
  assert.equal(check("[c](sub/c.md)", undefined, files).status, 0);
  const result = check("[c](Sub/c.md)", undefined, files);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:1: wrong filename case: Sub\/c\.md/);
});
test("missing cross-file anchor fails", () => {
  assert.match(check("[target](b.md#absent)").stderr, /missing anchor/);
});
test("existing cross-file anchor passes", () => {
  assert.equal(check("[target](b.md#target)").status, 0);
});
test("missing same-file anchor fails", () => {
  const result = check("# Here\n\n[x](#absent)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:3: missing anchor: #absent/);
});
test("duplicate heading anchors use suffixes", () => {
  assert.equal(check("# Repeat\n\n# Repeat\n\n[x](#repeat-1)").status, 0);
});
test("duplicate heading suffixes are also resolved across files", () => {
  assert.equal(check("[x](b.md#repeat-1)", "# Repeat\n\n# Repeat\n").status, 0);
});
test("link inside a backtick fence is ignored", () => {
  assert.equal(check("```md\n[x](absent.md)\n```\n").status, 0);
});
test("link inside a tilde fence is ignored", () => {
  assert.equal(check("~~~md\n[x](absent.md)\n~~~\n").status, 0);
});
test("link inside inline code is ignored", () => {
  assert.equal(check("Use `[x](absent.md)` here.\n").status, 0);
});
test("link inside an HTML comment is ignored", () => {
  assert.equal(check("<!-- [x](absent.md) -->\n").status, 0);
});
test("missing image target fails", () => {
  assert.match(check("![pic](absent.png)").stderr, /missing file: absent\.png/);
});
test("link outside the repository root fails", () => {
  const result = check("[x](../../outside.md)");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing file: \.\.\/\.\.\/outside\.md/);
});
test("CRLF line endings are handled", () => {
  assert.equal(check("# Mine\r\n\r\n[t](b.md#target)\r\n[m](#mine)\r\n").status, 0);
  assert.equal(check("[t](absent.md)\r\n").status, 1);
});

// G1: headings inside fenced code and HTML comments are not anchors.
test("G1: heading inside a code fence is not an anchor", () => {
  const result = check("```sh\n# hidden\n```\n\n[x](#hidden)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:5: missing anchor: #hidden/);
});
test("G1: heading inside an HTML comment is not an anchor", () => {
  const result = check("<!--\n# hidden\n-->\n\n[x](#hidden)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:5: missing anchor: #hidden/);
});
test("G1: a fenced heading does not shift duplicate suffixes", () => {
  const result = check("```sh\n# Repeat\n```\n\n# Repeat\n\n[x](#repeat-1)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:7: missing anchor: #repeat-1/);
});

// G2: a malformed percent escape is reported as file:line and does not stop the run.
test("G2: malformed percent escape in a path is reported and the run continues", () => {
  const result = check("[x](%ZZ.md)\n[t](b.md)\n[y](absent.md)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:1: malformed link: %ZZ\.md/);
  assert.match(result.stderr, /docs\/a\.md:3: missing file: absent\.md/);
  assert.doesNotMatch(result.stderr, /internal failure/);
});
test("G2: malformed percent escape in an anchor is reported", () => {
  const result = check("[x](b.md#%ZZ)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:1: malformed link: b\.md#%ZZ/);
});

// G4: link and emphasis markup in a heading does not change its GitHub slug.
test("G4: link text in a heading produces the GitHub slug", () => {
  assert.equal(check("## [Foo](b.md) bar\n\n[x](#foo-bar)\n").status, 0);
});
test("G4: emphasis in a heading produces the GitHub slug", () => {
  assert.equal(check("## *Foo* bar\n\n[x](#foo-bar)\n").status, 0);
  assert.equal(check("## _Foo_ bar\n\n[x](#foo-bar)\n").status, 0);
});
test("G4: underscores inside a word are kept", () => {
  assert.equal(check("## foo_bar\n\n[x](#foo_bar)\n").status, 0);
});

// G5: the first construct to start (fence, inline code or HTML comment) wins; markers inside it are literal.
test("G5 F1: a comment marker inside a fence does not hide a later broken link", () => {
  const result = check("```md\n<!--\n```\n\n[bad](nope.md)\n\n-->\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:5: missing file: nope\.md/);
});
test("G5 F2: a comment marker inside inline code does not hide a later broken link", () => {
  const result = check("Use `<!--` here.\n\n[bad](nope.md)\n\n<!-- c -->\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:3: missing file: nope\.md/);
});
test("G5: a fence marker inside an HTML comment does not open a fence", () => {
  const result = check("<!--\n```\n-->\n\n[bad](nope.md)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:5: missing file: nope\.md/);
});
test("G5: an unclosed fence hides the rest of the file", () => {
  assert.equal(check("```md\n\n[x](absent.md)\n").status, 0);
});
test("G5: an unclosed HTML comment hides nothing", () => {
  const result = check("<!-- open\n\n[bad](nope.md)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:3: missing file: nope\.md/);
});
test("G5: a link inside a real multi-line comment is ignored", () => {
  assert.equal(check("<!--\n[x](absent.md)\n-->\n").status, 0);
});
test("G5: a single unmatched backtick does not hide a following link", () => {
  const result = check("A ` tick [x](absent.md)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:1: missing file: absent\.md/);
});

// G6: fences follow CommonMark opener and closer rules, line by line; a broken link after a fence is reported.
test("G6: an empty backtick fence does not hide the following link", () => {
  const result = check("```\n```\n\n[b](no.md)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:4: missing file: no\.md/);
});
test("G6: an empty tilde fence does not hide the following link", () => {
  const result = check("~~~\n~~~\n\n[b](no.md)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:4: missing file: no\.md/);
});
test("G6: an empty fence with CRLF line endings does not hide the following link", () => {
  const result = check("```\r\n```\r\n\r\n[b](no.md)\r\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:4: missing file: no\.md/);
});
test("G6: a closer with an info string does not close the fence", () => {
  const result = check("```md\n``` js\nb\n```\n\n[b](no.md)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:6: missing file: no\.md/);
});
test("G6: a backtick info string containing a backtick is not a fence", () => {
  const result = check("``` a`b\n\n[b](no.md)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:3: missing file: no\.md/);
});
test("G6: an empty fence inside a list item does not hide the following link", () => {
  const result = check("* x\n  ```\n  ```\n\n[b](no.md)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:5: missing file: no\.md/);
});
test("G6: a closer longer than the opener closes the fence", () => {
  const result = check("```\nx\n````\n\n[b](no.md)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:5: missing file: no\.md/);
});
test("G6: a closer with trailing spaces closes the fence", () => {
  const result = check("```\n[x](absent.md)\n```   \n\n[b](no.md)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:5: missing file: no\.md/);
  assert.doesNotMatch(result.stderr, /absent/);
});
test("G6: a tilde run inside a backtick fence does not close it", () => {
  const result = check("```\n~~~\n```\n\n[b](no.md)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:5: missing file: no\.md/);
});
test("G6: a shorter backtick run inside a longer fence does not close it", () => {
  const result = check("````\n```\n[x](absent.md)\n````\n\n[b](no.md)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:6: missing file: no\.md/);
  assert.doesNotMatch(result.stderr, /absent/);
});
test("G6: two empty fences in a row each leave a following broken link reported", () => {
  const result = check("```\n```\n[b](no.md)\n```\n```\n[c](no2.md)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:3: missing file: no\.md/);
  assert.match(result.stderr, /docs\/a\.md:6: missing file: no2\.md/);
});
test("G6: a fence at end of file without a trailing newline is handled", () => {
  const result = check("[b](no.md)\n```\n```");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:1: missing file: no\.md/);
});
test("G6: a link inside a fence stays ignored", () => {
  assert.equal(check("```\n[x](absent.md)\n```\n").status, 0);
});

// G7: fences inside blockquote containers hide code but not links outside them.
test("G7: a quoted fence hides example links but checks a following quoted link", () => {
  const result = check("> ```text\n> [example](missing.md)\n> ```\n> [real](absent.md)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:4: missing file: absent\.md/);
  assert.doesNotMatch(result.stderr, /missing\.md/);
});
test("G7: headings in a quoted fence are not anchors for a following quoted link", () => {
  const result = check("> ```md\n> # hidden\n> ```\n\n# visible\n\n[valid](#visible)\n[link](#hidden)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:8: missing anchor: #hidden/);
  assert.doesNotMatch(result.stderr, /missing anchor: #visible/);
});
test("G7: nested quoted fences inside a list hide code and check following links", () => {
  const result = check(
    "> - item\n>   > ```js\n>   > [example](missing.md)\n>   > ```\n>   > [real](absent.md)\n",
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:5: missing file: absent\.md/);
  assert.doesNotMatch(result.stderr, /missing\.md/);
});
test("G7: leaving a blockquote closes its unclosed fenced-code container", () => {
  const result = check("> ```text\n> [example](missing.md)\n[real](absent.md)\n");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /docs\/a\.md:3: missing file: absent\.md/);
  assert.doesNotMatch(result.stderr, /missing\.md/);
});

// Internal failure: the checker must exit 2, not 1, when it cannot read the repository.
test("internal failure outside a Git repository exits 2", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "doc-links-nogit-"));
  try {
    const result = spawnSync(process.execPath, [checker, dir], { encoding: "utf8" });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /internal failure/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
