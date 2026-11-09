#!/usr/bin/env node

/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy at http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Read-only engineering checks for agents and maintainers. Policy/configuration owns
 * the boundaries; this tool checks syntax evidence without claiming to judge intent,
 * authorization provenance, comment quality or complete business-layer separation.
 * It is deliberately separate from advisory documentation reports and delivery jobs.
 */
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';

// Verification/approval admission reads metadata only. Load source parsers only
// for source review, instead of paying their startup cost in every admission CLI.
let ts;
let parseComponent;
const requireSourceParser = createRequire(import.meta.url);

/** Accept only explicit read-only modes. Unknown options fail rather than reduce scope. */
function parseOptions(args) {
    const options = {root: process.cwd(), all: false, json: false, files: [], approvalRequest: undefined,
        verificationPlan: undefined, focusedTestPlan: undefined, emittedSiblings: false};

    // Scope narrows readability ownership only. It cannot suppress declaration
    // DBAL or session-ownership boundaries, and there is no ignore-findings option.
    for (let index = 0; index < args.length; index += 1) {
        const argument = args[index];
        if (argument === '--root' && args[index + 1]) options.root = path.resolve(args[++index]);
        else if (argument === '--file' && args[index + 1]) {
            const file = toPosix(args[++index]);
            if (!file.startsWith('src/') || file.split('/').includes('..')) throw new Error('Review files must stay inside src/');
            options.files.push(file);
        }
        else if (argument === '--all') options.all = true;
        else if (argument === '--json') options.json = true;
        else if (argument === '--emitted-siblings') options.emittedSiblings = true;
        else if (argument === '--approval-request' && args[index + 1] && !options.approvalRequest) {
            options.approvalRequest = path.resolve(args[++index]);
        }
        else if (argument === '--verification-plan' && args[index + 1] && !options.verificationPlan) {
            options.verificationPlan = path.resolve(args[++index]);
        }
        else if (argument === '--focused-test-plan' && args[index + 1] && !options.focusedTestPlan) {
            options.focusedTestPlan = path.resolve(args[++index]);
        }
        else throw new Error(`Unknown or incomplete option: ${argument}`);
    }
    if (options.approvalRequest && (options.all || options.files.length)) throw new Error('Approval preflight is separate from source review');
    if (options.verificationPlan && (options.approvalRequest || options.all || options.files.length)) {
        throw new Error('Verification admission is separate from source and approval review');
    }
    if (options.focusedTestPlan && (options.verificationPlan || options.approvalRequest || options.all || options.files.length)) {
        throw new Error('Focused test admission is separate from broad verification, source and approval review');
    }
    if (options.emittedSiblings && (options.verificationPlan || options.focusedTestPlan || options.approvalRequest
        || options.all || options.files.length)) throw new Error('Emitted sibling inspection is separate from other review modes');
    return options;
}

/** Validate observed timestamps as evidence only; no wall-clock deadline is derived from them. */
function observedVerificationStart(value) {
    const parsed = typeof value === 'string' ? Date.parse(value) : NaN;
    if (!Number.isFinite(parsed) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/u.test(value)
        || ![new Date(parsed).toISOString(), new Date(parsed).toISOString().replace('.000Z', 'Z')].includes(value)
        || parsed > Date.now()) throw new Error('Verification start must record an actual observed UTC start');
    return value;
}

/** Reject superseded agent deadlines instead of accidentally treating them as operative bounds. */
function rejectVerificationDeadlines(value) {
    if (!value || typeof value !== 'object') return;
    const retired = ['deadlineAt', 'interactiveDeadlineAt', 'commandDeadlineAt', 'executionStop', 'cleanupStop',
        'approvedDeadlineAt', 'timeoutMs'];
    for (const [key, child] of Object.entries(value)) {
        if (retired.includes(key)) throw new Error('Verification uses relative broad-phase allowance, not ' + key);
        rejectVerificationDeadlines(child);
    }
}

/** Admit new broad work from relative execution history; an admitted running batch always finishes. */
function checkVerificationPlan(options) {
    const bytes = fs.readFileSync(options.verificationPlan);
    const plan = JSON.parse(bytes.toString('utf8'));
    const nonempty = value => typeof value === 'string' && value.trim().length > 0;
    const positive = value => Number.isSafeInteger(value) && value > 0;
    const nonnegative = value => Number.isSafeInteger(value) && value >= 0;
    if (plan.schemaVersion !== 3 || plan.scope !== 'broad-suite'
        || !['runId', 'rootTask', 'batch'].every(key => nonempty(plan[key]))) {
        throw new Error('Verification requires schemaVersion 3, broad-suite scope and runId, rootTask and batch; older plans are historical');
    }
    rejectVerificationDeadlines(plan);
    if (!positive(plan.allowanceMs) || !nonnegative(plan.consumedMs)
        || !nonnegative(plan.previousBroadBatches) || plan.implementationFrozen !== true) {
        throw new Error('Verification requires relative allowance, prior broad execution history and frozen implementation');
    }
    if (plan.previousBroadBatches > 0 && !nonempty(plan.followupReason)) {
        throw new Error('Verification follow-up requires the actual changed scope and why passing evidence cannot be reused');
    }

    // Planning/implementation/focused repairs do not start or consume the broad phase.
    // The caller records only actual broad execution, retaining it across agents and handoffs.
    const phase = plan.phase;
    if (!phase || !['prepared', 'running', 'complete'].includes(phase.state) || !nonnegative(phase.elapsedMs)) {
        throw new Error('Verification requires a prepared, running or complete relative phase with observed elapsedMs');
    }
    if (phase.state === 'prepared') {
        if (phase.startedAt != null || phase.elapsedMs !== 0) {
            throw new Error('Verification prepared phase has no actual start or elapsed execution');
        }
    } else observedVerificationStart(phase.startedAt);
    if (!Array.isArray(plan.commands) || !plan.commands.length || plan.commands.some(command => !command
        || !nonempty(command.command) || !positive(command.estimateMs) || !nonnegative(command.marginMs))) {
        throw new Error('Verification commands require exact command strings and investigated estimateMs and marginMs');
    }
    const estimateMs = plan.commands.reduce((total, command) => total + command.estimateMs, 0);
    const marginMs = plan.commands.reduce((total, command) => total + command.marginMs, 0);
    const investigation = plan.investigation;
    if (!Number.isSafeInteger(estimateMs) || !Number.isSafeInteger(marginMs)
        || !investigation || !nonempty(investigation.evidence) || !positive(investigation.cleanupEstimateMs)
        || investigation.estimateMs !== estimateMs || investigation.marginMs !== marginMs) {
        throw new Error('Verification investigation must explain workload and match command estimates, margins and cleanup estimate');
    }

    // A long first batch needs realistic estimates, not an allowance increase or an outer kill timer.
    // Extensions authorize additional broad loops only, with their exact remaining command scope.
    const defaultAllowanceMs = 600_000;
    if (plan.allowanceMs > defaultAllowanceMs) {
        const extension = plan.extension;
        if (!extension || !nonempty(extension.maintainerResponse) || !positive(extension.addedAllowanceMs)
            || extension.addedAllowanceMs !== plan.allowanceMs - defaultAllowanceMs
            || JSON.stringify(extension.approvedCommands) !== JSON.stringify(plan.commands.map(command => command.command))) {
            throw new Error('Verification extension requires the actual maintainer response, relative added allowance and exact commands');
        }
    } else if (plan.extension !== undefined) {
        throw new Error('Verification default allowance must not carry a reusable extension');
    }
    const consumedMs = plan.consumedMs + phase.elapsedMs;
    if (!Number.isSafeInteger(consumedMs)) throw new Error('Verification elapsed totals must remain safe integers');
    const remainingMs = Math.max(0, plan.allowanceMs - consumedMs);
    if (phase.state === 'prepared' && remainingMs === 0) {
        throw new Error('Verification allowance exhausted: do not start another broad batch; active runs finish and focused repair remains separate');
    }
    return {mode: 'verification-admission', schemaVersion: 3, runId: plan.runId, rootTask: plan.rootTask,
        manifest: options.verificationPlan, identity: createHash('sha256').update(bytes).digest('hex'),
        checkedAt: new Date().toISOString(), scope: plan.scope, batch: plan.batch,
        phase: {...phase, startedAt: phase.startedAt ?? null}, anchor: 'actual-first-broad-command',
        allowanceMs: plan.allowanceMs, consumedMs, remainingMs, commands: plan.commands, investigation,
        mayStartBatch: phase.state === 'prepared', mayContinueBatch: phase.state === 'running',
        cancelRunningCommands: false, errors: [],
        limitations: [
            'Admission validates declared relative history only; it does not authenticate maintainer approval or prove actual source identity, elapsed execution or attempt history.',
            'Record the phase start only when the first broad command actually starts. Prepared-plan age, investigation, implementation, review, diagnostics, typechecks and focused one-test repair do not consume this allowance.',
            'No command is launched or cancelled here. An admitted active batch and all declared child phases finish even after the allowance or an execution estimate is exceeded.',
            'Root and delegates share actual broad execution history. Exhaustion prevents another broad loop; it never stops active tests, result collection, cleanup or ordinary authorized work.',
            'Do not append unadmitted commands to a running plan or reset consumed history. Behavioral test and hook budgets remain separate; this metadata report does not supervise them.',
        ]};
}

