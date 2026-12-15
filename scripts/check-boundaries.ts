import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, posix } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const serverPackages =
  /^(?:@nestjs\/|(?:typeorm|pg|bullmq|ioredis|redis)(?:\/|$))/;
const workspacePackage = /^@codomain\/([^/]+)(?:\/(.*))?$/;
const appNames = new Set(["web", "api", "mcp", "worker"]);

function importPath(path: string, name: string): string {
  if (name.startsWith(".")) return posix.normalize(`${dirname(path)}/${name}`);
  const match = workspacePackage.exec(name);
  const owner = match?.[1];
  if (!owner) return "";
  const subpath = match?.[2] ?? "index";
  if (appNames.has(owner)) return `apps/${owner}/${subpath}`;
  if (owner === "contracts") return `contracts/${subpath}`;
  if (owner === "bootstrap") return `packages/bootstrap/${subpath}`;
  return `modules/${owner}/src/${subpath}`;
}

const layerOrder = new Map([
  ["domain", 0],
  ["application", 1],
  ["infrastructure", 2],
]);

function moduleCycle(
  dependencies: ReadonlyMap<string, ReadonlySet<string>>,
): string[] | undefined {
  const visiting = new Set<string>();
  const visited = new Set<string>();
  function visit(name: string): string[] | undefined {
    if (visiting.has(name)) {
      const path = [...visiting];
      return [...path.slice(path.indexOf(name)), name];
    }
    if (visited.has(name)) return;
    visiting.add(name);
    for (const dependency of dependencies.get(name) ?? []) {
      const cycle = visit(dependency);
      if (cycle) return cycle;
    }
    visiting.delete(name);
    visited.add(name);
  }
  for (const name of dependencies.keys()) {
    const cycle = visit(name);
    if (cycle) return cycle;
  }
}

export function inspectWorkspace(
  files: ReadonlyArray<{ path: string; content: string }>,
): string[] {
  const dependencies = new Map<string, Set<string>>();
  const findings = files.flatMap(({ path, content }) =>
    inspectSource(path, content, (owner, dependency) => {
      const outgoing = dependencies.get(owner) ?? new Set<string>();
      outgoing.add(dependency);
      dependencies.set(owner, outgoing);
    }),
  );
  const cycle = moduleCycle(dependencies);
  if (cycle) findings.push(`Module dependency cycle: ${cycle.join(" -> ")}`);
  return findings;
}
const rawSql =
  /^\s*(?:(?:select|insert\s+into|update|delete\s+from|alter|create|drop|truncate|grant|revoke|with)\s+|(?:begin|commit|rollback)\s*;)/i;
const sqlMethods = new Set([
  "query",
  "sql",
  "where",
  "andWhere",
  "orWhere",
  "having",
  "andHaving",
  "orHaving",
  "onConflict",
  "Raw",
]);

