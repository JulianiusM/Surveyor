/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns source-based inventory of authored test registrations, assertion sites and bounded literal matrices.
 * Maintainer review can compare the current tests/scripts-tests corpus with an explicit saved source baseline
 * and optional historical decisions. Imported constant evidence still comes from the live filesystem/cache,
 * including during saved-baseline analysis. Parsing records declaration identities and unresolved runtime work
 * without importing tests, running fixtures or declaring semantic coverage equivalence. JSON output supplies
 * evidence for test-preservation review; framework reports still establish actual runtime cases and outcomes.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {parseArgs} from 'node:util';
import ts from 'typescript';

const {values} = parseArgs({options: {
    baseline: {type: 'string'}, output: {type: 'string'}, decisions: {type: 'string'},
    'historical-review': {type: 'string'},
}});

/**
 * Hash the supplied source/identity text into deterministic SHA-256 inventory evidence.
 * Callers choose the identity fields before hashing; a matching digest alone proves no behavioral equivalence.
 */
const hash = value => crypto.createHash('sha256').update(value).digest('hex');

/**
 * Normalize platform path separators for repository-relative inventory keys and baseline comparison.
 * This changes spelling only; filesystem resolution, traversal and source selection remain with the caller.
 */
const normalize = value => value.replaceAll('\\', '/');
const constantModules = new Map();

/**
 * Read the optional explicitly named historical review JSON and validate every consumed identity/reason field.
 * An absent option contributes no history; an empty, unreadable or malformed supplied input throws rather than
 * silently dropping evidence. Returned rows remain prior reviewer claims, not fresh approval of current tests.
 */
function readHistoricalReview(filename) {
    if (filename === undefined) return [];
    if (!filename.trim()) throw new Error('--historical-review requires a nonempty path');
    let document;

    // An explicit unavailable or invalid JSON input must fail, never silently remove its evidence.
    try {
        document = JSON.parse(fs.readFileSync(filename, 'utf8'));
    } catch (error) {
        throw new Error(`Cannot read --historical-review ${filename}: ${error.message}`, {cause: error});
    }
    if (!Array.isArray(document?.cases)) throw new Error(`Invalid --historical-review ${filename}: expected a cases array`);

    // Validate fields consumed by the existing identity/reason mapper before enumerating source.
    for (const [index, row] of document.cases.entries()) {
        if (!row || ['id', 'file', 'reason'].some(field => typeof row[field] !== 'string')
            || row.replacementCoverage !== undefined && row.replacementCoverage !== null
                && typeof row.replacementCoverage !== 'string'
            || row.declarationId !== undefined && typeof row.declarationId !== 'string'
            || row.declarationIds !== undefined && (!Array.isArray(row.declarationIds)
                || row.declarationIds.some(id => typeof id !== 'string'))) {
            throw new Error(`Invalid --historical-review ${filename}: cases[${index}] has invalid identity/reason fields`);
        }
    }
    return document.cases;
}

/**
 * Index variable initializers and relative named-import bindings from one source file without evaluating it.
 * Cache the map before traversal so recursive imported metadata can share a stable owner. Resolve only existing
 * supported source candidates; later staticValue decides which indexed syntax is safe to interpret or symbolic.
 */
function moduleConstants(filename) {
    if (constantModules.has(filename)) return constantModules.get(filename);
    const constants = new Map();
    constantModules.set(filename, constants);
    const source = fs.readFileSync(filename, 'utf8');
    const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);

    /**
     * Visit syntax recursively to register simple variables, destructured metadata and relative named imports.
     * Bindings retain their source expressions/module owners instead of invoking initializers or import side effects.
     */
    function visit(node) {
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) constants.set(node.name.text, node.initializer);
        if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer) {
            for (const binding of node.name.elements) if (ts.isIdentifier(binding.name)) constants.set(binding.name.text,
                {destructureExpression: node.initializer, propertyName: binding.propertyName?.text ?? binding.name.text});
        }
        if (ts.isImportDeclaration(node) && node.importClause?.namedBindings
            && ts.isNamedImports(node.importClause.namedBindings) && node.moduleSpecifier.text.startsWith('.')) {
            const base = path.resolve(path.dirname(filename), node.moduleSpecifier.text);
            const target = [base, base + '.ts', base + '.mts', base + '.mjs', path.join(base, 'index.ts')]
                .find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
            if (target) for (const binding of node.importClause.namedBindings.elements) {
                constants.set(binding.name.text, {importedModule: target, importedName: binding.propertyName?.text ?? binding.name.text});
            }
        }
        ts.forEachChild(node, visit);
    }
    visit(ast);
    return constants;
}

