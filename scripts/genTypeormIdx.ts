/**
 * Builds the database class registry used by application startup, migrations and guarded test fixtures.
 * The generate:db-index command discovers concrete entity classes, active migrations and subscribers,
 * then atomically publishes src/backend/modules/database/__index__.ts with their imports and arrays.
 * Entity selection reads actual TypeScript decorators; migration/subscriber selection retains its existing
 * interface/decorator text strategies. Discovery never imports entity modules or connects to a database.
 */

import type {SectionConfig, ExportSymbol} from '../src/types/tooling/CodeGenerationTypes';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Each registry section retains its actual source tree and selection strategy; migration filenames set upgrade order.
const CONFIG: SectionConfig[] = [
    {
        key: "entities",
        dir: "src/backend/modules/database/entities",
        exclude: ["index.ts"],
        filePattern: /\.ts$/,
        matchStrategy: "decorator:Entity",
    },
    {
        key: "migrations",
        dir: "src/backend/migrations",
        filePattern: /\.ts$/,
        matchStrategy: "interface:MigrationInterface",
        sortBy: "filenameAsc",
        recursive: false,
    },
    {
        key: "subscribers",
        dir: "src/backend/modules/database/subscribers",
        exclude: ["index.ts"],
        filePattern: /\.ts$/,

        // support both styles for subscribers
        matchStrategy: "interface:EntitySubscriberInterface",
    },
];

const OUTPUT_FILE = path.resolve("src/backend/modules/database/__index__.ts");

/**
 * Read one discovered source filename as UTF-8 without loading its code.
 * Unavailable files return null so the section collector preserves its established skip behavior;
 * syntactic class selection remains separate from filesystem discovery and application compilation.
 */
function readFileOrNull(p: string): string | null {
    try {
        return fs.readFileSync(p, "utf8");
    } catch {
        return null;
    }
}

/**
 * Collect regular files beneath dir which match the section's filename pattern and exclusions.
 * Sections may opt out of recursion to keep private companions out of discovery.
 * Explicit migration sorting happens after collection.
 * A missing directory supplies an empty section, and no source or generated output is modified here.
 */
function collectFiles(dir: string, filePattern: RegExp, exclude: string[], recursive: boolean): string[] {
    const result: string[] = [];
    if (!fs.existsSync(dir)) return result;

    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
        const full = path.join(dir, entry.name);
        if (recursive && entry.isDirectory()) {
            result.push(...collectFiles(full, filePattern, exclude, recursive));
        } else if (entry.isFile() && filePattern.test(entry.name) && !exclude.includes(entry.name)) {
            result.push(full);
        }
    }
    return result;
}

/**
 * Select actual exported entity classes from TypeScript syntax without executing their modules.
 * Only a class decorator calling the Entity factory imported from TypeORM qualifies; comments,
 * strings, property decorators and unrelated exported bases cannot become database entities.
 * Named and namespace import aliases are supported. Default exports retain their existing precedence
 * over named exports so the generated registry's order and import identities remain stable.
 */
function extractEntityExports(code: string): Pick<ExportSymbol, 'name' | 'isDefault'>[] {
    const source = ts.createSourceFile('entity.ts', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const factories = new Set<string>();
    const namespaces = new Set<string>();
    const defaults: Pick<ExportSymbol, 'name' | 'isDefault'>[] = [];
    const named: Pick<ExportSymbol, 'name' | 'isDefault'>[] = [];

    // Resolve only real runtime imports from TypeORM, preserving each local alias.
    for (const statement of source.statements) {
        if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)
            || statement.moduleSpecifier.text !== 'typeorm' || statement.importClause?.isTypeOnly) continue;
        const bindings = statement.importClause?.namedBindings;
        if (bindings && ts.isNamespaceImport(bindings)) namespaces.add(bindings.name.text);
        if (bindings && ts.isNamedImports(bindings)) {
            for (const binding of bindings.elements) {
                if (!binding.isTypeOnly && (binding.propertyName ?? binding.name).text === 'Entity') factories.add(binding.name.text);
            }
        }
    }

    /**
     * Recognize one class decorator's factory expression against the imported Entity bindings.
     * An unrelated local function named Entity or another package's decorator supplies no ORM registration.
     */
    function isEntityFactory(expression: ts.Expression): boolean {
        return ts.isIdentifier(expression) ? factories.has(expression.text)
            : ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.expression)
                && namespaces.has(expression.expression.text) && expression.name.text === 'Entity';
    }

    // Inspect each top-level class itself, including intervening decorators such as Index.
    for (const statement of source.statements) {
        if (!ts.isClassDeclaration(statement) || !statement.name
            || !statement.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)) continue;
        const decorated = ts.getDecorators(statement)?.some(decorator => ts.isCallExpression(decorator.expression)
            && isEntityFactory(decorator.expression.expression));
        if (!decorated) continue;
        const isDefault = statement.modifiers.some(modifier => modifier.kind === ts.SyntaxKind.DefaultKeyword);
        (isDefault ? defaults : named).push({name: statement.name.text, isDefault});
    }
    return [...defaults, ...named];
}

