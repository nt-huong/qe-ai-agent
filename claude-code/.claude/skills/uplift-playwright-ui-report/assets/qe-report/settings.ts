import type { ReportSettings } from './types.js';

// Your settings for the UI test report. Updating the report template keeps this file.
const settings: Partial<ReportSettings> = {
  title: 'UI test report',
  // A picture in this folder, for example 'logo.svg' or 'logo.png'. Leave '' for no logo.
  logo: '',

  // The name of the test environment. `env` holds the environment variables.
  // `project` is the Playwright project name. It is empty when it only names a browser or device, such as 'chromium'.
  environment: ({ project, baseURL, env }) => env.TEST_ENV || env.ENV || project || baseURL,

  // 'both': an email file and a full file. 'email' or 'full': only that one.
  files: 'both',
  // Email adds about a third to a file, so 7 MB fits a 10 MB email limit.
  maxEmailMB: 7,
  outputFolder: 'playwright-ui-report',
  // {env} is the test environment and {date} is the date of the run, for example 2026-12-31.
  fileName: 'ui-test-report-{env}',

  // 'every-step': the report takes a screenshot after each step that has none. 'failed-step': only when a step fails. 'off': never.
  screenshots: 'every-step',
  // Parts of the page to cover on those screenshots, as CSS selectors, for example ['.customer-email'].
  coverOnScreenshots: [],
  // Text of your own log calls, such as log.details('Verify the total is $36.00'), that the report shows under its step.
  // It needs watchLog(log, 'details') once in your project, see fixtures.ts.
  verifyLines: /\bverif/i,
  // true: the report also shows the console log of each step. false: no console log.
  showLog: false,
  // More text to hide in logs, checks and step names, for example [/\b\d{16}\b/g]. Passwords and tokens are always hidden.
  hide: [],
};

export default settings;