/**
 * Recursively read supported JS/TS-family files beneath directory into the supplied repository-keyed source map.
 * Include helpers as well as spec/test filenames so assertion owners are not lost. Filesystem errors propagate;
 * this discovery does not load modules or decide whether a framework registers each discovered file.
 */
function readSources(directory, result = {}) {
    for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
        const filename = normalize(path.join(directory, entry.name));
        if (entry.isDirectory()) readSources(filename, result);
        else if (/\.[cm]?[jt]sx?$/.test(filename)) result[filename] = fs.readFileSync(filename, 'utf8');
    }
    return result;
}

/**
 * Project an identifier/property/call expression into its ordered fluent name segments.
 * Calls contribute their callee chain without evaluating arguments; unsupported syntax produces an empty chain.
 * Registration and assertion classifiers use these names as source evidence rather than runtime binding proof.
 */
function chain(node) {
    if (ts.isIdentifier(node)) return [node.text];
    if (ts.isPropertyAccessExpression(node)) return [...chain(node.expression), node.name.text];
    if (ts.isCallExpression(node)) return chain(node.expression);
    return [];
}

/**
 * Produce a readable source title from a literal, template or concatenation expression.
 * Preserve template literal text while marking runtime spans as dynamic; unsupported expressions retain the
 * same explicit placeholder instead of inventing a case name that a framework has not actually rendered.
 */
function title(node) {
    if (!node) return '«dynamic»';
    if (ts.isStringLiteralLike(node)) return node.text;
    if (ts.isTemplateExpression(node)) return node.head.text
        + node.templateSpans.map(span => '«dynamic»' + span.literal.text).join('');
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) return title(node.left) + title(node.right);
    return '«dynamic»';
}

/**
 * Remove the established leading MySQL display label from a case title for declaration comparison.
 * Other title content stays exact, allowing the same authored contract to retain identity across engine labeling
 * without treating arbitrary renames as equivalent test coverage.
 */
function canonicalTitle(value) {
    return value.replace(/^\[mysql\]\s*/, '');
}

/**
 * Recognize supported it/test/specify and t.test registration calls from their fluent syntax and arguments.
 * Exclude describe, steps and known framework configuration chains. The result identifies a declaration site,
 * not successful registration, runtime matrix cardinality or proof that the name resolves to a real test binding.
 */
function isCase(node) {
    if (!ts.isCallExpression(node)) return false;
    const names = chain(node.expression);
    return (['it', 'test', 'specify'].includes(names[0]) || names.join('.') === 't.test')
        && !names.some(name => ['describe', 'step', 'info', 'use', 'setTimeout', 'slow', 'configure', 'extend'].includes(name))
        && node.arguments.length > 1;
}

/**
 * Walk an assertion/call's ancestor chain to find its enclosing case or nearest named local helper binding.
 * Case declarations win when reached first; remaining module/hook work receives an explicit generic owner.
 * The returned caseId/helper link records lexical ownership and does not infer dynamic callback invocation.
 */
function owner(node, ast, cases) {
    for (let parent = node.parent; parent; parent = parent.parent) {
        if (cases.has(parent)) return {caseId: cases.get(parent).id, helper: null};
        if (ts.isFunctionDeclaration(parent) && parent.name) return {caseId: null, helper: parent.name.text};
        if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) {
            return {caseId: null, helper: parent.name.text};
        }
    }
    return {caseId: null, helper: 'module-or-hook'};
}

/**
 * Classify a call as an outer expect matcher, node assertion or HTTP expect assertion site.
 * Exclude bare expect setup/poll/soft wrappers so one authored matcher is not counted repeatedly. Unknown call
 * shapes return null; helper-call linking is separate and neither category measures runtime invocation counts.
 */