/** Check one focused repair invocation against its task-wide per-test ledger, without a broad-phase clock. */
function checkFocusedTestPlan(options) {
    const bytes = fs.readFileSync(options.focusedTestPlan);
    const plan = JSON.parse(bytes.toString('utf8'));
    const nonempty = value => typeof value === 'string' && value.trim().length > 0;
    if (plan.schemaVersion !== 1 || !['runId', 'rootTask', 'testId', 'command'].every(key => nonempty(plan[key]))
        || !Number.isSafeInteger(plan.priorAttempts) || plan.priorAttempts < 0
        || !Number.isSafeInteger(plan.attempt) || plan.attempt !== plan.priorAttempts + 1 || plan.attempt > 3) {
        throw new Error('Focused test plan requires one exact test/command and actual priorAttempts with attempt = priorAttempts + 1, at most three');
    }
    rejectVerificationDeadlines(plan);
    return {mode: 'focused-test-admission', runId: plan.runId, rootTask: plan.rootTask, testId: plan.testId,
        command: plan.command, priorAttempts: plan.priorAttempts, attempt: plan.attempt, maximumAttempts: 3,
        manifest: options.focusedTestPlan, identity: createHash('sha256').update(bytes).digest('hex'),
        consumesBroadAllowance: false, errors: [], limitations: [
            'This read-only report cannot authenticate the ledger or prove that a command selects exactly one test.',
            'Count actual focused repair invocations across source edits, agents, handoffs and continuations. Broad discovery observations are retained separately and do not consume focused tries.',
            'No command is launched or cancelled here. Stop new focused attempts after three; existing running tests always retain their real outcome and cleanup.',
        ]};
}

/** Repository-relative paths are compared uniformly on Windows and Linux. */
function toPosix(value) {
    return value.replaceAll('\\', '/');
}

/** Missing or empty inventories must fail instead of silently disabling a policy rule. */
function validateConfig(config) {
    if (config.schemaVersion !== 1) throw new Error('Unsupported development policy configuration');
    function isSourcePath(value) {
        return typeof value === 'string' && value.startsWith('src/') && !value.includes('\\')
            && value.split('/').every(segment => segment && segment !== '.' && segment !== '..');
    }

    // Missing/empty inventories would turn enforcement into a silent no-op.
    // Reject them before any source is read or a result can be called clean.
    for (const name of ['declarationDirectory', 'databaseServiceDirectory']) {
        if (!isSourcePath(config[name])) throw new Error(`Invalid policy boundary: ${name}`);
    }
    for (const name of ['requestOwnerDirectories', 'requestErrorModules']) {
        if (!Array.isArray(config[name]) || !config[name].length || !config[name].every(isSourcePath)) {
            throw new Error(`Missing or invalid policy inventory: ${name}`);
        }
    }
    const database = config.runtimeDatabaseAccess;
    if (!database || Object.keys(database).sort().join(',') !== 'dataSourceFile,directory,migrationDirectories,migrationHelperFiles'
        || !isSourcePath(database.directory) || !config.databaseServiceDirectory.startsWith(database.directory + '/')
        || !config.requestOwnerDirectories.every(directory => directory.startsWith(database.directory + '/'))
        || !isSourcePath(database.dataSourceFile) || !database.dataSourceFile.startsWith(database.directory + '/')
        || !database.dataSourceFile.endsWith('.ts')) throw new Error('Invalid runtime database boundary inventory');
    for (const name of ['migrationDirectories', 'migrationHelperFiles']) {
        if (!Array.isArray(database[name]) || !database[name].length
            || !database[name].every(owner => isSourcePath(owner) && owner.startsWith(database.directory + '/')
                && (name !== 'migrationHelperFiles' || owner.endsWith('.ts')))) {
            throw new Error(`Missing or invalid runtime database exception inventory: ${name}`);
        }
    }
    const supported = new Set(['.ts', '.mts', '.cts', '.vue']);
    if (!Array.isArray(config.sourceExtensions) || !config.sourceExtensions.length
        || config.sourceExtensions.some(extension => !supported.has(extension))) throw new Error('Invalid source extension inventory');
    if (!Array.isArray(config.manualReview) || !config.manualReview.length
        || config.manualReview.some(criterion => typeof criterion !== 'string' || !criterion.trim())) {
        throw new Error('Missing required human review criteria');
    }
    const owner = config.sessionStagingOwner;
    if (!owner || Object.keys(owner).sort().join(',') !== 'file,operation' || !isSourcePath(owner.file)
        || !owner.file.endsWith('.ts') || !/^[A-Za-z_$][\w$]*$/u.test(owner.operation)) {
        throw new Error('Invalid exact session staging owner');
    }
}

/** Read authored source only; generated/ignored output is excluded by Git's inventory. */
function git(root, args) {
    return execFileSync('git', ['-C', root, '-c', 'core.quotepath=false', ...args], {encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe']});
}

/** Inventory fixtures may have no commit; any other Git failure remains a tool error. */
function hasGitHead(root) {
    try {
        git(root, ['rev-parse', '--verify', '--quiet', 'HEAD']);
        return true;
    } catch (error) {
        if (error.status === 1) return false;
        throw error;
    }
}

/** Collect the working tree including staged and untracked files, without mutations. */
function sourceInventory(root) {
    return [...new Set(git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
        .split('\0').filter(Boolean))].map(toPosix).filter(file => file.startsWith('src/'));
}

/** Inspect authored TypeScript contracts in application code, tests and tooling alike.
 * Git owns generated-file exclusions; declaration files are the permitted contract owners. */
function checkDeclarationPlacement(root, config, errors) {
    const inventory = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
    const files = [...new Set(inventory.split('\0').filter(Boolean))].map(toPosix);

    // Worktree and separately staged content are independent evidence. Neither a scoped
    // readability selection nor restoring a worktree file may conceal a staged contract.
    for (const file of files) {
        if (!config.sourceExtensions.includes(path.extname(file))) continue;
        if (fs.existsSync(path.join(root, file))) inspect(file, readSource(root, file), false);
    }
    if (!hasGitHead(root)) return;
    const staged = git(root, ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z', 'HEAD']);
    for (const file of staged.split('\0').filter(Boolean).map(toPosix)) {
        if (!config.sourceExtensions.includes(path.extname(file))) continue;
        inspect(file, git(root, ['show', ':' + file]), true);
    }

    /** TypeScript AST nodes distinguish type-only shapes from executable classes and object values. */
    function inspect(file, text, staged) {
        if (file.endsWith('.d.ts')) {
            if (!file.startsWith(config.declarationDirectory + '/')) {
                errors.push({file, line: 1, rule: 'declaration-placement', ...(staged ? {snapshot: 'index'} : {}),
                    message: 'Authored declaration files belong in an appropriate src/types/*.d.ts owner.'});
            }
            return;
        }
        for (const block of sourceBlocks(file, text)) {
            const source = ts.createSourceFile(file + '.ts', block.text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

            // Parsing remains a tool failure rather than silently reducing the inspected scope.
            if (source.parseDiagnostics.length) throw new Error(`Cannot parse declaration inventory: ${file}`);
            visit(source);

            /** Report the outermost contract once; its nested shapes move with its declaration owner. */
            function visit(node) {
                if (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)
                    || ts.isTypeLiteralNode(node) || ts.isMappedTypeNode(node)
                    || ts.isFunctionTypeNode(node) || ts.isConstructorTypeNode(node) || ts.isTupleTypeNode(node)
                    || isInlineFiniteVocabulary(node, file)) {
                    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 + block.lineOffset;
                    errors.push({file, line, rule: 'declaration-placement', ...(staged ? {snapshot: 'index'} : {}),
                        message: 'Declaration-only aliases, interfaces, callable, constructor, tuple, finite-vocabulary and structural contracts belong in an appropriate src/types/*.d.ts owner.'});
                    return;
                }
                ts.forEachChild(node, visit);
            }
        }
    }

    /** Nullability and primitive boolean choices compose existing types; other literal choices define a contract. */
    function isInlineFiniteVocabulary(node, file) {
        if (!ts.isUnionTypeNode(node)) return false;
        const members = unionMembers(node);
        const literals = members.filter(member => ts.isLiteralTypeNode(member)
            && member.literal.kind !== ts.SyntaxKind.NullKeyword);
        const booleanKinds = [ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword];
        const primitiveBoolean = members.some(member => member.kind === ts.SyntaxKind.BooleanKeyword)
            || booleanKinds.every(kind => literals.some(member => member.literal.kind === kind));
        if (!literals.some(member => !primitiveBoolean || !booleanKinds.includes(member.literal.kind))) return false;

        // Only an actual utility selector over a referenced contract receives the exemption.
        // Array/Promise/Record and other generic wrappers still contain a new choice definition.
        let argument = node;
        while (ts.isParenthesizedTypeNode(argument.parent)) argument = argument.parent;
        const parent = argument.parent;
        return !(ts.isTypeReferenceNode(parent) && isUtilitySelector(parent, file)
            && parent.typeArguments?.[1] === argument && isContractReference(parent.typeArguments[0]));
    }

    /** Recognize the standard selectors and the existing shared required-key selector, including import aliases. */
    function isUtilitySelector(reference, file) {
        if (!ts.isIdentifier(reference.typeName)) return false;
        const name = reference.typeName.text;
        if (hasLocalTypeBinding(reference, name)) return false;
        const statements = reference.getSourceFile().statements;
        for (const statement of statements) {
            if (ts.isImportEqualsDeclaration(statement) && statement.name.text === name) return false;
            if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
                if (statement.importClause?.name?.text === name) return false;
                const bindings = statement.importClause?.namedBindings;
                if (bindings && ts.isNamespaceImport(bindings) && bindings.name.text === name) return false;
                const imported = bindings && ts.isNamedImports(bindings)
                    ? bindings.elements.find(element => element.name.text === name) : undefined;
                if (!imported) continue;
                const owner = path.posix.normalize(path.posix.join(path.posix.dirname(file), statement.moduleSpecifier.text));
                return (imported.propertyName ?? imported.name).text === 'WithRequired' && owner === 'src/types/UtilTypes';
            }
        }
        return ['Pick', 'Omit', 'Extract', 'Exclude'].includes(name);
    }

    /** A local type parameter or declaration takes precedence over a global utility with the same name. */
    function hasLocalTypeBinding(reference, name) {
        for (let scope = reference.parent; scope; scope = scope.parent) {
            if (scope.typeParameters?.some(parameter => parameter.name.text === name)) return true;
            if ((ts.isClassDeclaration(scope) || ts.isClassExpression(scope)) && scope.name?.text === name) return true;
            if (scope.statements?.some(statement => (ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement)
                || ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement) || ts.isModuleDeclaration(statement))
                && statement.name?.text === name)) return true;
        }
        return false;
    }

    /** Parentheses and nested unions cannot hide a literal sentinel among referenced or primitive members. */
    function unionMembers(node) {
        if (ts.isParenthesizedTypeNode(node)) return unionMembers(node.type);
        return ts.isUnionTypeNode(node) ? node.types.flatMap(unionMembers) : [node];
    }

    /** Syntactic reference composition supports selectors without exempting a newly defined primitive vocabulary. */
    function isContractReference(node) {
        if (!node) return false;
        if (ts.isParenthesizedTypeNode(node)) return isContractReference(node.type);
        if (ts.isTypeReferenceNode(node) || ts.isIndexedAccessTypeNode(node) || ts.isTypeQueryNode(node)) return true;
        if (ts.isTypeOperatorNode(node)) return isContractReference(node.type);
        return (ts.isUnionTypeNode(node) || ts.isIntersectionTypeNode(node)) && node.types.every(member =>
            member.kind === ts.SyntaxKind.UndefinedKeyword || ts.isLiteralTypeNode(member)
            && member.literal.kind === ts.SyntaxKind.NullKeyword || isContractReference(member));
    }
}

