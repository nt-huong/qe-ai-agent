// Writes a Jenkinsfile and a setup guide from two small JSON files. No AI, no packages. Needs Node.js 18 or later.
//   node jenkins_job.mjs scan  --root <automation project> [--app <mini-app or service folder>]
//   node jenkins_job.mjs write --job <project>/jenkins/<name>.json [--overwrite]
// "write" reads company.json beside the job file. All keys are explained in references/settings.md.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const [command, ...rest] = process.argv.slice(2);
const option = name => { const i = rest.indexOf('--' + name); return i < 0 ? undefined : rest[i + 1]; };
const stop = text => { console.log('ERROR: ' + text); process.exit(1); };
const read = file => { try { return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''); } catch { return undefined; } };
const git = (dir, ...args) => { try { return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const ANY = '**' + '/'; // written in two parts, so that this file never contains the end of a comment

// ---------------------------------------------------------------- scan

function scan() {
  const root = path.resolve(option('root') || '.');
  if (!fs.existsSync(root)) stop('folder not found: ' + root);
  describe('TESTS', root);
  if (option('app')) {
    const app = path.resolve(option('app'));
    if (!fs.existsSync(app)) stop('folder not found: ' + app);
    describe('APP', app);
  }
  const top = git(root, 'rev-parse', '--show-toplevel') || root;
  const folder = [path.join(top, 'jenkins'), path.join(root, 'jenkins')].find(dir => fs.existsSync(dir));
  const files = folder ? fs.readdirSync(folder) : [];
  console.log(`SETTINGS FOLDER: ${path.join(top, 'jenkins')}`);
  console.log(`COMPANY FILE: ${files.includes('company.json') ? path.join(folder, 'company.json') : 'none'}`);
  console.log(`JOB FILES: ${files.filter(f => f.endsWith('.json') && f !== 'company.json').join(', ') || 'none'}`);
}

function describe(title, dir) {
  const top = git(dir, 'rev-parse', '--show-toplevel');
  const say = (name, value) => value && console.log(`  ${name}: ${value}`);
  console.log(`${title}: ${dir}`);
  if (top) {
    say('GIT', git(dir, 'remote', 'get-url', 'origin').replace(/(:\/\/)[^@/]*@/, '$1') || 'no remote called origin');
    say('BRANCH', git(dir, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD').replace(/^origin\//, '') || git(dir, 'rev-parse', '--abbrev-ref', 'HEAD') + ' (open now, the default branch is not known)');
    say('FOLDER IN GIT', git(dir, 'rev-parse', '--show-prefix').replace(/\/$/, '') || '.');
    // A pipeline that already works shows the machine, the credentials IDs and the network settings of the company
    const pipelines = git(dir, 'ls-files', '--full-name', '--', ':(top)').split('\n').filter(f => /jenkinsfile/i.test(path.basename(f)) && !/Made by \/create-jenkins-job/.test(read(path.join(top, f)) || ''));
    say('EXISTING JENKINSFILE', pipelines.slice(0, 5).map(f => path.join(top, f)).join(', '));
  } else say('GIT', 'not a Git folder');

  const others = ['pom.xml', 'build.gradle', 'build.gradle.kts', 'go.mod', 'requirements.txt', 'pyproject.toml', 'Dockerfile', 'docker-compose.yml', 'docker-compose.yaml', 'compose.yaml', 'Makefile'].filter(f => fs.existsSync(path.join(dir, f)));
  say('ALSO THERE', others.join(', '));
  const text = read(path.join(dir, 'package.json'));
  if (!text) return say('PACKAGE.JSON', 'none');
  let pkg;
  try { pkg = JSON.parse(text); } catch { return say('PACKAGE.JSON', 'cannot be read'); }

  // The lock file can be in a folder above, when the repository holds several packages
  const locks = { 'package-lock.json': 'npm', 'npm-shrinkwrap.json': 'npm', 'yarn.lock': 'yarn', 'pnpm-lock.yaml': 'pnpm', 'bun.lock': 'bun', 'bun.lockb': 'bun' };
  const above = [];
  for (let d = dir; ; d = path.dirname(d)) { above.push(d); if (d === top || !top || d === path.dirname(d)) break; }
  let lock, home;
  for (const d of above) { lock = Object.keys(locks).filter(f => fs.existsSync(path.join(d, f))); if (lock.length) { home = d; break; } }
  const field = above.map(d => { try { return JSON.parse(read(path.join(d, 'package.json'))).packageManager; } catch { return undefined; } }).find(Boolean);
  let manager = lock?.length === 1 ? locks[lock[0]] : field?.split('@')[0];
  if (manager === 'yarn') manager = above.some(d => fs.existsSync(path.join(d, '.yarnrc.yml'))) || /^yarn@[2-9]/.test(field || '') ? 'yarn' : 'yarn1';
  say('PACKAGE MANAGER', `${manager || 'not clear'} (lock file: ${lock?.join(', ') || 'none'}; packageManager: ${field || 'not set'})`);
  const install = { npm: 'npm ci', yarn1: 'yarn install --frozen-lockfile', yarn: 'yarn install --immutable', pnpm: 'pnpm install --frozen-lockfile' }[manager];
  say('INSTALL', lock?.length ? install : 'no lock file, so the versions can change with every run: ' + ({ npm: 'npm install', yarn1: 'yarn install', yarn: 'yarn install', pnpm: 'pnpm install' }[manager] || 'npm install'));
  if (home && home !== dir) say('INSTALL FOLDER IN GIT', path.relative(top, home).split(path.sep).join('/') || '.');

  if (home) {
    const hosts = {};
    for (const [, host] of (read(path.join(home, lock[0])) || '').matchAll(/(?:resolved|tarball)"?:? "?(https?:\/\/[^/"\s]+)/g)) hosts[host] = (hosts[host] || 0) + 1;
    say('PACKAGES COME FROM', Object.entries(hosts).map(([host, n]) => `${host.replace(/(:\/\/)[^@]*@/, '$1')} (${n})`).join(', '));
  }

  const nvm = above.flatMap(d => ['.nvmrc', '.node-version'].map(f => read(path.join(d, f))?.trim())).find(Boolean);
  say('NODE', [nvm && `${nvm} (version file)`, pkg.engines?.node && `${pkg.engines.node} (engines)`].filter(Boolean).join(', ') || 'not stated in the project');
  const wanted = { ...pkg.dependencies, ...pkg.devDependencies };
  const playwright = above.map(d => read(path.join(d, 'node_modules/@playwright/test/package.json'))).find(Boolean);
  if (playwright || wanted['@playwright/test'] || title === 'TESTS')
    say('PLAYWRIGHT', playwright ? JSON.parse(playwright).version + ' (installed)' : wanted['@playwright/test'] ? wanted['@playwright/test'] + ' (package.json)' : 'not in package.json, maybe part of another package');
  if (title === 'TESTS') say('PLAYWRIGHT CONFIG', fs.readdirSync(dir).filter(f => /^playwright.*\.config\.[cm]?[jt]s$|^playwright\.config/.test(f)).join(', ') || 'none in this folder');
  for (const [name, value] of Object.entries(pkg.scripts || {})) if (title === 'APP' || /playwright|test|e2e|cucumber/i.test(name + value)) say(`SCRIPT ${name}`, hide(value));

  // Private packages: names and hosts only, never a token
  for (const d of above) for (const file of ['.npmrc', '.yarnrc.yml', '.yarnrc']) {
    for (const line of (read(path.join(d, file)) || '').split(/\r?\n/)) {
      if (/^\s*[#;]/.test(line) || !/registry|_auth|npmAuth|_password|npmScopes|^\s{2,}["']?@?[\w-]+["']?:\s*$/i.test(line)) continue;
      const secret = /(_authToken|_auth|_password|npmAuthToken|npmAuthIdent)["']?\s*[=:]\s*["']?(.*?)["']?\s*$/.exec(line);
      say(file, !secret ? hide(line.trim()) : /^\$\{?[\w-]+/.test(secret[2]) ? line.trim() : `${secret[1]} is written in this file (value not shown)`);
    }
  }
  const unsaved = fs.readdirSync(dir).filter(f => /^\.env/.test(f) && top && !git(dir, 'ls-files', '--', f));
  say('NOT IN GIT', unsaved.length ? unsaved.join(', ') + ' (Jenkins will not have them)' : '');
}

function hide(text) {
  return text.replace(/(:\/\/)[^@/\s]*@/g, '$1').replace(/((?:pass\w*|secret|token|api_?key)\w*\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s"']+)/gi, (all, name, value) => /^["']?\$/.test(value) ? all : name + '***');
}

// ---------------------------------------------------------------- write

function write() {
  if (!option('job')) stop('--job <file> is missing');
  const jobFile = path.resolve(option('job'));
  const folder = path.dirname(jobFile);
  const load = file => { const text = read(file); if (text === undefined) stop('file not found: ' + file); try { return JSON.parse(text); } catch (e) { return stop(`${path.basename(file)} is not valid JSON: ${e.message}`); } };
  const company = load(path.join(folder, 'company.json'));
  const job = load(jobFile);
  const problems = [...check(company, COMPANY, 'company.json'), ...check(job, JOB, path.basename(jobFile))];
  if (!problems.length) problems.push(...agree(company, job));
  if (job.name !== path.basename(jobFile, '.json')) problems.push(`name must be the same as the file name: ${path.basename(jobFile, '.json')}`);
  if (problems.length) stop('nothing was written\n' + problems.map(p => '- ' + p).join('\n'));

  const body = jenkinsfile(company, job).replace(/[ \t]+$/gm, '');
  const mark = text => createHash('sha256').update(text).digest('hex').slice(0, 12);
  const top = git(folder, 'rev-parse', '--show-toplevel');
  const where = (top ? path.relative(fs.realpathSync(top), fs.realpathSync(folder)) : path.basename(folder)).split(path.sep).join('/');
  const head = `// Made by /create-jenkins-job from ${job.name}.json and company.json in this folder. Mark: ${mark(body)}\n// To change the job, change those files and run the command again. Changes made here are lost then.\n`;
  const target = path.join(folder, job.name + '.Jenkinsfile');
  const old = read(target)?.replace(/\r/g, '');
  if (old && !rest.includes('--overwrite')) {
    const said = /^.*Mark: (\w{12})\n.*\n([\s\S]*)$/.exec(old);
    if (!said || said[1] !== mark(said[2])) stop(`CHANGED BY HAND: ${target}\nNothing was written. Take over the changes into the JSON files, then use --overwrite.`);
  }
  fs.writeFileSync(target, head + body);
  const guide = path.join(folder, job.name + '-setup.md');
  fs.writeFileSync(guide, setup(company, job, `${where}/${job.name}.Jenkinsfile`));
  console.log(`JENKINSFILE: ${target}\nGUIDE: ${guide}\nCREDENTIALS: ${credentials(company, job).map(c => c.id).join(', ') || 'none'}\nPLUGINS: ${plugins(company).join(', ')}\nDONE`);
}

// The shape of both files. A key that is not here is an error, and so is a key that is left out: null means "not needed".
function COMPANY() {
  return {
    machine: { label: 'text', docker: { null: true, image: 'text', registry: 'url?', credentials: 'id?' }, nodeTool: 'text?' },
    git: { credentials: 'id?' },
    proxy: { null: true, url: 'url', noProxy: 'text?' },
    certificate: 'path?',
    packages: { null: true, registry: 'url', scope: 'scope?', credentials: 'id?', auth: 'auth?' },
    browsers: 'browsers',
  };
}
function JOB() {
  return {
    name: 'name',
    app: { git: 'git', branch: 'text', credentials: 'id?', start: { null: true, folder: 'folder', install: 'command?', command: 'command', ready: 'url' } },
    tests: { git: 'git', branch: 'text', credentials: 'id?', folder: 'folder', installFolder: 'folder?', packageManager: 'manager', packagesVariable: 'variable?', install: 'command', browsers: 'words?', run: 'command' },
    environment: { null: true, variable: 'variable', values: 'list' },
    tags: 'list?',
    variables: 'variables?',
    secrets: 'secrets?',
    check: 'urls?',
    schedule: 'cron?',
    timeoutMinutes: 'number',
    results: { junit: 'folder?', folders: 'list', recordings: 'yesno' },
  };
}

function check(data, shape, file) {
  const problems = [];
  const one = {
    text: v => typeof v === 'string' && v.trim() && !/[\r\n]/.test(v), command: v => typeof v === 'string' && v.trim() && !/'''/.test(v),
    words: v => typeof v === 'string' && /^[\w .-]+$/.test(v), id: v => typeof v === 'string' && /^[\w.{}-]+$/.test(v), name: v => typeof v === 'string' && /^[\w.-]+$/.test(v),
    url: v => typeof v === 'string' && /^https?:\/\/[^\s"'\\]+$/.test(v), git: v => typeof v === 'string' && /^(https?:\/\/|ssh:\/\/|[\w.-]+@[\w.-]+:)[^\s"'\\]+$/.test(v),
    path: v => typeof v === 'string' && /^\/[^"'\r\n]+$/.test(v), folder: v => typeof v === 'string' && /^[^/\\"'\r\n][^\\"'\r\n]*$/.test(v) && !v.split('/').includes('..'),
    variable: v => typeof v === 'string' && /^[A-Za-z_]\w*$/.test(v), scope: v => typeof v === 'string' && /^@[\w.-]+$/.test(v), auth: v => ['_authToken', '_auth'].includes(v),
    browsers: v => ['docker', 'machine', 'internet'].includes(v) || one.url(v), manager: v => ['npm', 'yarn1', 'yarn', 'pnpm'].includes(v),
    number: v => Number.isInteger(v) && v > 0, yesno: v => typeof v === 'boolean', cron: v => typeof v === 'string' && (/^\S+(\s+\S+){4}$/.test(v) && !/["'\\]/.test(v)),
    list: v => Array.isArray(v) && v.length > 0 && v.every(x => typeof x === 'string' && x && !/["'\\\r\n]/.test(x)), urls: v => Array.isArray(v) && v.every(one.url),
    variables: v => v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([k, x]) => one.variable(k) && typeof x === 'string' && !/[\r\n]/.test(x)),
    secrets: v => Array.isArray(v) && v.every(s => s && one.id(s.credentials) && ((s.kind === 'text' && one.variable(s.variable)) || (s.kind === 'login' && one.variable(s.user) && one.variable(s.password)) || (s.kind === 'file' && one.folder(s.path)))),
  };
  const walk = (value, rule, name) => {
    if (typeof rule === 'object') {
      if (value === null && rule.null) return;
      if (value === undefined) return problems.push(`${name} is missing${rule.null ? '. Use null if it is not needed' : ''}`);
      if (typeof value !== 'object' || Array.isArray(value) || value === null) return problems.push(`${name} must have ${Object.keys(rule).filter(k => k !== 'null').join(', ')}`);
      for (const key of Object.keys(value)) if (!(key in rule) || key === 'null') problems.push(`${name}.${key} is not known`);
      for (const key of Object.keys(rule)) if (key !== 'null') walk(value[key], rule[key], `${name}.${key}`);
      return;
    }
    const optional = rule.endsWith('?');
    if (value === undefined) return problems.push(`${name} is missing${optional ? '. Use null if it is not needed' : ''}`);
    if (value === null && optional) return;
    if (!one[rule.replace('?', '')](value)) problems.push(`${name} is not a valid ${rule.replace('?', '')}`);
    if (/:\/\/[^@/\s]*:[^@/\s]*@|gh[pousr]_\w{20}|glpat-|-----BEGIN|npm_\w{30}/.test(JSON.stringify(value))) problems.push(`${name} holds a password or token. Keep it in Jenkins and write only its credentials ID here`);
  };
  walk(data, shape(), file);
  return problems;
}

function agree(company, job) {
  const problems = [];
  if (company.browsers === 'docker' && !company.machine.docker) problems.push('browsers is "docker", but machine.docker is null');
  if (company.machine.docker && company.machine.nodeTool) problems.push('machine.nodeTool is not used with machine.docker, because Node.js is in the image. Use null');
  if (company.packages?.auth && !company.packages.credentials) problems.push('packages.auth needs packages.credentials');
  if (!job.tests.browsers && browserInstall(company)) problems.push('tests.browsers is missing, for example "chromium", because the job installs the browsers');
  const names = ['APP_BRANCH', 'TEST_BRANCH', 'TAGS', ...(job.environment ? [job.environment.variable] : []), ...Object.keys(job.variables || {}), ...(job.secrets || []).flatMap(s => s.kind === 'text' ? [s.variable] : s.kind === 'login' ? [s.user, s.password] : [])];
  for (const name of new Set(names.filter((n, i) => names.indexOf(n) !== i))) problems.push(`the variable ${name} is used twice`);
  for (const name of Object.keys(job.variables || {})) if (/pass|secret|token|api_?key/i.test(name)) problems.push(`variables.${name} looks like a secret. Put it under secrets`);
  const places = [...(job.secrets || []).map(s => s.credentials), ...(job.check || []), job.app.credentials, job.tests.credentials, company.git.credentials, company.packages?.credentials].filter(Boolean);
  if (!job.environment && places.some(p => p.includes('{env}'))) problems.push('{env} is used, but environment is null');
  if ([job.app.credentials, job.tests.credentials, company.git.credentials, company.packages?.credentials].some(p => p?.includes('{env}'))) problems.push('{env} works only under secrets and check');
  return problems;
}

const q = text => "'" + String(text).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"; // Groovy text without variables
const indent = (text, n) => text.split('\n').map(l => l && ' '.repeat(n) + l).join('\n');
const inside = (base, folder) => folder === '.' ? base : `${base}/${folder.replace(/^\.\//, '').replace(/\/$/, '')}`;
function browserInstall(company) { return company.browsers === 'internet' || company.browsers.startsWith('http'); }
function sh(lines) { return `sh '''\n${indent(lines.map(l => l.replace(/\\/g, '\\\\')).join('\n'), 2)}\n'''`; }

function jenkinsfile(company, job) {
  const { machine, proxy, packages } = company;
  const { app, tests, environment } = job;
  const env = environment?.variable;
  const byEnv = text => text.includes('{env}') ? '"' + text.replaceAll('{env}', '${params.' + env + '}') + '"' : q(text);
  const berry = tests.packageManager === 'yarn';
  const tokenName = tests.packagesVariable || (berry ? 'YARN_NPM_AUTH_TOKEN' : 'NPM_TOKEN');

  const parameters = [
    `string(name: 'APP_BRANCH', defaultValue: ${q(app.branch)}, description: ${q(app.start ? 'Branch of the app or service' : 'Branch of the app or service, only to show its changes. The scripts test the version that is deployed')})`,
    `string(name: 'TEST_BRANCH', defaultValue: ${q(tests.branch)}, description: 'Branch of the automation scripts')`,
  ];
  if (env) parameters.push(`choice(name: ${q(env)}, choices: [${environment.values.map(q).join(', ')}], description: 'Test environment')`);
  if (job.tags) parameters.push(`choice(name: 'TAGS', choices: [${['all', ...job.tags.filter(t => t !== 'all')].map(q).join(', ')}], description: 'Which tests to run')`);

  // The first run of a new job has no parameters in the shell yet, so they are set here
  const values = [];
  if (env) values.push([env, `"\${params.${env}}"`]);
  if (job.tags) values.push(['TAGS', '"${params.TAGS}"']);
  values.push(['CI', q('true')]);
  for (const [name, value] of Object.entries(job.variables || {})) values.push([name, q(value)]);
  const network = [];
  if (proxy) {
    const direct = [...new Set(['localhost', '127.0.0.1', ...(proxy.noProxy || '').split(',').map(s => s.trim()).filter(Boolean)])].join(',');
    for (const name of ['HTTP_PROXY', 'HTTPS_PROXY']) network.push([name, q(proxy.url)], [name.toLowerCase(), q(proxy.url)]);
    network.push(['NO_PROXY', q(direct)], ['no_proxy', q(direct)]);
  }
  if (company.certificate) network.push(['NODE_EXTRA_CA_CERTS', q(company.certificate)]);
  if (company.browsers.startsWith('http')) network.push(['PLAYWRIGHT_DOWNLOAD_HOST', q(company.browsers.replace(/\/$/, ''))]);
  if (packages && berry && !packages.scope) network.push(['YARN_NPM_REGISTRY_SERVER', q(packages.registry)]);
  if (packages && !berry) network.push(['NPM_CONFIG_USERCONFIG', '"${WORKSPACE}/job.npmrc"']);
  if (machine.docker) network.push(['HOME', '"${WORKSPACE}"']);
  const list = pairs => pairs.map(([name, value]) => `${name} = ${value}`).join('\n');

  const checkout = (name, repo, parameter) => {
    const id = repo.credentials || company.git.credentials;
    return `dir('${name}') {
  checkout([$class: 'GitSCM',
    branches: [[name: "refs/heads/\${params.${parameter}}"]],
    userRemoteConfigs: [[url: ${q(repo.git)}${id ? `, credentialsId: ${q(id)}` : ''}]],
    extensions: [[$class: 'CleanBeforeCheckout'], [$class: 'CloneOption', noTags: true, shallow: false, timeout: 30]]])
}`;
  };

  const stages = [];
  const stage = (name, body) => stages.push(`stage(${q(name)}) {\n  steps {\n${indent(body, 4)}\n  }\n}`);

  const addresses = [packages?.registry, company.browsers.startsWith('http') && company.browsers, ...(job.check || [])].filter(Boolean);
  if (addresses.length) stage('Check the private network', sh([
    `for address in ${addresses.map(a => '"' + a.replace(/[$`]/g, '\\$&').replaceAll('{env}', '${' + env + '}') + '"').join(' ')}; do`,
    '  # Any answer is fine here. Code 60 is a certificate that only curl does not know.',
    '  curl -sS -o /dev/null --max-time 20 "$address" || [ $? -eq 60 ] || {',
    '    echo "This Jenkins machine cannot reach $address. Check the machine, the proxy and the VPN or firewall."; exit 1; }',
    'done']));

  stage('Get the app and the scripts', checkout('app', app, 'APP_BRANCH') + '\n' + checkout('tests', tests, 'TEST_BRANCH'));

  const withToken = body => packages?.credentials ? `withCredentials([string(credentialsId: ${q(packages.credentials)}, variable: ${q(tokenName)})]) {\n${indent(body, 2)}\n}` : body;
  const inFolder = (folder, lines) => `dir(${q(folder)}) {\n${indent(sh(lines), 2)}\n}`;
  let npmrc = '';
  if (packages && !berry) {
    const lines = [`${packages.scope ? packages.scope + ':' : ''}registry=${packages.registry}`];
    if (packages.credentials) lines.push(`${packages.registry.replace(/^https?:/, '').replace(/\/?$/, '/')}:${packages.auth || '_authToken'}=\${${tokenName}}`);
    npmrc = `// Only the name of the token is in this file, never the token\nwriteFile file: 'job.npmrc', text: '${lines.join('\\n')}\\n'\n`;
  }
  if (app.start?.install) {
    stage('Install the app', npmrc + withToken(inFolder(inside('app', app.start.folder), app.start.install.split('\n'))));
    npmrc = '';
  }
  const playwright = { npm: 'npx --no-install playwright', yarn1: 'yarn playwright', yarn: 'yarn playwright', pnpm: 'pnpm exec playwright' }[tests.packageManager];
  const browsers = browserInstall(company) ? '\n' + inFolder(inside('tests', tests.folder), [`${playwright} install ${tests.browsers}`]) : '';
  stage('Install the scripts', npmrc + withToken(inFolder(inside('tests', tests.installFolder || tests.folder), tests.install.split('\n'))) + browsers);

  if (app.start) stage('Start the app', inFolder(inside('app', app.start.folder), [
    `ready() { curl -s -o /dev/null --max-time 5 --noproxy localhost,127.0.0.1 "${app.start.ready.replace(/[$`]/g, '\\$&')}"; }`,
    'if ready; then echo "Another program already uses this address, so the tests would test the wrong app."; exit 1; fi',
    '# Jenkins stops the app by itself at the end of the job',
    'rm -f "$WORKSPACE/app.stopped"',
    `( ( ${app.start.command} ) || touch "$WORKSPACE/app.stopped" ) > "$WORKSPACE/app.log" 2>&1 &`,
    'for try in $(seq 1 90); do',
    '  if ready; then exit 0; fi',
    '  if [ -e "$WORKSPACE/app.stopped" ]; then break; fi',
    '  sleep 2',
    'done',
    'echo "The app stopped, or did not answer within 3 minutes. Its last lines:"; tail -n 50 "$WORKSPACE/app.log"; exit 1']));

  const bindings = [], copies = [];
  for (const [i, s] of (job.secrets || []).entries()) {
    if (s.kind === 'text') bindings.push(`string(credentialsId: ${byEnv(s.credentials)}, variable: ${q(s.variable)})`);
    if (s.kind === 'login') bindings.push(`usernamePassword(credentialsId: ${byEnv(s.credentials)}, usernameVariable: ${q(s.user)}, passwordVariable: ${q(s.password)})`);
    if (s.kind === 'file') { bindings.push(`file(credentialsId: ${byEnv(s.credentials)}, variable: 'SECRET_FILE_${i + 1}')`); copies.push(`cp "$SECRET_FILE_${i + 1}" "${s.path}"`); }
  }
  const run = [...copies];
  if (job.tags) {
    const dashes = /^npm\s/.test(tests.run) && !/\s--(\s|$)/.test(tests.run) ? ' --' : '';
    run.push('if [ "$TAGS" = all ]; then', `  ${tests.run}`, 'else', `  ${tests.run}${dashes} --grep "$TAGS"`, 'fi');
  } else run.push(...tests.run.split('\n'));
  const runBody = inFolder(inside('tests', tests.folder), run);
  stage('Run the scripts', bindings.length ? `withCredentials([\n${indent(bindings.join(',\n'), 2)}\n]) {\n${indent(runBody, 2)}\n}` : runBody);

  const base = inside('tests', tests.folder);
  const keep = [...job.results.folders.map(f => `${base}/${f.replace(/\/$/, '')}/**`), ...(job.results.junit ? [`${base}/${job.results.junit}`] : []), ...(app.start ? ['app.log'] : [])];
  const never = [`${ANY}node_modules/**`, `${ANY}.env*`, `${ANY}.auth/**`, ...(job.results.recordings ? [] : [ANY + '*.zip'])];
  const always = [];
  if (job.results.junit) always.push(`junit testResults: ${q(`${base}/${job.results.junit}`)}, allowEmptyResults: true`);
  always.push(`archiveArtifacts artifacts: ${q(keep.join(', '))},\n  excludes: ${q(never.join(', '))}, allowEmptyArchive: true`);
  const files = (job.secrets || []).filter(s => s.kind === 'file').map(s => `"${base}/${s.path}"`);

  const agent = machine.docker ? `agent {
  docker {
    label ${q(machine.label)}
    image ${q(machine.docker.image)}
    args '--init --ipc=host'${machine.docker.registry ? `\n    registryUrl ${q(machine.docker.registry)}` : ''}${machine.docker.credentials ? `\n    registryCredentialsId ${q(machine.docker.credentials)}` : ''}
  }
}` : `agent { label ${q(machine.label)} }`;

  return `pipeline {
${indent(agent, 2)}
${machine.nodeTool ? `  tools { nodejs ${q(machine.nodeTool)} }\n` : ''}  options {
    skipDefaultCheckout()
    disableConcurrentBuilds()
    timeout(time: ${job.timeoutMinutes}, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '30', artifactNumToKeepStr: '10'))
  }
  parameters {
${indent(parameters.join('\n'), 4)}
  }
${job.schedule ? `  triggers { cron(${q(job.schedule)}) }\n` : ''}  environment {
${indent(list(values), 4)}
${network.length ? `    // Private network, from company.json\n${indent(list(network), 4)}\n` : ''}  }
  stages {
${indent(stages.filter(Boolean).join('\n'), 4)}
  }
  post {
    always {
${indent(always.join('\n'), 6)}
    }${files.length ? `\n    cleanup {\n      sh ${q('rm -f ' + files.join(' '))}\n    }` : ''}
  }
}
`;
}

// ---------------------------------------------------------------- guide

function plugins(company) {
  return ['Pipeline', 'Git', 'Credentials Binding', 'JUnit', ...(company.machine.docker ? ['Docker Pipeline'] : []), ...(company.machine.nodeTool ? ['NodeJS'] : [])];
}

function credentials(company, job) {
  const all = [];
  const add = (id, kind, use) => {
    if (!id) return;
    const same = all.find(c => c.id === id);
    if (same) { if (!same.use.includes(use)) same.use += ', ' + use; } else all.push({ id, kind, use });
  };
  const gitKind = url => /^https?:/.test(url) ? 'Username with password (for most Git servers, the password is an access token)' : 'SSH Username with private key';
  add(job.app.credentials || company.git.credentials, gitKind(job.app.git), 'read the app repository');
  add(job.tests.credentials || company.git.credentials, gitKind(job.tests.git), 'read the automation repository');
  add(company.packages?.credentials, company.packages?.auth === '_auth' ? 'Secret text (user:password in base64)' : 'Secret text', 'install private packages');
  add(company.machine.docker?.credentials, 'Username with password', 'download the Docker image');
  for (const s of job.secrets || []) for (const value of s.credentials.includes('{env}') ? job.environment.values : [''])
    add(s.credentials.replaceAll('{env}', value), { text: 'Secret text', login: 'Username with password', file: 'Secret file' }[s.kind], { text: s.variable, login: `${s.user} and ${s.password}`, file: s.path }[s.kind] + ' for the scripts');
  return all;
}

function setup(company, job, script) {
  const ids = credentials(company, job);
  const { machine } = company;
  const needs = machine.docker ? ['Docker, and the right to use it', 'Git', `access to the image ${machine.docker.image}`] : ['Git', 'curl', machine.nodeTool ? `nothing for Node.js: Jenkins gets it through the tool "${machine.nodeTool}"` : 'Node.js in the version of the project', ...(job.tests.packageManager === 'npm' ? [] : [job.tests.packageManager === 'pnpm' ? 'pnpm' : 'yarn']), ...(company.browsers === 'machine' ? ['the browsers for Playwright'] : browserInstall(company) ? ['the Linux libraries that the browsers need (an administrator runs `npx playwright install-deps` once)'] : [])];
  if (job.app.start) needs.push('everything that the app needs to start');
  if (company.certificate) needs.push(`the company certificate in ${company.certificate}${machine.docker ? ', inside the image' : ''}`);
  return `# Set up the Jenkins job "${job.name}"
Made by /create-jenkins-job. You do this once per job.

## 1. Before you start
- Commit and push the \`${script.split('/').slice(0, -1).join('/')}\` folder to the branch \`${job.tests.branch}\` of the automation repository. It holds company addresses, so only to a private repository.
- Jenkins plugins: ${plugins(company).join(', ')}. An administrator sees them under **Manage Jenkins > Plugins**.
- The Jenkins machine with the label \`${machine.label}\` needs: ${needs.join('; ')}.

## 2. Add the credentials
${ids.length ? `In the folder of the job, or under **Manage Jenkins > Credentials**, add these with exactly this ID:

| ID | Kind | Used to |
|---|---|---|
${ids.map(c => `| \`${c.id}\` | ${c.kind} | ${c.use} |`).join('\n')}` : 'This job needs none.'}

## 3. Create the job
1. **New Item**, name \`${job.name}\`, type **Pipeline**.
2. Under **Pipeline**, set **Definition** to **Pipeline script from SCM** and **SCM** to **Git**.
3. **Repository URL**: \`${job.tests.git}\`. **Credentials**: ${job.tests.credentials || company.git.credentials ? `\`${job.tests.credentials || company.git.credentials}\`` : 'none'}.
4. **Branch Specifier**: \`${'*' + '/'}${job.tests.branch}\`. **Script Path**: \`${script}\`.
5. **Save**, then **Build Now**. The first run uses the first value of each choice${job.environment ? `, so it tests **${job.environment.values[0]}**` : ''}. After it, the button is called **Build with Parameters**${job.schedule ? ' and the schedule is active' : ''}.

## 4. If a stage fails
| Stage | Look at |
|---|---|
| Check the private network | The address in the message: is the machine allowed to reach it, is the proxy right, is the address in \`noProxy\`? |
| Get the app and the scripts | The credentials of the repository, and the names of the branches |
| Install the ... | The registry and its token, the certificate, the version of Node.js |
${job.app.start ? '| Start the app | `app.log`, saved with the run |\n' : ''}| Run the scripts | The report, under **Build Artifacts** of the run |

${job.app.start ? '' : 'The job tests the version of the app that is deployed on the test environment. `APP_BRANCH` does not change that: it only shows what is new in the app under **Changes**.\n\n'}Download the report to open it. Jenkins blocks scripts and styles in saved pages, so inside Jenkins it can look broken.
${job.results.recordings ? 'The recordings (`.zip`) can hold passwords in plain text. Everybody who can open this job can download them.\n' : 'Recordings (`.zip`) are not saved, because they can hold passwords in plain text.\n'}`;
}

if (command === 'scan') scan();
else if (command === 'write') write();
else stop('use "scan --root <folder>" or "write --job <file>"');