function assertionKind(node) {
    if (!ts.isCallExpression(node)) return null;
    const names = chain(node.expression);
    const last = names.at(-1);

    // The outer matcher is the assertion; expect(value) and poll/soft setup are not extra assertions.
    if (names[0] === 'expect' && (last.startsWith('to') || last === 'fail' || last === 'unreachable'
        || ['assertions', 'hasAssertions'].includes(last))) return 'expect';
    if (names[0] === 'assert') return 'node-assert';
    if (last === 'expect' && names.length > 1) return 'http-expect';
    return null;
}

/**
 * Record enclosing for-of/for/if source conditions in outer-to-inner order for an assertion or registration.
 * Preserve expressions as text without evaluating iteration or branch counts. Other control constructs remain
 * outside this explicit projection, so consumers must not interpret a source site as one runtime invocation.
 */
function controls(node, ast) {
    const result = [];
    for (let parent = node.parent; parent; parent = parent.parent) {
        if (ts.isForOfStatement(parent)) result.unshift({kind: 'for-of', source: parent.expression.getText(ast)});
        else if (ts.isForStatement(parent)) result.unshift({kind: 'for', source: parent.condition?.getText(ast) ?? ''});
        else if (ts.isIfStatement(parent)) result.unshift({kind: 'if', source: parent.expression.getText(ast)});
    }
    return result;
}

/**
 * Interpret the supported literal-expression subset against indexed constants and current loop bindings.
 * Resolve inert relative metadata syntax, object/array operations and selected literal collection callbacks;
 * functions, constructors and unsupported expressions remain symbolic records rather than executing source.
 * seen breaks identifier recursion. Unsupported dynamic operations may throw, allowing expansion to retain an
 * unresolved runtime-required matrix instead of claiming exact registration cardinality.
 */
