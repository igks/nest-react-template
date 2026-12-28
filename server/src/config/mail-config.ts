import { isEmail } from 'class-validator';
import type { EnvReader } from './env-reader.js';

export interface MailConfig {
  from: string;
  apiUrl: string;
  apiToken: string;
}

const thisMachine = ['127.0.0.1', '[::1]', 'localhost'];

export function readMailConfig(reader: EnvReader): MailConfig | null {
  const enabled = reader.boolean(
    'MAIL_ENABLED',
    reader.production ? undefined : 'false',
  );
  if (!enabled) {
    return null;
  }

  const from = reader.required('MAIL_FROM');
  if (from && !isEmail(from)) {
    reader.fail('MAIL_FROM', 'must be one email address, without a name');
  }
  const apiUrl = reader.required('MAIL_API_URL');
  if (apiUrl && !isMailServer(apiUrl)) {
    reader.fail(
      'MAIL_API_URL',
      'must be an origin such as https://api.resend.com, without a path; http is only possible on this machine',
    );
  }
  const apiToken = reader.required('MAIL_API_TOKEN');
  if (/[^\x21-\x7e]/.test(apiToken)) {
    reader.fail('MAIL_API_TOKEN', 'must not contain spaces');
  }
  return { from, apiUrl, apiToken };
}

function isMailServer(value: string): boolean {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  return (
    url?.origin === value &&
    (url.protocol === 'https:' ||
      (url.protocol === 'http:' && thisMachine.includes(url.hostname)))
  );
}