/**
 * Changed line ranges include the index and worktree against HEAD. New untracked
 * files have no diff hunk, so their whole source is checked. Deletions have no current
 * methods to inspect. No source or Git baseline is rewritten to obtain a clean result.
 */
function changedRanges(root, staged = false) {
    const ranges = new Map();
    const argumentsList = ['diff', '--no-ext-diff', '--unified=0', '--src-prefix=a/', '--dst-prefix=b/'];
    if (staged) argumentsList.push('--cached');
    argumentsList.push('HEAD', '--', 'src');
    const diff = git(root, argumentsList);
    let file;
    for (const line of diff.split('\n')) {
        if (line.startsWith('+++ ')) {
            const raw = line.slice(4).trim();
            file = raw === '/dev/null' ? undefined : toPosix(raw.startsWith('"') ? JSON.parse(raw) : raw).slice(2);
        } else if (file) {
            const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/u.exec(line);
            if (!hunk) continue;
            const start = Number(hunk[1]);
            const count = hunk[2] === undefined ? 1 : Number(hunk[2]);
            if (!ranges.has(file)) ranges.set(file, []);

            // A removed comment/statement still touches its surviving operation.
            // Zero added lines must not make a documentation deletion invisible.
            ranges.get(file).push({start: Math.max(1, start), end: Math.max(1, start + Math.max(1, count) - 1)});
        }
    }
    if (!staged) {
        const untracked = git(root, ['ls-files', '-z', '--others', '--exclude-standard', '--', 'src']).split('\0').filter(Boolean);
        for (const file of untracked) ranges.set(toPosix(file), [{start: 1, end: Infinity}]);
    }
    return ranges;
}

/** Validate configured paths before reading; symlinks cannot extend the source scope. */
function readSource(root, relative) {
    const absolute = path.resolve(root, relative);
    const realRoot = fs.realpathSync(root);
    const realFile = fs.realpathSync(absolute);
    if (!realFile.startsWith(realRoot + path.sep)) throw new Error(`Source escapes repository: ${relative}`);
    return fs.readFileSync(realFile, 'utf8');
}

/** Report locations, not complete source text or potentially private runtime values. */
function finding(file, source, node, lineOffset, rule, message) {
    return {file, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 + lineOffset, rule, message};
}

/** Property names are syntax evidence only; computed runtime names remain a human-review boundary. */
function propertyName(node) {
    if (ts.isPropertyAccessExpression(node)) return node.name.text;
    if (ts.isElementAccessExpression(node) && node.argumentExpression
        && ts.isStringLiteralLike(node.argumentExpression)) return node.argumentExpression.text;
    if (ts.isPropertyAssignment(node) || ts.isPropertyDeclaration(node) || ts.isPropertySignature(node)) {
        if (ts.isIdentifier(node.name) || ts.isStringLiteralLike(node.name)) return node.name.text;
        if (ts.isComputedPropertyName(node.name) && ts.isStringLiteralLike(node.name.expression)) return node.name.expression.text;
    }
    return undefined;
}

/** Recognize the explicit Express session contract without confusing the database Session entity with it. */
function isSessionType(node, sessionImports) {
    if (!node) return false;
    if (ts.isIndexedAccessTypeNode(node) && ts.isLiteralTypeNode(node.indexType)
        && ts.isStringLiteral(node.indexType.literal) && node.indexType.literal.text === 'session'
        && ts.isTypeReferenceNode(node.objectType)) {
        return node.objectType.typeName.getText().split('.').at(-1) === 'Request';
    }
    if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName)) return sessionImports.has(node.typeName.text);
    if (ts.isUnionTypeNode(node) || ts.isIntersectionTypeNode(node)) return node.types.some(type => isSessionType(type, sessionImports));
    if (ts.isParenthesizedTypeNode(node) || ts.isTypeOperatorNode(node)) return isSessionType(node.type, sessionImports);
    return false;
}

/** Collect obvious typed/assigned Session aliases, without claiming interprocedural or arbitrary alias analysis. */
function sessionBindings(source) {
    const imports = new Set();
    const bindings = new Set();
    const factories = new Set();
    const declarations = [];

    /** Inventory explicit imports and local declaration nodes before following their aliases. */
    function collect(node) {

        // An application entity named Session is unrelated to the Express class.
        // Only the explicit package import supplies an additional Session type name.
        if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)
            && node.moduleSpecifier.text === 'express-session' && node.importClause?.namedBindings
            && ts.isNamedImports(node.importClause.namedBindings)) {
            for (const element of node.importClause.namedBindings.elements) {
                if (['Session', 'SessionData'].includes(element.propertyName?.text ?? element.name.text)) imports.add(element.name.text);
            }
        }
        if ((ts.isVariableDeclaration(node) || ts.isParameter(node)) && ts.isIdentifier(node.name)) declarations.push(node);
        if (ts.isFunctionDeclaration(node) && node.name) declarations.push(node);
        ts.forEachChild(node, collect);
    }
    collect(source);

    // Typed parameters and helper results seed the finite local alias inventory.
    for (const node of declarations) {
        if (!isSessionType(node.type, imports)) continue;
        if (ts.isFunctionDeclaration(node)) factories.add(node.name.text);
        else bindings.add(node.name.text);
    }

    /** Follow local aliases until the finite set stops growing; no source is executed. */
    function isSession(node) {
        if (!node) return false;
        if (ts.isIdentifier(node)) return bindings.has(node.text);
        if (propertyName(node) === 'session') return true;
        if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) return isSessionType(node.type, imports) || isSession(node.expression);
        if (ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node)) return isSession(node.expression);
        return ts.isCallExpression(node) && ts.isIdentifier(node.expression) && factories.has(node.expression.text);
    }
    let changed = true;
    while (changed) {
        changed = false;
        for (const node of declarations) {
            if (!ts.isVariableDeclaration(node) || bindings.has(node.name.text) || !isSession(node.initializer)) continue;
            bindings.add(node.name.text);
            changed = true;
        }
    }
    return {imports, isSession};
}

