/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {parseArgs} from 'node:util';
import ts from 'typescript';

const {values} = parseArgs({options: {
    baseline: {type: 'string'}, output: {type: 'string'}, decisions: {type: 'string'},
    'historical-review': {type: 'string'},
}});
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const normalize = value => value.replaceAll('\\', '/');
const constantModules = new Map();

/** Load only an explicitly supplied historical mapping; source discovery needs no saved review ledger. */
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

/** Read literal imported metadata as syntax, without evaluating module side effects or fixture factories. */
function moduleConstants(filename) {
    if (constantModules.has(filename)) return constantModules.get(filename);
    const constants = new Map();
    constantModules.set(filename, constants);
    const source = fs.readFileSync(filename, 'utf8');
    const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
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

/** Discover authored test inputs, including shared assertion helpers outside spec files. */
function readSources(directory, result = {}) {
    for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
        const filename = normalize(path.join(directory, entry.name));
        if (entry.isDirectory()) readSources(filename, result);
        else if (/\.[cm]?[jt]sx?$/.test(filename)) result[filename] = fs.readFileSync(filename, 'utf8');
    }
    return result;
}

/** Flatten fluent expressions without executing test registration or application imports. */
function chain(node) {
    if (ts.isIdentifier(node)) return [node.text];
    if (ts.isPropertyAccessExpression(node)) return [...chain(node.expression), node.name.text];
    if (ts.isCallExpression(node)) return chain(node.expression);
    return [];
}

/** Keep parameter placeholders visible when exact values require runtime collection. */
function title(node) {
    if (!node) return '«dynamic»';
    if (ts.isStringLiteralLike(node)) return node.text;
    if (ts.isTemplateExpression(node)) return node.head.text
        + node.templateSpans.map(span => '«dynamic»' + span.literal.text).join('');
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) return title(node.left) + title(node.right);
    return '«dynamic»';
}

/** Engine selection labels do not turn an otherwise unchanged test into a deletion and addition. */
function canonicalTitle(value) {
    return value.replace(/^\[mysql\]\s*/, '');
}

/** Recognize actual case registrations rather than describe blocks, steps or runner configuration. */
function isCase(node) {
    if (!ts.isCallExpression(node)) return false;
    const names = chain(node.expression);
    return (['it', 'test', 'specify'].includes(names[0]) || names.join('.') === 't.test')
        && !names.some(name => ['describe', 'step', 'info', 'use', 'setTimeout', 'slow', 'configure', 'extend'].includes(name))
        && node.arguments.length > 1;
}

/** Attribute assertions in local helpers to their named owner as well as direct test bodies. */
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

/** Enumerate assertion sites once, retaining real matcher arguments and loop/condition source. */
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

/** Capture all symbolic repetition instead of implying a source site runs exactly once. */
function controls(node, ast) {
    const result = [];
    for (let parent = node.parent; parent; parent = parent.parent) {
        if (ts.isForOfStatement(parent)) result.unshift({kind: 'for-of', source: parent.expression.getText(ast)});
        else if (ts.isForStatement(parent)) result.unshift({kind: 'for', source: parent.condition?.getText(ast) ?? ''});
        else if (ts.isIfStatement(parent)) result.unshift({kind: 'if', source: parent.expression.getText(ast)});
    }
    return result;
}

/** Evaluate only inert literal expressions; unsupported imports/functions remain explicit unresolved matrices. */
function staticValue(node, constants, environment = {}, seen = new Set()) {
    if (!node) throw new Error('No static expression');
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

/** Destructure literal loop values with the same binding names used by registered titles. */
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

/** Expand literal registration loops/each rows without importing a single application/test module. */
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

/** Expand cases inside parameterized describes as well as direct for-of and test.each registrations. */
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

/** Build the complete authored inventory and link historical review evidence by stable declaration identity. */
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
        const position = node => ({line: ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1,
            endLine: ast.getLineAndCharacterOfPosition(node.end).line + 1});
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