function staticValue(node, constants, environment = {}, seen = new Set()) {
    if (!node) throw new Error('No static expression');

    // Transparent TypeScript wrappers and primitive spellings preserve literal meaning without loading code.
    if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node)) {
        return staticValue(node.expression, constants, environment, seen);
    }
    if (ts.isStringLiteralLike(node)) return node.text;
    if (ts.isNumericLiteral(node)) return Number(node.text);
    if (node.kind === ts.SyntaxKind.NullKeyword) return null;
    if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (ts.isRegularExpressionLiteral(node)) return {symbolicRegExp: node.text};
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return {symbolicFunction: node.getText()};
    if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
        return -staticValue(node.operand, constants, environment, seen);
    }
    if (ts.isIdentifier(node)) {

        // Local loop bindings take precedence; recursively indexed imports retain their own source environment.
        if (node.text === 'undefined') return undefined;
        if (node.text === 'NaN') return NaN;
        if (node.text === 'Infinity') return Infinity;
        if (Object.hasOwn(environment, node.text)) return environment[node.text];
        if (seen.has(node.text) || !constants.has(node.text)) return {symbolicExpression: node.getText()};
        const value = constants.get(node.text);
        if (value.destructureExpression) return staticValue(value.destructureExpression, constants, environment, seen)[value.propertyName];
        if (value.importedModule) {
            const imported = moduleConstants(value.importedModule);
            if (!imported.has(value.importedName)) return {symbolicImport: value.importedName};
            return staticValue(imported.get(value.importedName), imported, {}, new Set([...seen, node.text]));
        }
        return staticValue(value, constants, environment, new Set([...seen, node.text]));
    }

    // Build fresh literal collections; unsupported object members cannot be silently approximated.
    if (ts.isArrayLiteralExpression(node)) {
        return node.elements.flatMap(item => ts.isSpreadElement(item)
            ? staticValue(item.expression, constants, environment, seen)
            : [staticValue(item, constants, environment, seen)]);
    }
    if (ts.isObjectLiteralExpression(node)) {
        const result = {};
        for (const item of node.properties) {
            if (ts.isPropertyAssignment(item)) result[item.name.text] = staticValue(item.initializer, constants, environment, seen);
            else if (ts.isSpreadAssignment(item)) Object.assign(result, staticValue(item.expression, constants, environment, seen));
            else if (ts.isShorthandPropertyAssignment(item)) result[item.name.text] = staticValue(item.name, constants, environment, seen);
            else throw new Error('Dynamic object member');
        }
        return result;
    }
    if (ts.isPropertyAccessExpression(node)) {
        if (node.expression.getText() === 'Number' && node.name.text === 'MAX_SAFE_INTEGER') return Number.MAX_SAFE_INTEGER;
        const receiver = staticValue(node.expression, constants, environment, seen);
        if (receiver?.symbolicExpression || receiver?.symbolicImport) return {symbolicExpression: node.getText()};
        return receiver[node.name.text];
    }
    if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map(span =>
        String(staticValue(span.expression, constants, environment, seen)) + span.literal.text).join('');
    if (ts.isConditionalExpression(node)) return staticValue(staticValue(node.condition, constants, environment, seen)
        ? node.whenTrue : node.whenFalse, constants, environment, seen);
    if (ts.isBinaryExpression(node)) {
        const left = staticValue(node.left, constants, environment, seen);
        const right = staticValue(node.right, constants, environment, seen);
        switch (node.operatorToken.kind) {
        case ts.SyntaxKind.PlusToken: return left + right;
        case ts.SyntaxKind.PercentToken: return left % right;
        case ts.SyntaxKind.EqualsEqualsEqualsToken: return left === right;
        case ts.SyntaxKind.ExclamationEqualsEqualsToken: return left !== right;
        case ts.SyntaxKind.BarBarToken: return left || right;
        case ts.SyntaxKind.AmpersandAmpersandToken: return left && right;
        default: throw new Error('Unsupported binary expression');
        }
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {

        // Admit only these known data operations; source callbacks are recursively interpreted, never invoked.
        const method = node.expression.name.text;
        if (node.expression.expression.getText() === 'Object' && method === 'freeze') {
            return staticValue(node.arguments[0], constants, environment, seen);
        }
        if (node.expression.expression.getText() === 'Object' && method === 'assign') {
            return Object.assign({}, ...node.arguments.map(item => staticValue(item, constants, environment, seen)));
        }
        if (node.expression.expression.getText() === 'Object' && ['keys', 'values', 'entries'].includes(method)) {
            return Object[method](staticValue(node.arguments[0], constants, environment, seen));
        }
        if (node.expression.expression.getText() === 'JSON' && method === 'stringify') {
            return JSON.stringify(staticValue(node.arguments[0], constants, environment, seen));
        }
        if (node.expression.expression.getText() === 'Buffer' && ['from', 'alloc'].includes(method)) {
            return {symbolicBuffer: node.getText()};
        }
        const receiver = staticValue(node.expression.expression, constants, environment, seen);
        if (method === 'entries') return [...receiver.entries()];
        if (method === 'slice') return receiver.slice(...node.arguments.map(item => staticValue(item, constants, environment, seen)));
        if (['repeat', 'toUpperCase', 'toLowerCase', 'includes'].includes(method)) {
            return receiver[method](...node.arguments.map(item => staticValue(item, constants, environment, seen)));
        }
        if (['filter', 'map', 'flatMap'].includes(method) && ts.isArrowFunction(node.arguments[0])) {
            const callback = node.arguments[0];
            return receiver[method]((value, index) => staticValue(callback.body, constants,
                {...environment, ...bindValue(callback.parameters[0].name, value),
                    ...(callback.parameters[1] ? bindValue(callback.parameters[1].name, index) : {})}, seen));
        }
    }
    if (ts.isCallExpression(node) && node.expression.getText() === 'createPublicPageCase') {
        return staticValue(node.arguments[0], constants, environment, seen);
    }
    if (ts.isCallExpression(node) && node.expression.getText() === 'Array') return Array(Number(staticValue(node.arguments[0], constants, environment, seen))).fill(null);
    if (ts.isNewExpression(node)) return {symbolicConstruction: node.getText()};
    return {symbolicExpression: node.getText()};
}

/**
 * Bind a static loop/matrix value to identifier, array or object binding-pattern names.
 * Recurse through nested supported patterns and return the corresponding environment fragment. Unsupported
 * binding syntax throws so expansion can report unresolved runtime work instead of dropping a parameter.
 */
function bindValue(binding, value) {
    if (ts.isIdentifier(binding)) return {[binding.text]: value};
    const result = {};
    if (ts.isArrayBindingPattern(binding)) {
        for (const [index, part] of binding.elements.entries()) {
            if (ts.isBindingElement(part)) Object.assign(result, bindValue(part.name, value[index]));
        }
    } else if (ts.isObjectBindingPattern(binding)) {
        for (const part of binding.elements) Object.assign(result,
            bindValue(part.name, value[part.propertyName?.text ?? part.name.text]));
    } else throw new Error('Dynamic loop binding');
    return result;
}