/** Only the named existing top-level identity staging operation owns isolated construction/save deferral. */
function isSessionStagingOwner(file, node, config) {
    if (file !== config.sessionStagingOwner.file) return false;

    // A similarly named nested helper or another file cannot inherit the exception.
    for (let owner = node.parent; owner; owner = owner.parent) {
        if (ts.isFunctionDeclaration(owner) && owner.name?.text === config.sessionStagingOwner.operation
            && ts.isSourceFile(owner.parent)) return true;
    }
    return false;
}

/** A mutable Session on another Express request member introduces a second request lifecycle. */
function isExpressRequestMember(node) {
    if (!ts.isPropertySignature(node) || !ts.isInterfaceDeclaration(node.parent) || node.parent.name.text !== 'Request') return false;

    // Limit declaration evidence to the established Express augmentation namespaces.
    for (let owner = node.parent.parent; owner; owner = owner.parent) {
        if (ts.isModuleDeclaration(owner) && ['express', 'express-serve-static-core', 'Express'].includes(owner.name.text)) return true;
    }
    return false;
}

/** Recognize a literal save descriptor without treating unrelated model properties as Session hooks. */
function hasSaveProperty(node) {
    if (!ts.isObjectLiteralExpression(node)) return false;

    // Literal descriptors are inspectable without executing computed property names.
    for (const property of node.properties) {
        if (propertyName(property) === 'save') return true;
    }
    return false;
}

/**
 * Check recognizable session ownership globally, including separately changed index blobs.
 * The exact existing transaction exception records ownership, never approval for new callers.
 * Ordinary saves, immutable actors and unrelated model methods remain outside this rule.
 */
function checkSessionOwnership(file, source, lineOffset, config, errors) {
    const bindings = sessionBindings(source);

    /** Inspect construction/interception syntax separately from ordinary Session method calls. */
    function visit(node) {

        // Declaration ownership is global, even if no executable line was edited.
        if (isExpressRequestMember(node) && propertyName(node) !== 'session' && isSessionType(node.type, bindings.imports)) {
            errors.push(finding(file, source, node, lineOffset, 'request-session-owner',
                'Keep one middleware-managed request Session; an extra writable Session requires an explicit ownership decision.'));
        }
        if (!isSessionStagingOwner(file, node, config)) {
            let construction = false;
            let saveOverride = false;
            if (ts.isCallExpression(node)) {

                // This conservative name match requires human receiver-type review.
                construction = propertyName(node.expression) === 'createSession';
                const method = propertyName(node.expression);
                const receiver = ts.isPropertyAccessExpression(node.expression) || ts.isElementAccessExpression(node.expression)
                    ? node.expression.expression : undefined;
                if (receiver && ts.isIdentifier(receiver) && ['Object', 'Reflect'].includes(receiver.text)
                    && bindings.isSession(node.arguments[0])) {

                    // Descriptor replacement and direct assignment share the same save-lifecycle risk.
                    if (method === 'defineProperty') saveOverride = Boolean(node.arguments[1]
                        && ts.isStringLiteralLike(node.arguments[1]) && node.arguments[1].text === 'save');
                    else if (['defineProperties', 'assign'].includes(method)) {
                        saveOverride = node.arguments.slice(1).some(hasSaveProperty);
                    }
                }
            } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken
                && propertyName(node.left) === 'save') {
                saveOverride = bindings.isSession(node.left.expression);
            }
            if (construction || saveOverride) errors.push(finding(file, source, node, lineOffset, 'session-lifecycle-owner',
                'Session construction/save interception belongs only to the exact approved identity staging operation; review changed ownership before implementation.'));
        }
        ts.forEachChild(node, visit);
    }
    visit(source);
}

/** Read the six labels from their authoritative policy instead of maintaining a second wording inventory. */
function approvalLabels(root) {
    const policy = readSource(root, 'docs/policies/DEVELOPMENT_POLICY.md');
    const invalidLabels = 'Cannot identify the six authoritative approval labels';
    const heading = /^### Required change explanation(?: \([^\r\n]+\))?\r?$/mu.exec(policy);
    if (!heading) throw new Error(invalidLabels);

    // Later policy decisions can have their own labelled bullets. Only this
    // section owns approval fields; deeper explanation headings remain inside it.
    const remaining = policy.slice(heading.index + heading[0].length);
    const nextHeading = /^#{1,3}[ \t]+\S/mu.exec(remaining);
    const section = remaining.slice(0, nextHeading?.index ?? remaining.length);
    const labels = [...section.matchAll(/^- \*\*([^*\r\n]+):\*\*/gmu)].map(match => match[1]);
    if (labels.length !== 6 || labels[0] !== 'Reason' || labels.at(-1) !== 'History') {
        throw new Error(invalidLabels);
    }
    return labels;
}

/** Literal policy labels and request identifiers cannot become regular-expression instructions. */
function escapePattern(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/** Recognize ordinary bold/plain Markdown request headings without judging their substantive decision. */
function approvalHeading(lines, reasonLine) {

    // Use only the preceding visible heading, never an identifier borrowed from another question.
    for (let line = reasonLine - 1; line >= 0; line -= 1) {
        if (!lines[line].trim()) continue;
        const heading = /^\s*(?:#{1,6}\s+)?(?:\*\*)?([A-Za-z][A-Za-z0-9_-]{0,31})(?:(?:\*\*)?\s*[—–:-]\s+|(?:\*\*)?\s*$)/u.exec(lines[line]);
        return heading ? {id: heading[1], line} : undefined;
    }
    return undefined;
}

/**
 * Preflight only the observable format of proposed conversation text. No application source is
 * loaded, no receipt is written, and syntax never establishes informed approval.
 * Independent and root reviewers still inspect the exact explanation and decision.
 */
function checkApprovalRequest(options) {

    // The policy owns field wording; the supplied text is read without storing
    // it, inspecting application sources or treating its answer as approval.
    const labels = approvalLabels(options.root);
    const text = new TextDecoder('utf-8', {fatal: true}).decode(fs.readFileSync(options.approvalRequest));
    const lines = text.split(/\r?\n/u);
    const labelPattern = new RegExp(`^\\s*(?:[-*]\\s+)?(?:\\*\\*)?(${labels.map(escapePattern).join('|')})(?:\\*\\*)?:(?:\\*\\*)?[ \\t]*(.*)$`, 'u');
    const fields = [];
    for (let line = 0; line < lines.length; line += 1) {
        const field = labelPattern.exec(lines[line]);
        if (field) fields.push({label: field[1], value: field[2], line});
    }
    const errors = [];
    function reject(line, message) {
        errors.push({line: line + 1, rule: 'approval-request-format', message});
    }
    const starts = fields.flatMap((field, index) => field.label === labels[0] ? [index] : []);
    if (!starts.length) reject(0, 'Supply the six nonempty policy-labelled fields, followed by a direct decision question and policy link.');
    if (fields.length && fields[0].label !== labels[0]) reject(fields[0].line, 'An approval request must begin with Reason.');
    const requests = starts.map((start, index) => ({
        fields: fields.slice(start, starts[index + 1] ?? fields.length),
        heading: approvalHeading(lines, fields[start].line),
    }));
    const identifiers = new Set();

    // Review each request independently so a neighbouring explanation or rule
    // link cannot satisfy a missing decision's required structure.
    for (let index = 0; index < requests.length; index += 1) {
        const request = requests[index];
        const first = request.fields[0].line;
        const next = requests[index + 1];
        const end = next ? next.heading?.line ?? next.fields[0].line : lines.length;
        if (request.fields.map(field => field.label).join('\n') !== labels.join('\n')) {
            reject(first, 'Include each of the six policy fields exactly once in the required order.');
        }
        const history = request.fields.find(field => field.label === labels.at(-1));
        let questionLine = -1;
        if (history) {

            // A question mark in the History label/value is not a following decision question.
            questionLine = lines.findIndex((line, position) => position > history.line && position < end && line.includes('?'));
        }
        if (questionLine < 0) reject(history?.line ?? first, 'Follow History with a direct decision question.');
        for (let field = 0; field < request.fields.length; field += 1) {
            const current = request.fields[field];
            const limit = request.fields[field + 1]?.line ?? (questionLine < 0 ? end : questionLine);
            if (![current.value, ...lines.slice(current.line + 1, limit)].join('\n').trim()) {
                reject(current.line, `${current.label} must contain an explanation.`);
            }
        }
        const question = questionLine < 0 ? '' : lines.slice(questionLine, end).join('\n');
        if (!/\[[^\]\r\n]+\]\([^\)\r\n]*docs\/policies\/DEVELOPMENT_POLICY\.md#required-change-explanation-2026-10-13\)/u.test(question)) {
            reject(questionLine < 0 ? first : questionLine, 'Link the governing required-change-explanation rule after the question.');
        }
        if (requests.length > 1) {
            const id = request.heading?.id;
            if (!id || identifiers.has(id.toLowerCase())) reject(first, 'Give each simultaneous request a distinct visible heading identifier.');
            if (id) {
                identifiers.add(id.toLowerCase());
                if (questionLine < 0 || !new RegExp(`\\b${escapePattern(id)}\\b`, 'u').test(lines[questionLine])) {
                    reject(questionLine < 0 ? first : questionLine, 'Repeat this request identifier in its direct question.');
                }
            }
        }
    }
    return {mode: 'approval-request', checkedRequests: requests.length, errors, limitations: [
            'Structural preflight only: it cannot establish clarity, scope, authorization provenance or approval.',
            'Independent nonauthor and root semantic review of the exact request remain mandatory before presentation.',
            'Present every outstanding question and its complete required explanation in the final answer. This tool cannot verify conversation channels or actual delivery.',
        ]};
}

/**
 * DBAL cannot import request-owned modules or contextual errors, including aliases,
 * namespace imports, re-exports, type imports and literal require/import calls.
 * Type-only DBAL contracts belong in src/types; aliases do not hide the module owner.
 */
function checkServiceDependency(root, file, source, node, specifier, config, errors) {
    if (!specifier.startsWith('.')) return;
    const resolved = toPosix(path.relative(root, path.resolve(root, path.dirname(file), specifier)));
    const module = (resolved.endsWith('.js') ? resolved.slice(0, -3) + '.ts' : resolved).toLowerCase();
    const requestOwner = config.requestOwnerDirectories.some(directory => module === directory || module.startsWith(directory + '/'));
    const requestError = config.requestErrorModules.some(owner => module === owner || module + '.ts' === owner);
    if (requestOwner || requestError) errors.push(finding(file, source, node, 0, 'pure-dbal',
        `Database service imports request-owned module ${specifier}; use a declaration contract or controller callback.`));
}

/** Inspect dependency syntax without evaluating or importing application code. */
function checkService(root, file, source, config, errors) {

    // Inspect the import node's module, not the local identifier: named aliases,
    // namespaces and import-equals bindings all retain the same request owner.
    function visit(node) {
        if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
            checkServiceDependency(root, file, source, node, node.moduleSpecifier.text, config, errors);
        } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
            checkServiceDependency(root, file, source, node, node.argument.literal.text, config, errors);
        } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)
            && node.moduleReference.expression && ts.isStringLiteral(node.moduleReference.expression)) {
            checkServiceDependency(root, file, source, node, node.moduleReference.expression.text, config, errors);
        } else if (ts.isCallExpression(node) && node.arguments.length
            && (ts.isStringLiteral(node.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(node.arguments[0]))
            && ((ts.isIdentifier(node.expression) && node.expression.text === 'require') || node.expression.kind === ts.SyntaxKind.ImportKeyword)) {
            checkServiceDependency(root, file, source, node, node.arguments[0].text, config, errors);
        }
        ts.forEachChild(node, visit);
    }
    visit(source);
}

