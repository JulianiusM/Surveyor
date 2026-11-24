/**
 * Run the complete application suite with independently owned MariaDB schemas.
 * All schema writes are confined to this invocation's loopback-only tmpfs container.
 */
import {spawn, spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:net';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import mysql from 'mysql2/promise';

const token = randomBytes(8).toString('hex');
const label = 'surveyor.test.all';
const name = 'surveyor-test-all-' + token;
const image = 'mariadb:10.11';
const rootPassword = randomBytes(24).toString('hex');
let containerId;
let suiteStarted = false;
let suiteDrained = false;

/** Execute a Docker operation without forwarding private setup diagnostics. */
function docker(args, input, environment = process.env) {
    const result = spawnSync('docker', args, {input, env: environment, encoding: 'utf8', windowsHide: true});
    if (result.status !== 0) throw new Error('Docker ' + args[0] + ' failed for ' + name);
    return result.stdout.trim();
}

/** Prove container identity, storage and network boundaries before contacting its server. */
function inspectOwnedContainer() {
    const [container] = JSON.parse(docker(['inspect', containerId]));
    if (container.Id !== containerId || container.Name !== '/' + name || container.Config.Labels[label] !== token
        || container.Config.Image !== image || !Object.hasOwn(container.HostConfig.Tmpfs ?? {}, '/var/lib/mysql')
        || container.Mounts.some(mount => mount.Type === 'bind')) {
        throw new Error('Unrecognized disposable test container');
    }
    return container;
}

/** Execute setup or drainage SQL inside the owned container as its private administrator. */
function adminSql(statement) {
    return docker(['exec', '-i', '-e', 'MYSQL_PWD', containerId, 'mariadb', '-h127.0.0.1', '-uroot', '-N'],
        statement, {...process.env, MYSQL_PWD: rootPassword});
}

/** Wait for the freshly initialized server's loopback-bound listener before granting access. */
async function waitForServer() {
    for (let attempt = 0; attempt < 90; attempt++) {
        try {
            if (adminSql('SELECT 1;') === '1') return;
        } catch {
            // The image initializes its private data directory before starting the server.
        }
        await delay(1000);
    }
    throw new Error('Disposable MariaDB did not become ready');
}

/** Verify each integration or browser account can reach only its exact temporary schema. */
async function verifyTarget({host, port, database, user, password}) {
    const connection = await mysql.createConnection({host, port, database, user, password});
    try {
        const [[identity]] = await connection.query('SELECT DATABASE() AS db, CURRENT_USER() AS account');
        const [rows] = await connection.query('SHOW GRANTS');
        const grants = rows.map(row => String(Object.values(row)[0]).replaceAll('`', '').replaceAll('\\', ''));
        const expected = 'GRANT ALL PRIVILEGES ON ' + database + '.* TO ' + user + '@%';
        if (identity.db !== database || identity.account !== user + '@%' || !grants.includes(expected)
            || grants.some(grant => grant !== expected && !grant.startsWith('GRANT USAGE ON *.* TO '))) {
            throw new Error('Unexpected disposable schema grants');
        }
    } finally {
        await connection.end();
    }
}

/** Select an unused local port for the independently launched built server. */
async function availableApplicationPort() {
    return new Promise((resolve, reject) => {
        const probe = createServer();
        probe.once('error', reject);
        probe.listen(0, '127.0.0.1', () => {
            const {port} = probe.address();
            probe.close(error => error ? reject(error) : resolve(String(port)));
        });
    });
}

/** Run the existing complete runner and wait for every child stage it owns to settle. */
async function runSuite(environment) {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, ['scripts/run-tests.mjs', 'all', '--tier', 'full'],
            {env: environment, stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true});
        let tail = '';
        let receipt;
        child.stdout.pipe(process.stdout, {end: false});
        child.on('spawn', () => { suiteStarted = true; });
        child.stdout.on('data', chunk => {
            if (receipt) return;
            tail = (tail + chunk.toString('utf8')).slice(-65536);
            receipt = /^Execution report: ([^\r\n]+)\r?\n/mu.exec(tail)?.[1];
        });
        child.once('error', reject);
        child.once('close', (code, signal) => {
            suiteDrained = signal === null && completedReceipt(receipt);
            resolve(suiteDrained ? code ?? 1 : 1);
        });
    });
}

/** Accept only a terminal receipt emitted by the complete runner for this invocation. */
function completedReceipt(receipt) {
    if (!receipt) return false;
    const directory = path.resolve('artifacts/test-runs');
    const file = path.resolve(receipt);
    if (path.dirname(file) !== directory || !/^all-[0-9a-f-]+\.json$/u.test(path.basename(file))) return false;
    try {
        const report = JSON.parse(readFileSync(file, 'utf8'));
        if (report.mode !== 'all' || !Number.isFinite(report.elapsedMs)) return false;
        if (report.status === 'prerequisite-failed') return !report.lanes;
        return ['passed', 'failed', 'advisory-review-needed'].includes(report.status)
            && Array.isArray(report.lanes) && report.lanes.length > 0
            && report.lanes.every(lane => typeof lane.finishedAt === 'string');
    } catch {
        return false;
    }
}