/**
 * Find the matrix argument in a fluent each/for registration expression.
 * Walk call/property receivers outward until the selected matrix-owning call is found; return null for ordinary
 * registration. This identifies source syntax only and does not evaluate rows or register a framework case.
 */
function matrixArgument(node) {
    for (let expression = node.expression; expression;) {
        if (ts.isCallExpression(expression) && ts.isPropertyAccessExpression(expression.expression)
            && ['each', 'for'].includes(expression.expression.name.text)) {
            return expression.arguments[0];
        }
        expression = ts.isCallExpression(expression) || ts.isPropertyAccessExpression(expression) ? expression.expression : null;
    }
    return null;
}

/**
 * Expand one registration's supported enclosing loops, conditions, parameterized describes and own matrix.
 * Carry static binding environments through each frame, then substitute supported title placeholders per row.
 * A statically sized matrix may retain symbolic row values or title text. A stage that throws instead returns
 * its source/reason as runtime-required evidence rather than claiming an exact expanded row list.
 */
function expansion(node, ast, constants) {
    const frames = [];
    for (let parent = node.parent; parent; parent = parent.parent) {
        if (ts.isForOfStatement(parent)) frames.unshift(parent);
        else if (ts.isIfStatement(parent)) frames.unshift(parent);
        else if (ts.isCallExpression(parent) && chain(parent.expression).includes('describe') && matrixArgument(parent)) frames.unshift(parent);
    }
    const matrix = matrixArgument(node);
    try {
        let contexts = [{}];

        // Compose outer frames before the case's own matrix so title bindings reflect the authored nesting.
        for (const frame of frames) {
            if (ts.isIfStatement(frame)) {
                const inThen = node.pos >= frame.thenStatement.pos && node.end <= frame.thenStatement.end;
                contexts = contexts.filter(environment => {
                    const result = staticValue(frame.expression, constants, environment);
                    if (result && typeof result === 'object') throw new Error('Dynamic registration condition');
                    return Boolean(result) === inThen;
                });
                continue;
            }
            const expression = ts.isForOfStatement(frame) ? frame.expression : matrixArgument(frame);
            contexts = contexts.flatMap(environment => staticValue(expression, constants, environment).map(value => {
                if (ts.isForOfStatement(frame)) return {...environment, ...bindValue(frame.initializer.declarations[0].name, value)};
                const callback = frame.arguments.find(argument => ts.isArrowFunction(argument) || ts.isFunctionExpression(argument));
                const parameters = Array.isArray(value) ? value : [value];
                return {...environment, ...Object.assign({}, ...callback.parameters.map((parameter, index) => bindValue(parameter.name, parameters[index])))};
            }));
        }

        // Render supported printf/object placeholders while retaining the environment and source row values.
        const rows = contexts.flatMap(environment => (matrix ? staticValue(matrix, constants, environment) : [null]).map(parameters => {
            const titleValue = staticValue(node.arguments[0], constants, environment);
            let expandedTitle = typeof titleValue === 'object' ? title(node.arguments[0]) : String(titleValue);
            if (matrix) {
                const parameters_ = Array.isArray(parameters) ? [...parameters] : [parameters];
                expandedTitle = expandedTitle.replace(/%[sdifjoO]/g, () => JSON.stringify(parameters_.shift()));
                if (parameters && typeof parameters === 'object' && !Array.isArray(parameters)) {
                    expandedTitle = expandedTitle.replace(/\$(\w+)/g, (match, key) => String(parameters[key] ?? match));
                }
            }
            return {title: expandedTitle, environment, parameters};
        }));
        return {status: 'static', rows};
    } catch (error) {
        return {status: 'symbolic-runtime-required', reason: error.message,
            matrix: matrix?.getText(ast) ?? null, loops: frames.map(frame => (ts.isForOfStatement(frame) || ts.isIfStatement(frame)
                ? frame.expression : matrixArgument(frame)).getText(ast))};
    }
}