/** Runtime persistence is service-owned. Migrations and their exact shared helper
 * retain separately declared schema responsibilities, rather than a name-based exception. */
function isRuntimeDatabaseSource(file, config) {
    const database = config.runtimeDatabaseAccess;
    return file.startsWith(database.directory + '/') && !file.endsWith('.d.ts')
        && !file.startsWith(config.databaseServiceDirectory + '/')
        && !database.migrationDirectories.some(directory => file.startsWith(directory + '/'))
        && !database.migrationHelperFiles.includes(file);
}

/** Trace finite local ORM aliases through lexical symbols, never receiver names.
 * The in-memory program binds this file only: no application module, DB or library
 * implementation is loaded, and arbitrary dynamic/interprocedural data flow is unproved. */
function runtimeOrmBindings(file, source, config) {
    const program = ts.createProgram([source.fileName], {noResolve: true, noLib: true}, {
        getSourceFile: name => name === source.fileName ? source : undefined,
        getDefaultLibFileName: () => '', writeFile() {}, getCurrentDirectory: () => '',
        getDirectories: () => [], fileExists: name => name === source.fileName,
        readFile: name => name === source.fileName ? source.text : undefined,
        getCanonicalFileName: name => name, useCaseSensitiveFileNames: () => true, getNewLine: () => '\n',
    });
    const checker = program.getTypeChecker();
    const roles = new Map();
    const types = new Map();
    const namespaces = new Map();
    const calls = new Map();
    const declarations = [];
    const ormTypes = new Map([['DataSource', 'source'], ['EntityManager', 'manager'], ['QueryRunner', 'runner'],
    ['Repository', 'repository'], ['TreeRepository', 'repository'], ['MongoRepository', 'repository'],
    ['BaseEntity', 'repository'], ...['QueryBuilder', 'SelectQueryBuilder', 'InsertQueryBuilder', 'UpdateQueryBuilder',
        'DeleteQueryBuilder', 'SoftDeleteQueryBuilder', 'RestoreQueryBuilder', 'RelationQueryBuilder'].map(name => [name, 'builder'])]);
    const operations = new Set(['getRepository', 'getTreeRepository', 'getMongoRepository', 'getCustomRepository',
        'createEntityManager', 'createQueryBuilder', 'createQueryRunner', 'transaction', 'query', 'sql',
        'find', 'findBy', 'findOne', 'findOneBy', 'findOneOrFail', 'findOneByOrFail', 'findAndCount', 'findAndCountBy',
        'count', 'countBy', 'exists', 'existsBy', 'sum', 'average', 'minimum', 'maximum',
        'save', 'remove', 'insert', 'upsert', 'update', 'updateAll', 'delete', 'deleteAll',
        'softDelete', 'softRemove', 'restore', 'recover', 'increment', 'decrement', 'clear', 'preload', 'merge', 'create',
        'synchronize', 'dropDatabase', 'runMigrations', 'undoLastMigration',
        'startTransaction', 'commitTransaction', 'rollbackTransaction', 'getTable', 'getTables', 'hasTable', 'hasColumn',
        'createTable', 'dropTable', 'addColumn', 'addColumns', 'changeColumn', 'changeColumns', 'dropColumn', 'dropColumns',
        'createForeignKey', 'dropForeignKey', 'createIndex', 'dropIndex']);
    const globalCalls = new Set(['getRepository', 'getTreeRepository', 'getMongoRepository', 'getManager',
        'getConnection', 'createConnection', 'createQueryBuilder', 'getConnectionManager']);

    function symbol(node) { return node && checker.getSymbolAtLocation(node); }
    function unwrap(node) {
        while (node && (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)
            || ts.isTypeAssertionExpression(node) || ts.isNonNullExpression(node) || ts.isAwaitExpression(node))) node = node.expression;
        return node;
    }

    /** Resolve only explicit package/canonical-datasource imports, including literal require/import. */
    function moduleKind(node) {
        node = unwrap(node);
        if (!node) return undefined;
        if (ts.isIdentifier(node)) return namespaces.get(symbol(node));
        if (ts.isCallExpression(node) && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])
            && (node.expression.kind === ts.SyntaxKind.ImportKeyword || ts.isIdentifier(node.expression)
                && node.expression.text === 'require' && !symbol(node.expression))) {
            return importedModule(node.arguments[0].text);
        }
        return undefined;
    }
    function importedModule(specifier) {
        if (specifier === 'typeorm') return 'typeorm';
        if (!specifier.startsWith('.')) return undefined;
        const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier)).replace(/\.js$/u, '.ts');
        const expected = config.runtimeDatabaseAccess.dataSourceFile;
        return resolved === expected || resolved + '.ts' === expected ? 'source' : undefined;
    }
    function bindImport(binding, imported, module) {
        const key = symbol(binding);
        if (module === 'typeorm' && ormTypes.has(imported)) types.set(key, ormTypes.get(imported));
        if (module === 'typeorm' && imported === 'BaseEntity') roles.set(key, 'repository');
        if (module === 'source' && imported === 'AppDataSource') roles.set(key, 'source');
        if (module === 'typeorm' && globalCalls.has(imported)) calls.set(key, {owner: 'source', method: imported});
    }

    /** Collect declarations before fixed-point alias tracing; symbols distinguish shadowed names. */
    function collect(node) {
        if (ts.isImportDeclaration(node) && ts.isStringLiteralLike(node.moduleSpecifier)) {
            const module = importedModule(node.moduleSpecifier.text);
            const bindings = node.importClause?.namedBindings;
            if (module && bindings && ts.isNamespaceImport(bindings)) namespaces.set(symbol(bindings.name), module);
            if (module && bindings && ts.isNamedImports(bindings)) {
                for (const item of bindings.elements) bindImport(item.name, item.propertyName?.text ?? item.name.text, module);
            }
        }
        if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)
            && node.moduleReference.expression && ts.isStringLiteralLike(node.moduleReference.expression)) {
            const module = importedModule(node.moduleReference.expression.text);
            if (module) namespaces.set(symbol(node.name), module);
        }
        if (ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isPropertyDeclaration(node)
            || ts.isPropertySignature(node) || ts.isTypeAliasDeclaration(node) || ts.isBindingElement(node)
            || ts.isClassDeclaration(node)) declarations.push(node);
        ts.forEachChild(node, collect);
    }

    /** Only explicit ORM types and transparent local wrappers establish receiver provenance. */
    function typeRole(node) {
        if (!node) return undefined;
        if (ts.isUnionTypeNode(node) || ts.isIntersectionTypeNode(node)) return node.types.map(typeRole).find(Boolean);
        if (ts.isParenthesizedTypeNode(node) || ts.isTypeOperatorNode(node)) return typeRole(node.type);
        if (!ts.isTypeReferenceNode(node)) return undefined;
        if (ts.isQualifiedName(node.typeName) && namespaces.get(symbol(node.typeName.left)) === 'typeorm') return ormTypes.get(node.typeName.right.text);
        if (!ts.isIdentifier(node.typeName)) return undefined;
        const binding = symbol(node.typeName);

        // Without lib declarations TypeScript may create a transient unresolved
        // symbol for a standard utility. Any actual local/import declaration
        // takes precedence and must not inherit that utility's transparent role.
        return types.get(binding)
            ?? (!binding?.declarations?.length && ['Readonly', 'Pick', 'Omit', 'Partial', 'Required', 'NonNullable'].includes(node.typeName.text)
                ? typeRole(node.typeArguments?.[0]) : undefined);
    }
    function memberRole(owner, member) {
        if (member === 'manager' && ['source', 'runner', 'repository'].includes(owner)) return 'manager';
        if (member === 'queryRunner' && owner === 'manager') return 'runner';
        if (member === 'dataSource' && ['manager', 'runner', 'repository', 'builder'].includes(owner)) return 'source';
        return undefined;
    }
    function resultRole(operation) {
        if (!operation) return undefined;
        if (['getRepository', 'getTreeRepository', 'getMongoRepository', 'getCustomRepository'].includes(operation.method)) return 'repository';
        if (['getManager', 'createEntityManager'].includes(operation.method)) return 'manager';
        if (operation.method === 'createQueryRunner') return 'runner';
        if (['getConnection', 'createConnection'].includes(operation.method)) return 'source';
        if (operation.method === 'createQueryBuilder' || operation.owner === 'builder'
            && !/^(?:get|execute|stream)/u.test(operation.method)) return 'builder';
        return undefined;
    }

    /** Recognize typed receivers and local acquisition chains, without guessing unknown properties. */
    function role(node) {
        node = unwrap(node);
        if (!node) return undefined;
        const key = symbol(ts.isPropertyAccessExpression(node) ? node.name : node);
        const known = roles.get(key);
        if (known) return known;
        if (ts.isNewExpression(node)) return constructorRole(node.expression);
        if (ts.isCallExpression(node)) return resultRole(call(node));
        if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
            const module = moduleKind(node.expression);
            if (module === 'source' && propertyName(node) === 'AppDataSource') return 'source';
            if (module === 'typeorm' && propertyName(node) === 'BaseEntity') return 'repository';
            return memberRole(role(node.expression), propertyName(node));
        }
        return undefined;
    }
    function constructorRole(node) {
        node = unwrap(node);
        if (ts.isIdentifier(node)) return types.get(symbol(node));
        return node && ts.isPropertyAccessExpression(node) && moduleKind(node.expression) === 'typeorm' ? ormTypes.get(node.name.text) : undefined;
    }
    function call(node) {
        const tagged = ts.isTaggedTemplateExpression(node);
        const expression = unwrap(tagged ? node.tag : node.expression);
        if (ts.isIdentifier(expression)) return calls.get(symbol(expression));
        if (!ts.isPropertyAccessExpression(expression) && !ts.isElementAccessExpression(expression)) return undefined;
        const method = propertyName(expression);

        // Modern TypeORM's sql tag dispatches through the same receiver owner.
        // Its template contents supply no new SQL-text or literal-style rule.
        if (tagged && method !== 'sql') return undefined;
        const module = moduleKind(expression.expression);
        const owner = module === 'typeorm' && globalCalls.has(method) ? 'source' : role(expression.expression);
        return owner && (owner === 'builder' || operations.has(method)) ? {owner, method} : undefined;
    }
    collect(source);

    // Finite local alias sets grow monotonically. No initializer or callback is executed.
    let changed = true;
    while (changed) {
        const size = roles.size + types.size + namespaces.size + calls.size;
        for (const node of declarations) {
            if (!node.name || !ts.isIdentifier(node.name)) continue;
            const key = symbol(node.name);
            if (ts.isClassDeclaration(node)) {

                // Explicit ActiveRecord inheritance has ORM static operations;
                // unrelated application classes named BaseEntity supply no evidence.
                for (const clause of node.heritageClauses ?? []) {
                    if (clause.token === ts.SyntaxKind.ExtendsKeyword
                        && clause.types.some(type => constructorRole(type.expression) === 'repository')) roles.set(key, 'repository');
                }
                continue;
            }
            const typed = typeRole(node.type);
            if (ts.isTypeAliasDeclaration(node)) {
                if (typed) types.set(key, typed);
                continue;
            }
            if (typed) roles.set(key, typed);
            const value = role(node.initializer);
            if (value) roles.set(key, value);
            const module = moduleKind(node.initializer);
            if (module) namespaces.set(key, module);
            if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent) && ts.isVariableDeclaration(node.parent.parent)) {
                const initializer = node.parent.parent.initializer;
                const module = moduleKind(initializer);
                const member = node.propertyName?.text ?? node.name.text;
                if (module) bindImport(node.name, member, module);
                const value = memberRole(role(initializer), member);
                if (value) roles.set(key, value);
            }
        }
        changed = size !== roles.size + types.size + namespaces.size + calls.size;
    }
    return {call, constructorRole};
}

