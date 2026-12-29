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
  if (apiUrl && !isMailServer(apiUrl, reader.production)) {
    reader.fail(
      'MAIL_API_URL',
      reader.production
        ? 'must be an address on this machine, such as http://127.0.0.1:3011, where Nginx passes mails on'
        : 'must be an origin such as https://api.resend.com, without a path; http is only possible on this machine',
    );
  }
  const apiToken = reader.required('MAIL_API_TOKEN');
  if (/[^\x21-\x7e]/.test(apiToken)) {
    reader.fail('MAIL_API_TOKEN', 'must not contain spaces');
  }
  return { from, apiUrl, apiToken };
}

function isMailServer(value: string, thisMachineOnly: boolean): boolean {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  if (url?.origin !== value) {
    return false;
  }
  return thisMachine.includes(url.hostname)
    ? ['http:', 'https:'].includes(url.protocol)
    : url.protocol === 'https:' && !thisMachineOnly;
}