/**
 * Build file, registration and assertion records from the supplied source map and explicit review inputs.
 * Stable IDs combine repository owner, canonical title/expression and occurrence; hashes retain source evidence.
 * Local registration initializers come from sources, but moduleConstants and relative imports use live files and
 * a shared cache even for a supplied baseline. Imported/constant evidence is not independently snapshotted.
 * Register all cases before matrix expansion/assertion linking, then attach historical/decision rows without
 * treating them as new semantic proof. No application/test module is imported or executed by this inventory.
 */
function inventory(sources, historical, decisions) {
    const cases = [];
    const assertions = [];
    const files = [];
    for (const [filename, source] of Object.entries(sources).sort(([a], [b]) => a.localeCompare(b))) {
        const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
        const caseNodes = new Map();
        const constants = moduleConstants(filename);
        const occurrence = new Map();
        const assertionOccurrence = new Map();
        const sourceHash = hash(source);

        /**
         * Map one parsed syntax node to its one-based start/end source lines for review navigation.
         * The enclosing file owns the source text, so positions refer to this exact inventoried snapshot.
         */
        const position = node => ({line: ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1,
            endLine: ast.getLineAndCharacterOfPosition(node.end).line + 1});

        /**
         * Index supported case declarations, stable occurrences and explicit historical/decision links.
         * Recursively visit source without invoking registration; body/matrix expressions remain inspectable evidence.
         */
        function registrations(node) {
            if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) constants.set(node.name.text, node.initializer);
            if (isCase(node)) {
                const label = title(node.arguments[0]);
                const canonical = canonicalTitle(label);
                const index = occurrence.get(canonical) ?? 0;
                occurrence.set(canonical, index + 1);
                const id = 'D-' + hash(filename + '::' + canonical + '::' + index).slice(0, 16);
                const previous = historical.filter(row => row.file === filename
                    && (row.declarationId === id || row.declarationIds?.includes(id)));
                const decision = decisions.find(row => row.file === filename && (row.id === id || row.title === canonical));
                const row = {id, file: filename, ...position(node), title: label, registration: chain(node.expression).join('.'),
                    titleExpression: node.arguments[0].getText(ast), matrixExpression: matrixArgument(node)?.getText(ast) ?? null,
                    sourceHash, bodyHash: hash(node.getText(ast)), controls: controls(node, ast),
                    review: decision ?? {action: 'retain-pending-case-review', historicalReviewIds: previous.map(item => item.id),
                        reasons: [...new Set(previous.map(item => item.reason))],
                        coverageConditions: [...new Set(previous.map(item => item.replacementCoverage))]},
                    assertions: [], helperCalls: []};
                caseNodes.set(node, row);
                cases.push(row);
            }
            ts.forEachChild(node, registrations);
        }
        registrations(ast);

        // Constants must be fully indexed before expanding a registration referring to a later literal.
        for (const [node, row] of caseNodes) row.expansion = expansion(node, ast, constants);

        /**
         * Link actual assertion syntax and conventionally named assertion helpers to their lexical case owners.
         * Keep assertion occurrence IDs and surrounding controls; helper names alone do not prove dynamic coverage.
         */
        function assertionsAndCalls(node) {
            const kind = assertionKind(node);
            if (kind) {
                const identity = owner(node, ast, caseNodes);
                const expression = node.getText(ast);
                const index = assertionOccurrence.get(expression) ?? 0;
                assertionOccurrence.set(expression, index + 1);
                const row = {id: 'A-' + hash(filename + '::' + expression + '::' + index).slice(0, 16),
                    file: filename, ...position(node), kind, expression: node.getText(ast), ...identity,
                    controls: controls(node, ast), assessment: 'retained-source-oracle; no automatic semantic-equivalence claim'};
                assertions.push(row);
                if (identity.caseId) cases.find(item => item.id === identity.caseId).assertions.push(row.id);
            }
            if (ts.isCallExpression(node) && !kind) {
                const names = chain(node.expression);
                if (/^(?:expect|assert|verify|check)[A-Z]/.test(names[0] ?? '')) {
                    const identity = owner(node, ast, caseNodes);
                    if (identity.caseId) cases.find(item => item.id === identity.caseId).helperCalls.push({name: names.join('.'), ...position(node)});
                }
            }
            ts.forEachChild(node, assertionsAndCalls);
        }
        assertionsAndCalls(ast);
        files.push({file: filename, sourceHash, testFile: /\.(?:spec|test)\.[cm]?[jt]sx?$/.test(filename),
            registrations: caseNodes.size, assertions: assertions.filter(row => row.file === filename).length});
    }
    return {files, cases, assertions};
}