/** Flag recognizable runtime ORM operations outside Services in every source snapshot.
 * Bootstrap construction/initialization is distinct from CRUD; migrations retain their exact exceptions. */
function checkRuntimeDatabaseAccess(file, source, lineOffset, config, errors) {
    if (!isRuntimeDatabaseSource(file, config)) return;
    const bindings = runtimeOrmBindings(file, source, config);

    /** A fluent chain is one location; separate callback operations keep their own findings. */
    function visit(node) {
        let violation = (ts.isCallExpression(node) || ts.isTaggedTemplateExpression(node)) && bindings.call(node);
        if (violation && (ts.isPropertyAccessExpression(node.parent) || ts.isElementAccessExpression(node.parent))
            && ts.isCallExpression(node.parent.parent) && bindings.call(node.parent.parent)) violation = false;
        if (ts.isNewExpression(node) && bindings.constructorRole(node.expression) === 'source'
            && file !== config.runtimeDatabaseAccess.dataSourceFile) violation = true;
        if (violation) errors.push(finding(file, source, node, lineOffset, 'runtime-dbal-owner',
            'Runtime TypeORM repository/query/transaction operations belong in database Services; retain feature decisions in their existing caller.'));
        ts.forEachChild(node, visit);
    }
    visit(source);
}

/** Only executable functions have bodies; function types are not anonymous operations. */
function isOperation(node) {
    return (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node)
        || ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node)
        || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)) && node.body !== undefined;
}

/** Assigned callbacks retain descriptive names; ordinary expression selectors stay simple. */
function operationName(node, source) {
    if (node.name) return node.name.getText(source);
    if (ts.isConstructorDeclaration(node)) return 'constructor';
    if (ts.isVariableDeclaration(node.parent) || ts.isPropertyAssignment(node.parent)
        || ts.isPropertyDeclaration(node.parent)) return node.parent.name.getText(source);
    return null;
}

/**
 * This is a coverage heuristic for the existing nontrivial-code comment requirement,
 * not a complexity score or a new formatting limit. Control-flow blocks, iteration,
 * exception handling and nested operations need an explicit maintainer explanation.
 * Nested functions are reviewed separately instead of inflating their parent's flow.
 */
function isNontrivial(node) {
    if (!ts.isBlock(node.body)) return false;
    let nontrivial = false;
    function visit(child) {

        // Nested operations get their own coverage; their body must not be
        // mistaken for an otherwise simple enclosing operation's control flow.
        if (isOperation(child)) {
            nontrivial = true;
            return;
        }
        if (ts.isTryStatement(child) || ts.isSwitchStatement(child) || ts.isForStatement(child)
            || ts.isForOfStatement(child) || ts.isForInStatement(child) || ts.isWhileStatement(child)
            || ts.isDoStatement(child) || (ts.isIfStatement(child)
                && (ts.isBlock(child.thenStatement) || (child.elseStatement && ts.isBlock(child.elseStatement))))) {
            nontrivial = true;
        }
        ts.forEachChild(child, visit);
    }
    ts.forEachChild(node.body, visit);
    return nontrivial;
}