try {
    if (process.argv.length !== 2) throw new Error('The isolated command runs the complete suite without arguments');
    containerId = docker(['create', '--pull=never', '--name', name, '--label', label + '=' + token,
        '--tmpfs', '/var/lib/mysql', '-p', '127.0.0.1::3306', '-e', 'MARIADB_ROOT_PASSWORD', image],
        undefined, {...process.env, MARIADB_ROOT_PASSWORD: rootPassword});
    if (!/^[a-f0-9]{64}$/u.test(containerId)) throw new Error('Missing full container identity');
    inspectOwnedContainer();
    docker(['start', containerId]);
    const binding = inspectOwnedContainer().NetworkSettings.Ports['3306/tcp'];
    if (binding?.length !== 1 || binding[0].HostIp !== '127.0.0.1' || !/^\d+$/u.test(binding[0].HostPort)) {
        throw new Error('Unexpected disposable database port binding');
    }
    const port = Number(binding[0].HostPort);
    await waitForServer();

    const targets = [];
    for (const suffix of ['0', '1', '2', 'e2e']) {
        const database = 'surveyor_' + token + '_' + suffix + '_test';
        const user = 's' + token + suffix;
        const password = randomBytes(24).toString('hex');
        const grantName = database.replaceAll('_', '\\_');
        adminSql('CREATE DATABASE `' + database + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; '
            + "CREATE USER '" + user + "'@'%' IDENTIFIED BY '" + password + "'; "
            + "GRANT ALL ON `" + grantName + "`.* TO '" + user + "'@'%';");
        const target = {type: 'mariadb', host: '127.0.0.1', port, database, user, password};
        await verifyTarget(target);
        targets.push(target);
    }
    const browser = targets.pop();
    const integration = targets[0];
    const appPort = await availableApplicationPort();
    const rootUrl = 'http://127.0.0.1:' + appPort;
    const environment = {...process.env, DB_TYPE: 'mariadb', TEST_DB_TYPE: 'mariadb', E2E_DB_TYPE: 'mariadb',
        DB_HOST: integration.host, DB_PORT: String(port), DB_USER: integration.user,
        DB_PASSWORD: integration.password, DB_NAME: integration.database,
        TEST_DB_HOST: integration.host, TEST_DB_PORT: String(port), TEST_DB_USER: integration.user,
        TEST_DB_PASSWORD: integration.password, TEST_DB_NAME: integration.database,
        E2E_DB_HOST: browser.host, E2E_DB_PORT: String(browser.port),
        E2E_DB_USER: browser.user, E2E_DB_PASSWORD: browser.password, E2E_DB_NAME: browser.database,
        APP_PORT: appPort, E2E_APP_PORT: appPort, ROOT_URL: rootUrl, E2E_ROOT_URL: rootUrl,
        SESSION_SECRET: randomBytes(32).toString('hex'), E2E_RUN_MIGRATIONS: 'false',
        E2E_LOCAL_LOGIN_ENABLED: 'true', E2E_OIDC_ENABLED: 'false',
        LOCAL_LOGIN_ENABLED: 'true', OIDC_ENABLED: 'false', AUTO_ARCHIVE_ENABLED: 'false',
        SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_SECURE: 'false', SMTP_POOL: 'false',
        E2E_ADMIN_USERNAME: 'isolatedfixture', E2E_ADMIN_EMAIL: 'isolatedfixture@example.invalid',
        E2E_ADMIN_PASSWORD: randomBytes(20).toString('hex'),
        E2E_DOTENV_FILE: '', SURVEYOR_TEST_DATABASES_JSON: JSON.stringify(targets)};
    delete environment.SURVEYOR_TEST_DDL_MANIFEST;
    process.exitCode = await runSuite(environment);
} catch (error) {
    console.error('Isolated full suite:', error.code ?? error.message);
    process.exitCode = 1;
} finally {
    if (containerId && /^[a-f0-9]{64}$/u.test(containerId)) {
        try {
            const container = inspectOwnedContainer();
            if (suiteStarted && !suiteDrained) throw new Error('The suite has no terminal runner receipt');
            if (container.State.Running &&
                adminSql("SELECT COUNT(*) FROM information_schema.PROCESSLIST WHERE ID <> CONNECTION_ID() AND COMMAND <> 'Daemon';") !== '0') {
                throw new Error('Client connections have not drained');
            }
            docker(['rm', '--force', '--volumes', containerId]);
        } catch (error) {
            console.error('Fixture retained for inspection:', name, error.message);
            process.exitCode = 1;
        }
    }
}
