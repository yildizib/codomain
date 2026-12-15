import { readFileSync } from "node:fs";
import { dirname, posix } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const serverPackages =
  /^(?:@nestjs\/|@codomain\/(?:api|mcp|worker|bootstrap|domain|application|infrastructure)(?:\/|$)|(?:typeorm|pg|bullmq|ioredis|redis)(?:\/|$))/;
const serverPaths =
  /^(?:apps\/(?:api|mcp|worker)|packages\/(?:domain|application|infrastructure|bootstrap))(?:\/|$)/;
const domainPaths =
  /^(?:apps\/|packages\/(?:application|infrastructure|bootstrap|contracts)(?:\/|$))/;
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

export function inspectSource(path: string, content: string): string[] {
  const source = ts.createSourceFile(
    path,
    content,
    ts.ScriptTarget.Latest,
    true,
  );
  const findings: string[] = [];
  const web = path.startsWith("apps/web/");
  const domain = path.startsWith("packages/domain/");
  const migration = /(?:^|\/)migrations?\//.test(path);

  function report(node: ts.Node, message: string): void {
    const { line } = source.getLineAndCharacterOfPosition(
      node.getStart(source),
    );
    findings.push(`${path}:${line + 1}: ${message}`);
  }

  function inspectImport(node: ts.StringLiteralLike): void {
    const name = node.text;
    const relative = name.startsWith(".")
      ? posix.normalize(`${dirname(path)}/${name}`)
      : "";
    if (web && (serverPackages.test(name) || serverPaths.test(relative))) {
      report(node, "web must use public contracts instead of server modules");
    }
    if (
      domain &&
      ((serverPackages.test(name) &&
        !/^@codomain\/domain(?:\/|$)/.test(name)) ||
        domainPaths.test(relative) ||
        /^(?:node:|fs(?:\/|$)|path(?:\/|$))/.test(name))
    ) {
      report(
        node,
        "domain must remain independent of infrastructure and entry points",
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
  const findings = process.argv
    .slice(2)
    .flatMap((path) => inspectSource(path, readFileSync(path, "utf8")));
  if (findings.length) {
    console.error(findings.join("\n"));
    process.exitCode = 1;
  }
}