/** Recognize actual comments, not comment-like text inside a string or template. */
function hasBodyComment(body, source) {
    let commented = false;
    const start = body.getStart(source);
    function visit(node) {

        // Parser-owned token boundaries correctly handle template substitutions.
        // A context-free scanner could mistake template text for a code comment.
        const comments = [...ts.getLeadingCommentRanges(source.text, node.getFullStart()) ?? [],
        ...ts.getTrailingCommentRanges(source.text, node.end) ?? []];
        for (const comment of comments) {
            if (comment.pos >= start && comment.end <= body.end) commented = true;
        }

        // Include parser-owned punctuation boundaries: a comment immediately
        // after an opening brace is trailing trivia on that token, not a statement.
        for (const child of node.getChildren(source)) visit(child);
    }
    visit(body);
    return commented;
}

/** Function contracts may sit on a declaration or its owning named variable/property. */
function hasContractComment(node, source) {
    const owner = contractOwner(node);
    return (ts.getLeadingCommentRanges(source.text, owner.getFullStart()) ?? []).length > 0;
}

/** A named arrow's contract belongs to its variable/property, before the arrow itself. */
function contractOwner(node) {
    if (ts.isVariableDeclaration(node.parent)) return node.parent.parent.parent;
    if (ts.isPropertyAssignment(node.parent) || ts.isPropertyDeclaration(node.parent)) return node.parent;
    return node;
}

/** A touched operation includes its leading contract, so comment edits get reviewed too. */
function isTouched(node, source, lineOffset, ranges) {
    const start = source.getLineAndCharacterOfPosition(contractOwner(node).getFullStart()).line + 1 + lineOffset;
    const end = source.getLineAndCharacterOfPosition(node.end).line + 1 + lineOffset;
    return ranges.some(range => range.start <= end && range.end >= start);
}

/** Check nontrivial touched methods while preserving established short callback patterns. */
function checkOperations(file, source, lineOffset, ranges, errors) {
    let reviewedOperations = 0;

    // Presence is the measurable minimum. The separately printed human criteria
    // still require accurate contracts and purposeful internal step explanations.
    function visit(node) {
        if (isOperation(node) && isTouched(node, source, lineOffset, ranges) && isNontrivial(node)) {
            reviewedOperations += 1;
            const name = operationName(node, source);
            if (!hasContractComment(node, source) && !hasBodyComment(node.body, source)) {
                errors.push(finding(file, source, node, lineOffset, 'nontrivial-comments',
                    `${name ?? 'Inline operation'} has nontrivial flow without an explanatory contract or in-code comment.`));
            }

            // A complex anonymous operation inside another anonymous operation is
            // precisely the nested maintainability risk; named helpers remain allowed.
            let ancestor = node.parent;
            while (ancestor && !isOperation(ancestor)) ancestor = ancestor.parent;
            if (!name && ancestor && !operationName(ancestor, source)) errors.push(finding(file, source, node, lineOffset,
                'nested-anonymous-operation', 'Name the nested nontrivial operation and explain its responsibility.'));
        }
        ts.forEachChild(node, visit);
    }
    visit(source);
    return reviewedOperations;
}

/** Parse Vue through its public compiler; both script blocks retain original line numbers. */
function sourceBlocks(file, text) {
    if (!file.endsWith('.vue')) return [{text, lineOffset: 0}];

    // Most synthetic engineering fixtures contain only TypeScript. Load Vue's
    // public parser only when an actual authored or staged SFC needs inspection.
    parseComponent ??= requireSourceParser('vue/compiler-sfc').parse;
    const parsed = parseComponent(text, {filename: file});
    if (parsed.errors.length) throw new Error(`Cannot parse Vue component: ${file}`);

    // Preserve the source offsets for diagnostics in either Vue script owner;
    // template/style content is outside this engineering parser's claims.
    const blocks = [];
    for (const block of [parsed.descriptor.script, parsed.descriptor.scriptSetup]) {
        if (!block) continue;
        if (block.src) throw new Error(`External Vue script requires an explicit source review: ${file}`);
        blocks.push({text: block.content, lineOffset: block.loc.start.line - 1});
    }
    return blocks;
}

/** Collect parser-owned comments without reading comment-like bytes in strings or template text. */
function codeComments(source) {
    const comments = new Map();

    // Token boundaries include comments after braces and before an otherwise empty block closes.
    function visit(node) {
        const ranges = [...ts.getLeadingCommentRanges(source.text, node.getFullStart()) ?? [],
            ...ts.getTrailingCommentRanges(source.text, node.end) ?? []];
        for (const range of ranges) comments.set(range.pos, range);
        for (const child of node.getChildren(source)) visit(child);
    }
    visit(source);
    return [...comments.values()].sort((left, right) => left.pos - right.pos);
}

/** Check observable layout and class ownership; meaningful explanations and cohesive owners still need review. */
function checkSourceLayout(file, source, lineOffset, ranges, errors) {
    const lines = source.text.split(/\r\n?|\n/u);
    const classes = [];

    // Runtime class declarations and expressions both introduce implementation ownership.
    function collectClasses(node) {
        if ((ts.isClassDeclaration(node) || ts.isClassExpression(node))
            && !node.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.DeclareKeyword)) classes.push(node);
        ts.forEachChild(node, collectClasses);
    }
    collectClasses(source);
    if (!file.endsWith('.d.ts') && classes.length > 1) {
        errors.push(finding(file, source, classes[1], lineOffset, 'implementation-owner',
            'Multiple executable classes need distinct implementation files and direct caller adoption.'));
    }

    // Consecutive full-line // lines are one prose block; only its opener needs separation.
    let previous;
    for (const comment of codeComments(source)) {
        const position = source.getLineAndCharacterOfPosition(comment.pos);
        const ending = source.getLineAndCharacterOfPosition(comment.end);
        const line = position.line;
        const touched = ranges.some(range => range.start <= line + 1 + lineOffset
            && range.end >= line + 1 + lineOffset);
        const fullLine = !lines[line].slice(0, position.character).trim()
            && !lines[ending.line].slice(ending.character).trim();
        const continued = previous && comment.kind === ts.SyntaxKind.SingleLineCommentTrivia
            && previous.kind === ts.SyntaxKind.SingleLineCommentTrivia
            && source.getLineAndCharacterOfPosition(previous.end).line === line - 1;
        if (touched && fullLine && line > 0 && lines[line - 1].trim() && !continued) {
            errors.push({file, line: line + 1 + lineOffset, rule: 'comment-block-spacing',
                message: 'Precede the full-line comment block with an empty line to separate its logical step.'});
        }

        // Match recognizable concept/review references, not protocol names or string data.
        const text = source.text.slice(comment.pos, comment.end);
        const opaque = /\b(?:(?:IH|CN|OI|EC|AD|PV|PA|RF|PN|PL|MC|PC|AM|AR|D|G)\d{2}(?:-[A-Z]+)?|[CRU]\d{1,2}[a-z]?)\b/u;
        if (touched && opaque.test(text)) errors.push({file, line: line + 1 + lineOffset,
            rule: 'opaque-requirement-reference',
            message: 'Describe the behavior and constraints directly instead of citing an unexplained requirement or review code.'});
        previous = fullLine ? comment : undefined;
    }
}