// Explicit optional history/baseline inputs augment current discovery; none is an implicit approval ledger.
const historical = readHistoricalReview(values['historical-review']);
const decisions = values.decisions ? JSON.parse(fs.readFileSync(values.decisions, 'utf8')) : [];
const current = inventory(readSources('scripts/tests', readSources('tests')), historical, decisions);
const baselineSource = values.baseline ? JSON.parse(fs.readFileSync(values.baseline, 'utf8')) : null;
const baseline = baselineSource ? inventory(baselineSource.files, historical, decisions) : null;
const beforeCases = new Map(baseline?.cases.map(row => [row.id, row]) ?? []);
const currentCases = new Map(current.cases.map(row => [row.id, row]));
const removed = [...beforeCases.values()].filter(row => !currentCases.has(row.id));
const currentAssertionIds = new Set(current.assertions.map(row => row.id));
const removedAssertions = baseline?.assertions.filter(row => !currentAssertionIds.has(row.id)) ?? [];

/**
 * Encode an expanded row's canonical title, literal environment and parameters for exact baseline comparison.
 * This identity detects removed static rows while keeping semantic equivalence outside automatic inventory claims.
 */
const expandedKey = row => JSON.stringify([canonicalTitle(row.title), row.environment, row.parameters]);
const expandedCaseCuts = [];
for (const before of baseline?.cases ?? []) {
    const after = currentCases.get(before.id);
    const afterKeys = new Set(after?.expansion.rows?.map(expandedKey) ?? []);
    for (const row of before.expansion.rows ?? []) {
        if (!afterKeys.has(expandedKey(row))) expandedCaseCuts.push({caseId: before.id, file: before.file,
            ...row, review: before.review});
    }
}

// Publish counts together with retained source limitations and actual removed/changed evidence.
const result = {schemaVersion: 1, kind: 'authored-test-and-assertion-site-inventory', observedAt: new Date().toISOString(),
    scope: 'Every authored tests/ and scripts/tests/ source, including advisory files and shared assertion helpers.',
    limitations: [
        'Assertion sites are authored expressions, not runtime invocation counts; loops and polling may execute them repeatedly.',
        'Registration cardinalities expand from inert syntax; component/factory values stay symbolic. Framework reports establish rendered runtime names.',
        'Historical per-case reasons load only from explicit --historical-review input; absent input supplies no historical mapping or new semantic review. Supplied reasons are prior evidence, not proof of current correctness.',
        'Helper calls are linked by name; dynamically injected callbacks and external-library assertions require source review.',
        'This command imports no application/test modules, executes no tests, and establishes no timing or passing verdict.',
    ],
    counts: {testFiles: current.files.filter(row => row.testFile).length, registrations: current.cases.length,
        assertionSites: current.assertions.length, staticExpandedCases: current.cases.reduce((sum, row) => sum + (row.expansion.rows?.length ?? 0), 0),
        unresolvedRegistrations: current.cases.filter(row => row.expansion.status !== 'static').length,
        baselineRegistrations: baseline?.cases.length ?? null, baselineAssertionSites: baseline?.assertions.length ?? null,
        baselineStaticExpandedCases: baseline?.cases.reduce((sum, row) => sum + (row.expansion.rows?.length ?? 0), 0) ?? null,
        removedRegistrations: removed.length, removedAssertionSites: removedAssertions.length,
        removedExpandedRows: expandedCaseCuts.length},
    decisions, ...current, removedCases: removed, expandedCaseCuts,
    changedCases: current.cases.filter(row => beforeCases.has(row.id) && beforeCases.get(row.id).bodyHash !== row.bodyHash)
        .map(row => ({id: row.id, file: row.file, title: row.title, baselineBodyHash: beforeCases.get(row.id).bodyHash,
            currentBodyHash: row.bodyHash, baselineAssertions: beforeCases.get(row.id).assertions})),
    removedAssertions,
};
if (values.output) fs.writeFileSync(values.output, JSON.stringify(result, null, 2) + '\n');
else process.stdout.write(JSON.stringify(result, null, 2) + '\n');
if (values.output) process.stdout.write(JSON.stringify(result.counts) + '\n');
