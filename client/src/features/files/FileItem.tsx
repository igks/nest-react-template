import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useBoolean } from '@/hooks/useBoolean';
import type { StoredFile } from './api';
import { formatSize } from './rules';

interface Props {
  file: StoredFile;
  onDownload: (file: StoredFile) => Promise<unknown>;
  onDelete: (file: StoredFile) => Promise<unknown>;
}

export function FileItem({ file, onDownload, onDelete }: Props) {
  const [question, setQuestion] = useState<'unasked' | 'open' | 'answered'>(
    'unasked',
  );
  const busy = useBoolean();

  async function run(action: Props['onDelete']) {
    busy.setTrue();
    await action(file);
    busy.setFalse();
  }

  async function handleDelete() {
    await run(onDelete);
    setQuestion('answered');
  }

  return (
    <li className="flex flex-col gap-2 border-b py-2 last:border-b-0">
      <span className="wrap-anywhere">{file.name}</span>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-sm text-muted-foreground">
          {question === 'open' ? (
            'Delete this file for good?'
          ) : (
            <>
              {formatSize(file.size)},{' '}
              <time dateTime={file.createdAt}>
                {new Date(file.createdAt).toLocaleDateString()}
              </time>
            </>
          )}
        </span>
        {question === 'open' ? (
          <>
            <Button
              key="yes"
              variant="destructive"
              size="sm"
              aria-label={`Yes, delete ${file.name}`}
              disabled={busy.value}
              onClick={handleDelete}
            >
              Yes, delete
            </Button>
            <Button
              key="keep"
              variant="outline"
              size="sm"
              aria-label={`Keep ${file.name}`}
              autoFocus
              disabled={busy.value}
              onClick={() => setQuestion('answered')}
            >
              Keep
            </Button>
          </>
        ) : (
          <>
            <Button
              key="download"
              variant="outline"
              size="sm"
              aria-label={`Download ${file.name}`}
              disabled={busy.value}
              onClick={() => run(onDownload)}
            >
              Download
            </Button>
            <Button
              key="delete"
              variant="outline"
              size="sm"
              aria-label={`Delete ${file.name}`}
              autoFocus={question === 'answered'}
              disabled={busy.value}
              onClick={() => setQuestion('open')}
            >
              Delete
            </Button>
          </>
        )}
      </div>
    </li>
  );
}
