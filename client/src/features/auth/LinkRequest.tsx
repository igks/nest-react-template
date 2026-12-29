import { useState } from 'react';
import { useBoolean } from '@/hooks/useBoolean';
import { LinkRequestForm } from './LinkRequestForm';
import { LinkSent } from './LinkSent';

export interface LinkTexts {
  hint: string;
  sent: string;
  sentAgain: string;
}

interface Props {
  texts: LinkTexts;
  onRequest: (request: { email: string }) => Promise<void>;
}

export function LinkRequest({ texts, onRequest }: Props) {
  const [email, setEmail] = useState('');
  const sent = useBoolean();

  function showSent(sentTo: string) {
    setEmail(sentTo);
    sent.setTrue();
  }

  return sent.value ? (
    <LinkSent
      email={email}
      texts={texts}
      onRequest={onRequest}
      onOtherEmail={sent.setFalse}
    />
  ) : (
    <LinkRequestForm
      email={email}
      hint={texts.hint}
      onRequest={onRequest}
      onSent={showSent}
    />
  );
}