/**
 * Select class names and import modes from one source according to its configured registry strategy.
 * Entity selection uses parsed TypeScript. Migration and subscriber strategies retain their existing
 * named/default interface matches and subscriber decorator fallback; repeated matches are deduplicated
 * by the publication owner. The returned symbols carry no evaluated module or database state.
 */
function extractExportsByStrategy(tsCode: string, strategy: SectionConfig["matchStrategy"]): Pick<ExportSymbol, 'name' | 'isDefault'>[] {
    const results: Pick<ExportSymbol, 'name' | 'isDefault'>[] = [];

    // Normalize spacing a bit
    const code = tsCode.replace(/\r\n/g, "\n");

    /**
     * Retain a matched nonempty class name and whether its source uses a default export.
     * Match order remains intact until publication removes duplicate references to the same source symbol.
     */
    const add = (name: string, isDefault = false) => {
        if (name) results.push({name, isDefault});
    };

    switch (strategy) {
        case "interface:MigrationInterface": {

            // Named export: export class Foo implements MigrationInterface
            const reNamed = /export\s+class\s+([A-Za-z0-9_]+)\s+implements\s+MigrationInterface\b/g;

            // Default export: export default class Foo implements MigrationInterface
            const reDefault = /export\s+default\s+class\s+([A-Za-z0-9_]+)\s+implements\s+MigrationInterface\b/g;

            let m: RegExpExecArray | null;
            while ((m = reNamed.exec(code))) add(m[1], false);
            while ((m = reDefault.exec(code))) add(m[1], true);
            break;
        }

        case "decorator:Entity": {
            return extractEntityExports(code);
        }

        case "decorator:EventSubscriber": {
            const reDefault = /@EventSubscriber\s*\([^)]*\)\s*export\s+default\s+class\s+([A-Za-z0-9_]+)/g;
            const reNamed = /@EventSubscriber\s*\([^)]*\)\s*export\s+class\s+([A-Za-z0-9_]+)/g;
            const reDefaultNoArg = /@EventSubscriber\s*\(\s*\)\s*export\s+default\s+class\s+([A-Za-z0-9_]+)/g;
            const reNamedNoArg = /@EventSubscriber\s*\(\s*\)\s*export\s+class\s+([A-Za-z0-9_]+)/g;

            let m: RegExpExecArray | null;
            while ((m = reDefault.exec(code))) add(m[1], true);
            while ((m = reNamed.exec(code))) add(m[1], false);
            while ((m = reDefaultNoArg.exec(code))) add(m[1], true);
            while ((m = reNamedNoArg.exec(code))) add(m[1], false);
            break;
        }

        case "interface:EntitySubscriberInterface": {
            const reNamed = /export\s+class\s+([A-Za-z0-9_]+)\s+implements\s+EntitySubscriberInterface\b/g;
            const reDefault = /export\s+default\s+class\s+([A-Za-z0-9_]+)\s+implements\s+EntitySubscriberInterface\b/g;
            let m: RegExpExecArray | null;
            while ((m = reNamed.exec(code))) add(m[1], false);
            while ((m = reDefault.exec(code))) add(m[1], true);

            // Fallback to decorator form:
            if (results.length === 0) {
                const reEventSubNamed = /@EventSubscriber[\s\S]*?export\s+class\s+([A-Za-z0-9_]+)/g;
                const reEventSubDefault = /@EventSubscriber[\s\S]*?export\s+default\s+class\s+([A-Za-z0-9_]+)/g;
                while ((m = reEventSubNamed.exec(code))) add(m[1], false);
                while ((m = reEventSubDefault.exec(code))) add(m[1], true);
            }
            break;
        }
    }

    return results;
}