export function inspectSource(
  path: string,
  content: string,
  recordDependency?: (owner: string, dependency: string) => void,
): string[] {
  const source = ts.createSourceFile(
    path,
    content,
    ts.ScriptTarget.Latest,
    true,
  );
  const findings: string[] = [];
  const [root, owner = "", , sourceLayer = ""] = path.split("/");
  const sourceRank =
    root === "modules" ? layerOrder.get(sourceLayer) : undefined;
  const migration = /(?:^|\/)migrations?\//.test(path);

  function report(node: ts.Node, message: string): void {
    const { line } = source.getLineAndCharacterOfPosition(
      node.getStart(source),
    );
    findings.push(`${path}:${line + 1}: ${message}`);
  }

  function inspectImport(node: ts.StringLiteralLike): void {
    const name = node.text;
    const targetPath = importPath(path, name);
    const [targetRoot, targetOwner = "", , targetLayer = ""] =
      targetPath.split("/");
    const external = !targetPath;
    const serverInternal =
      targetRoot === "apps" ||
      targetRoot === "modules" ||
      targetRoot === "packages";
    if (
      (path.startsWith("apps/web/") || root === "contracts") &&
      ((serverInternal && !(targetRoot === "apps" && targetOwner === "web")) ||
        (root === "contracts" && targetRoot === "apps") ||
        serverPackages.test(name))
    ) {
      report(node, "web and public contracts must not import server modules");
      return;
    }
    if (targetRoot === "apps" && (root !== "apps" || owner !== targetOwner)) {
      report(
        node,
        "application entry points must not be imported across workspace boundaries",
      );
      return;
    }
    if (targetRoot === "modules") {
      const sameModule = root === "modules" && owner === targetOwner;
      const moduleName = `@codomain/${targetOwner}`;
      if (root === "modules" && !sameModule)
        recordDependency?.(owner, targetOwner);
      const allowedEntry =
        name === moduleName ||
        (root === "apps" && name === `${moduleName}/composition`);
      if (!sameModule && !allowedEntry) {
        report(
          node,
          "use the module's explicit public entry point instead of internal files",
        );
      }
      if (root === "packages") {
        report(node, "technical packages must not depend on business modules");
      }
    }
    if (
      sourceRank === 0 &&
      (external ||
        targetRoot !== "modules" ||
        owner !== targetOwner ||
        targetLayer !== "domain")
    ) {
      report(
        node,
        "domain must remain independent of frameworks, other modules and outer layers",
      );
    }
    if (
      sourceRank === 1 &&
      (serverPackages.test(name) ||
        targetRoot === "packages" ||
        (targetRoot === "modules" &&
          targetOwner === owner &&
          (layerOrder.get(targetLayer) ?? 2) > sourceRank))
    ) {
      report(
        node,
        "application must not depend on infrastructure or composition",
      );
    }
    if (
      sourceRank === 2 &&
      targetRoot === "modules" &&
      targetOwner === owner &&
      /^composition(?:\.[cm]?[jt]sx?)?$/.test(targetLayer)
    ) {
      report(node, "infrastructure must not depend on composition");
    }
    if (
      root === "modules" &&
      /^index\.[cm]?tsx?$/.test(sourceLayer) &&
      targetRoot === "modules" &&
      targetOwner === owner &&
      layerOrder.get(targetLayer) !== 1 &&
      layerOrder.get(targetLayer) !== 0
    ) {
      report(
        node,
        "the module public entry point must not expose infrastructure",
      );
    }
  }

  function visit(node: ts.Node): void {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      inspectImport(node.moduleSpecifier);
    }
    if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      node.moduleReference.expression &&
      ts.isStringLiteralLike(node.moduleReference.expression)
    ) {
      inspectImport(node.moduleReference.expression);
    }
    if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteralLike(node.argument.literal)
    ) {
      inspectImport(node.argument.literal);
    }
    if (ts.isCallExpression(node)) {
      const argument = node.arguments[0];
      const callee = node.expression;
      const name = ts.isPropertyAccessExpression(callee)
        ? callee.name.text
        : ts.isIdentifier(callee)
          ? callee.text
          : "";
      const sqlText =
        argument &&
        (ts.isStringLiteralLike(argument) || ts.isTemplateExpression(argument));
      if (
        argument &&
        ts.isStringLiteralLike(argument) &&
        (callee.kind === ts.SyntaxKind.ImportKeyword || name === "require")
      ) {
        inspectImport(argument);
      }
      if (
        sqlMethods.has(name) &&
        argument &&
        (name === "Raw" ||
          name === "sql" ||
          (name === "query" && migration) ||
          sqlText)
      ) {
        report(
          node,
          "hand-written SQL is prohibited; use TypeORM's structured APIs",
        );
      }
    }
    if (
      ts.isTaggedTemplateExpression(node) &&
      ts.isPropertyAccessExpression(node.tag) &&
      node.tag.name.text === "sql"
    ) {
      report(
        node,
        "hand-written SQL is prohibited; use TypeORM's structured APIs",
      );
    }
    if (
      migration &&
      (ts.isStringLiteralLike(node) || ts.isTemplateHead(node)) &&
      rawSql.test(node.text)
    ) {
      report(node, "hand-written SQL is prohibited in TypeORM migrations");
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
  return findings;
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const paths = process.argv.slice(2);
  const trackedSources = paths.length
    ? paths
    : execFileSync(
        "git",
        ["ls-files", "-z", "--", "apps", "modules", "packages", "contracts"],
        { encoding: "utf8" },
      )
        .split("\0")
        .filter((path) => /\.[cm]?tsx?$/.test(path));
  const findings = inspectWorkspace(
    trackedSources.map((path) => ({
      path,
      content: readFileSync(path, "utf8"),
    })),
  );
  if (findings.length) {
    console.error(findings.join("\n"));
    process.exitCode = 1;
  }
}