/** Inspect authored application, test and tooling layout without executing any source or fixture text. */
function checkAuthoredLayout(options, errors) {
    const files = git(options.root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
        .split('\0').filter(Boolean).map(toPosix);
    const changed = options.all ? undefined : changedRanges(options.root);
    for (const file of new Set(files)) {
        if (!/\.(?:[cm]?[jt]s|vue)$/u.test(file) || !fs.existsSync(path.join(options.root, file))) continue;
        if (options.files.length && !options.files.includes(file)) continue;
        const ranges = options.all ? [{start: 1, end: Infinity}] : changed.get(file) ?? [];
        if (!ranges.length) continue;

        // Vue's own parser isolates script blocks; the TypeScript parser also accepts authored JavaScript.
        for (const block of sourceBlocks(file, readSource(options.root, file))) {
            const source = ts.createSourceFile(file + '.ts', block.text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
            if (source.parseDiagnostics.length) throw new Error(`Cannot parse source layout: ${file}`);
            checkSourceLayout(file, source, block.lineOffset, ranges, errors);
        }
    }
}

/**
 * Inspect separately changed index contents. A staged violation must remain visible
 * when a later worktree edit restores HEAD. Unchanged legacy index sources are not
 * another task delta; the complete working-source boundary inventory is checked above.
 */
function checkStagedSources(options, config, errors) {
    const changed = changedRanges(options.root, true);
    const indexed = new Set(git(options.root, ['ls-files', '-z', '--cached', '--', 'src']).split('\0').filter(Boolean).map(toPosix));
    let checked = 0;
    let reviewedOperations = 0;
    const startingError = errors.length;
    for (const [file, ranges] of changed) {
        if (!indexed.has(file)) continue;
        if (file.startsWith(config.declarationDirectory + '/') && !file.endsWith('.d.ts')) {
            errors.push({file, line: 1, rule: 'declaration-files', message: 'Shared files under src/types must use .d.ts.'});
        }
        if (!config.sourceExtensions.includes(path.extname(file))) continue;
        checked += 1;

        // Git reads this blob without checkout, reset, staging or source execution.
        const text = git(options.root, ['show', ':' + file]);
        for (const block of sourceBlocks(file, text)) {
            const source = ts.createSourceFile(file + '.ts', block.text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
            if (source.parseDiagnostics.length) throw new Error(`Cannot parse staged source: ${file}`);
            checkSessionOwnership(file, source, block.lineOffset, config, errors);
            checkRuntimeDatabaseAccess(file, source, block.lineOffset, config, errors);
            if (file.startsWith(config.databaseServiceDirectory + '/')) checkService(options.root, file, source, config, errors);
            if (!options.files.length || options.files.includes(file)) {
                checkSourceLayout(file, source, block.lineOffset, ranges, errors);
                reviewedOperations += checkOperations(file, source, block.lineOffset, ranges, errors);
            }
        }
    }
    for (let index = startingError; index < errors.length; index += 1) errors[index].snapshot = 'index';
    return {checkedSources: checked, reviewedOperations};
}

/** Detect stale emitted siblings at the existing static-review boundary.
 * Inspect every authored consumer root, but only the root-level configurations
 * in '.', so build/dependency directories never become another source tree. */
function checkEmittedJavascriptSiblings(root, errors) {
    for (const directory of ['src', 'tests', 'scripts', '.']) {
        const absolute = path.join(root, directory);
        if (!fs.existsSync(absolute)) continue;
        const files = new Set(fs.readdirSync(absolute, {recursive: directory !== '.'}));
        for (const file of files) {
            if (/\.d\.(?:ts|mts|cts)$/u.test(file)) continue;
            const extension = path.extname(file);
            const emittedExtension = extension === '.ts' ? '.js' : extension === '.mts' ? '.mjs'
                : extension === '.cts' ? '.cjs' : null;
            if (emittedExtension === null) continue;
            const emitted = file.slice(0, -extension.length) + emittedExtension;
            if (files.has(emitted)) errors.push({file: toPosix(path.join(directory, emitted)), line: 1,
                rule: 'emitted-javascript-sibling', message: 'An emitted JavaScript sibling can shadow maintained TypeScript; build output belongs outside authored source.'});
        }
    }
}

/** Declaration/DBAL/session boundaries apply to the entire authored inventory.
 * Readability applies to touched operations, avoiding an unrelated formatting sweep. */
function buildReport(options) {
    const config = JSON.parse(readSource(options.root, 'docs/policies/development-check.json'));
    validateConfig(config);
    const errors = [];
    checkEmittedJavascriptSiblings(options.root, errors);
    checkDeclarationPlacement(options.root, config, errors);
    checkAuthoredLayout(options, errors);
    const files = sourceInventory(options.root);
    for (const file of options.files) {
        if (!files.includes(file) || !fs.existsSync(path.join(options.root, file))
            || !config.sourceExtensions.includes(path.extname(file)) || file.endsWith('.d.ts')) {
            throw new Error(`Readability scope is not an authored executable source: ${file}`);
        }
    }
    const ranges = options.all ? null : changedRanges(options.root);
    let checkedSources = 0;
    let checkedServiceSources = 0;
    let checkedRuntimeDatabaseSources = 0;
    let reviewedOperations = 0;
    const readabilityFiles = [];
    for (const file of files) {
        if (!fs.existsSync(path.join(options.root, file))) continue;
        if (file.startsWith(config.declarationDirectory + '/') && !file.endsWith('.d.ts')) {
            errors.push({file, line: 1, rule: 'declaration-files', message: 'Shared files under src/types must use .d.ts.'});
        }
        if (!config.sourceExtensions.includes(path.extname(file))) continue;
        const service = file.startsWith(config.databaseServiceDirectory + '/');
        const touched = options.all ? [{start: 1, end: Infinity}] : ranges.get(file) ?? [];
        const review = touched.length && (!options.files.length || options.files.includes(file));
        checkedSources += 1;
        if (service) checkedServiceSources += 1;
        if (isRuntimeDatabaseSource(file, config)) checkedRuntimeDatabaseSources += 1;
        if (review) readabilityFiles.push(file);
        for (const block of sourceBlocks(file, readSource(options.root, file))) {
            const source = ts.createSourceFile(file + '.ts', block.text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
            if (source.parseDiagnostics.length) throw new Error(`Cannot parse source: ${file}`);
            checkSessionOwnership(file, source, block.lineOffset, config, errors);
            checkRuntimeDatabaseAccess(file, source, block.lineOffset, config, errors);
            if (service) checkService(options.root, file, source, config, errors);
            if (review) reviewedOperations += checkOperations(file, source, block.lineOffset, touched, errors);
        }
    }

    // A fixture with no initial commit can use --all for its untracked sources.
    // Normal agent checks require HEAD and also certify the separately staged delta.
    const staged = !hasGitHead(options.root) ? {checkedSources: 0, reviewedOperations: 0, inspected: false}
        : {...checkStagedSources(options, config, errors), inspected: true};
    return {checkedSources, checkedServiceSources, checkedRuntimeDatabaseSources, reviewedOperations, readabilityFiles, staged,
        readabilityScope: options.files.length ? options.files : options.all ? 'all authored sources' : 'working tree changes against HEAD',
        errors, manualReview: config.manualReview, runtimeDatabaseLimitations: [
            'Recognizes explicit TypeORM types/imports, the canonical datasource and finite local acquisition/alias chains.',
            'Arbitrary dynamic names, cross-module return types and untyped callbacks require independent source review; this is not whole-program proof.',
            'Migration exceptions are exact configured scopes; bootstrap construction/initialization is not a runtime CRUD exemption. SQL text and formatting are not checked.',
        ]};
}

/** Fail on observable violations or unavailable prerequisites, without hiding failures. */
async function main() {
    try {
        const options = parseOptions(process.argv.slice(2));
        if (!options.verificationPlan && !options.approvalRequest && !options.focusedTestPlan && !options.emittedSiblings) {
            const typescript = await import('typescript');
            ts = typescript.default;
        }
        const emittedErrors = [];
        if (options.emittedSiblings) checkEmittedJavascriptSiblings(options.root, emittedErrors);
        const report = options.emittedSiblings ? {errors: emittedErrors} : options.verificationPlan ? checkVerificationPlan(options)
            : options.focusedTestPlan ? checkFocusedTestPlan(options)
                : options.approvalRequest ? checkApprovalRequest(options) : buildReport(options);
        if (options.json) console.log(JSON.stringify(report, null, 2));
        else if (options.emittedSiblings) {
            console.log(`Emitted JavaScript siblings: ${report.errors.length} findings.`);
            for (const error of report.errors) console.log(`${error.file}:${error.line} [${error.rule}] ${error.message}`);
        }
        else if (options.verificationPlan) {
            console.log(`Broad verification batch ${report.batch}: ${report.remainingMs} ms admission allowance remains; active commands are never cancelled for that allowance. Identity ${report.identity}.`);
            for (const limitation of report.limitations) console.log(limitation);
        }
        else if (options.focusedTestPlan) {
            console.log(`Focused test ${report.testId}: attempt ${report.attempt} of ${report.maximumAttempts}; no broad-phase clock.`);
            for (const limitation of report.limitations) console.log(limitation);
        }
        else if (options.approvalRequest) {
            console.log(`Approval request syntax: ${report.checkedRequests} request(s); ${report.errors.length} findings.`);
            for (const error of report.errors) console.log(`Line ${error.line} [${error.rule}] ${error.message}`);
            for (const limitation of report.limitations) console.log(limitation);
        }
        else {
            console.log(`Development policy: ${report.checkedSources} source files checked; ${report.errors.length} findings.`);
            console.log(`DBAL inventory: ${report.checkedServiceSources} files; readability: ${report.readabilityFiles.length} files, `
                + `${report.reviewedOperations} nontrivial operations. Scope: ${JSON.stringify(report.readabilityScope)}`);
            console.log(`Separate staged delta: ${report.staged.inspected ? report.staged.checkedSources + ' source files checked' : 'no HEAD baseline in this inventory fixture'}.`);
            console.log(`Runtime ORM boundary: ${report.checkedRuntimeDatabaseSources} non-Service backend files; bounded syntax recognition.`);
            for (const limitation of report.runtimeDatabaseLimitations) console.log(`- ${limitation}`);
            for (const error of report.errors) {
                const snapshot = error.snapshot === 'index' ? ' [index]' : ' [worktree]';
                console.log(`${error.file}:${error.line}${snapshot} [${error.rule}] ${error.message}`);
            }
            console.log('\nRequired human review (a clean syntax report does not certify these):');
            for (const criterion of report.manualReview) console.log(`- ${criterion}`);
        }
        process.exitCode = report.errors.length ? 1 : 0;
    } catch (error) {
        console.error(error.message);
        process.exitCode = 2;
    }
}

await main();
