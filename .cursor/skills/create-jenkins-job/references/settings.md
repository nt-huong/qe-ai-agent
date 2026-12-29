# The two settings files
Both are in the folder `jenkins/` at the top of the automation repository. The script writes the Jenkinsfile from them. Every key must be there: `null` means "not needed". A key that is missing or unknown is an error.

## company.json: the same for every project
```json
{
  "machine": { "label": "private-network", "docker": null, "nodeTool": "Node 22" },
  "git": { "credentials": "git-login" },
  "proxy": { "url": "http://proxy.example.com:8080", "noProxy": ".example.com" },
  "certificate": "/etc/ssl/certs/company-ca.pem",
  "packages": { "registry": "https://npm.example.com/repository/npm/", "scope": null, "credentials": "npm-token", "auth": null },
  "browsers": "machine"
}
```
| Key | What it is | Ask it like this |
|---|---|---|
| `machine.label` | The label of a Linux or macOS Jenkins machine inside the private network | "Which label do your Jenkins jobs use for a machine that reaches the test environment?" |
| `machine.docker` | `null`, or `{ "image": "registry.example.com/playwright:v1.57.0-noble", "registry": "https://registry.example.com", "credentials": "docker-login" }`. The Playwright version in the image must be the one of the project. | "Do your jobs run in a Docker image?" |
| `machine.nodeTool` | The name of a Node.js version under Manage Jenkins > Tools. `null` if Node.js is on the machine or in the image. | "Is Node.js installed on that machine, or does Jenkins provide it?" |
| `git.credentials` | The ID of the Jenkins credentials that can read both repositories | "What is the ID of the Git credentials in Jenkins?" |
| `proxy` | `noProxy` holds every address that must not go through the proxy: the Git server, the registry and the test environment, if they are internal. `localhost` is added by itself. | "Does that machine need a proxy, and for which addresses not?" |
| `certificate` | The company certificate on the machine, as a `.pem` file, for Node.js and npm. The browser does not use it. | "Do npm or Node.js need a company certificate on that machine?" |
| `packages` | The private package registry. `scope` such as `@company` if only those packages come from it. `credentials` is the ID of a secret text with the token. `auth` is `_auth` only if the registry wants user:password in base64. | "Where do your packages come from, and what is the ID of its token in Jenkins?" |
| `browsers` | `machine` (already installed there), `docker` (in the image), `internet` (downloaded, through the proxy if there is one), or the address of an internal copy | "Are the Playwright browsers on that machine?" |

## <name>.json: one per project
```json
{
  "name": "shop-cart",
  "app": {
    "git": "https://git.example.com/shop/cart.git", "branch": "main", "credentials": null,
    "start": { "folder": ".", "install": "npm ci", "command": "npm start", "ready": "http://localhost:3000" }
  },
  "tests": {
    "git": "https://git.example.com/qa/shop-e2e.git", "branch": "main", "credentials": null,
    "folder": ".", "installFolder": null, "packageManager": "yarn1", "packagesVariable": null,
    "install": "yarn install --frozen-lockfile", "browsers": "chromium", "run": "yarn test"
  },
  "environment": { "variable": "TEST_ENV", "values": ["sit", "uat"] },
  "tags": ["@smoke", "@regression"],
  "variables": { "BASE_URL": "http://localhost:3000" },
  "secrets": [
    { "kind": "login", "credentials": "shop-user-{env}", "user": "TEST_USER", "password": "TEST_PASSWORD" },
    { "kind": "text", "credentials": "shop-api-key", "variable": "API_KEY" },
    { "kind": "file", "credentials": "shop-env-{env}", "path": ".env" }
  ],
  "check": ["https://{env}.shop.example.com"],
  "schedule": "H 2 * * 1-5",
  "timeoutMinutes": 60,
  "results": { "junit": "test-results/junit.xml", "folders": ["playwright-report"], "recordings": false }
}
```
- `name`: the name of the job and of the file.
- `app.start`: `null` if the app is already deployed on the test environment. Otherwise the job installs and starts it, and waits until `ready` answers. `command` keeps running, or starts the app in the background. The scripts must then use that address, through a value in `variables`.
- `credentials` of a repository: only if it is another ID than `git.credentials`.
- `tests.folder`: where the Playwright config is. `installFolder`: where the lock file is, if that is another folder.
- `packageManager`: `npm`, `yarn1`, `yarn` (version 2 or later) or `pnpm`.
- `packagesVariable`: the name of the variable that the project's own `.npmrc` or `.yarnrc.yml` uses for the token, if it has one.
- `tests.browsers`: only if the job installs the browsers: `chromium`, `firefox`, `webkit`, or several with spaces.
- `tests.run`: the command that the team uses. With `tags`, the job adds `--grep "<tag>"` at its end, so the command must end with the Playwright command.
- `environment.variable`: the variable that the project reads. The first value is the default.
- `variables`: values that are not secret. `secrets`: where each secret goes. `{env}` becomes the chosen environment, also in `check`.
- `check`: addresses that the machine must reach before anything is installed. The registry is checked by itself.
- `schedule`: the Jenkins form, minute to weekday. `H` lets Jenkins choose the minute. `null` for no schedule.
- `results.recordings`: `true` also saves the Playwright recordings. They can hold passwords in plain text, and everybody who can open the job can download them.

## Not covered
Windows machines, Kubernetes pods where a container must be named, pipelines built on a shared company library, and a proxy that needs a password (the administrator sets that one on the machine).
