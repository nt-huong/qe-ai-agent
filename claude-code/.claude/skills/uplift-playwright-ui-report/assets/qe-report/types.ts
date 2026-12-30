export type ReportSettings = {
  title: string;
  logo: string;
  environment: (run: { project: string; baseURL: string; env: Record<string, string | undefined> }) => string | undefined;
  files: 'both' | 'email' | 'full';
  maxEmailMB: number;
  outputFolder: string;
  fileName: string;
  screenshots: 'every-step' | 'failed-step' | 'off';
  coverOnScreenshots: string[];
  verifyLines: RegExp;
  showLog: boolean;
  hide: RegExp[];
  pictureWidth: number;
  pictureQuality: number;
  timeZone: string;
};

export const defaults: ReportSettings = {
  title: 'UI test report', logo: '', files: 'both', maxEmailMB: 7, outputFolder: 'playwright-ui-report', fileName: 'ui-test-report-{env}',
  environment: ({ project, baseURL, env }) => env.TEST_ENV || env.ENV || project || baseURL,
  screenshots: 'every-step', coverOnScreenshots: [], verifyLines: /\bverif/i, showLog: false, hide: [], pictureWidth: 1000, pictureQuality: 60, timeZone: '',
};

export const VERSION = '1.3.0';