/**
 * Express targetFile as a module import relative to the generated fromFile.
 * Normalize platform separators and remove a source extension; sibling paths receive the required dot prefix.
 * The returned spelling selects the same source owner in a checkout and its compiled JavaScript in a build.
 */
function toImportPath(fromFile: string, targetFile: string): string {
    const rel = path
        .relative(path.dirname(fromFile), targetFile)
        .replace(/\\/g, "/")
        .replace(/\.(ts|js)x?$/, ""); // drop extension
    return rel.startsWith(".") ? rel : "./" + rel;
}

/**
 * Discover one configured registry section and attach each selected class's generated import path.
 * The section supplies its directory, optional filename filters and matching strategy. The migration
 * section reads only top-level entries in numeric filename order.
 * This stage reads source only and does not publish a partial registry.
 */
function processSection(section: SectionConfig): ExportSymbol[] {
    const {dir, filePattern = /\.ts$/, exclude = [], sortBy, recursive = true} = section;
    const absDir = path.resolve(dir);
    let files = collectFiles(absDir, filePattern, exclude, recursive);

    if (sortBy === "filenameAsc") {
        files = files.sort((a, b) => a.localeCompare(b, undefined, {numeric: true, sensitivity: "base"}));
    }

    const symbols: ExportSymbol[] = [];
    for (const file of files) {
        const code = readFileOrNull(file);
        if (!code) continue;
        const matches = extractExportsByStrategy(code, section.matchStrategy);
        for (const m of matches) {
            symbols.push({
                name: m.name,
                isDefault: m.isDefault,
                importPath: toImportPath(OUTPUT_FILE, file),
            });
        }
    }
    return symbols;
}

/**
 * Assemble the configured entity, migration and subscriber imports/arrays and publish one complete registry.
 * Duplicate source/name matches keep their first position. A uniquely named pending file is renamed into
 * place only after its full contents exist, preserving the previous index if publication fails.
 * The command reports actual counts and propagates publication failures without initializing TypeORM.
 */
function generate() {
    const allImports: string[] = [];
    const sectionExports: string[] = [];

    for (const section of CONFIG) {
        const symbols = processSection(section);

        // De-duplicate in case of re-exports, keep first occurrence
        const seen = new Set<string>();
        const filtered = symbols.filter((s) => {
            const key = `${s.importPath}::${s.name}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });

        const importLines = filtered.map((s) =>
            s.isDefault
                ? `import ${s.name} from "${s.importPath}";`
                : `import { ${s.name} } from "${s.importPath}";`
        );

        allImports.push(...importLines);

        const namesList = filtered.map((s) => s.name).join(", ");
        sectionExports.push(`export const ${section.key} = [${namesList}];`);

        console.log(`✅ ${section.key}: ${filtered.length} items from ${section.dir}`);
    }

    const header = `// ⚠️ AUTO-GENERATED FILE — do not edit manually.\n`;
    const output = `${header}${allImports.join("\n")}\n\n${sectionExports.join("\n\n")}\n`;
    fs.mkdirSync(path.dirname(OUTPUT_FILE), {recursive: true});

    // Publish a complete new index instead of overwriting a file already read by
    // the type-checking host. On Windows that host can retain the original file
    // handle; a failed write must never truncate the only usable generated index.
    const pendingFile = `${OUTPUT_FILE}.${process.pid}-${Date.now()}.pending`;
    try {
        fs.writeFileSync(pendingFile, output, {encoding: 'utf8', flag: 'wx'});
        fs.renameSync(pendingFile, OUTPUT_FILE);
    } catch (error) {

        // Preserve the publication failure if best-effort temporary cleanup also
        // fails. The previous published index remains the consumer's input.
        try { fs.unlinkSync(pendingFile); } catch { /* No completed temporary file to retire. */ }
        throw error;
    }

    console.log(`\n✅ Wrote combined index to ${OUTPUT_FILE}`);
}

generate();
