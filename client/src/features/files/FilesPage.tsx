import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { PageCard } from '@/components/PageCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useBoolean } from '@/hooks/useBoolean';
import { HttpError } from '@/lib/http';
import { LogoutButton } from '../auth/LogoutButton';
import { deleteFile, downloadFile, listFiles, uploadFile } from './api';
import type { FilePage, StoredFile } from './api';
import { FileItem } from './FileItem';
import { formatSize, whyRefused } from './rules';
import { saveFile } from './save-file';
import { UploadForm } from './UploadForm';

export function FilesPage() {
  const [list, setList] = useState<FilePage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loading = useBoolean(true);
  const loadingMore = useBoolean();
  const { setFalse: finishLoading } = loading;

  useEffect(() => {
    let active = true;
    listFiles()
      .then(
        (page) => active && setList(page),
        () => active && setError('Could not load the files.'),
      )
      .finally(() => active && finishLoading());
    return () => {
      active = false;
    };
  }, [finishLoading]);

  async function run(
    action: () => Promise<void>,
    failure: string,
    explained: number[] = [],
  ): Promise<boolean> {
    try {
      await action();
      setError(null);
      return true;
    } catch (cause) {
      const isExplained =
        cause instanceof HttpError && explained.includes(cause.status);
      setError(isExplained ? cause.message : failure);
      return false;
    }
  }

  function change(items: (items: StoredFile[]) => StoredFile[], bytes = 0) {
    setList(
      (current) =>
        current && {
          ...current,
          items: items(current.items),
          usedBytes: current.usedBytes + bytes,
        },
    );
  }

  async function handleLoadMore(cursor: string) {
    loadingMore.setTrue();
    await run(async () => {
      const page = await listFiles(cursor);
      setList(
        (current) =>
          current && { ...page, items: [...current.items, ...page.items] },
      );
    }, 'Could not load more files.');
    loadingMore.setFalse();
  }

  async function handleUpload(file: File | undefined): Promise<boolean> {
    const refusal = file ? whyRefused(file) : 'Choose a file first.';
    if (!file || refusal) {
      setError(refusal);
      return false;
    }
    return run(
      async () => {
        const added = await uploadFile(file);
        change((items) => [added, ...items], added.size);
      },
      'Could not upload the file.',
      [409, 413, 415, 429, 507],
    );
  }

  function handleDownload({ id, name }: StoredFile) {
    return run(
      async () => saveFile(name, await downloadFile(id)),
      'Could not download the file.',
      [404, 429],
    );
  }

  function handleDelete({ id, size }: StoredFile) {
    return run(async () => {
      await deleteFile(id).catch(ignoreNotFound);
      change((items) => items.filter((item) => item.id !== id), -size);
    }, 'Could not delete the file.');
  }

  return (
    <PageCard title="Files" action={<LogoutButton onFailure={setError} />}>
      <UploadForm disabled={!list} onUpload={handleUpload} />
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {loading.value && <p>Loading…</p>}
      {list && (
        <p className="text-sm text-muted-foreground">
          {formatSize(list.usedBytes)} of {formatSize(list.maxBytes)} used
        </p>
      )}
      {list?.items.length === 0 && !list.nextCursor && <p>No files yet.</p>}
      {list && list.items.length > 0 && (
        <ul className="w-full">
          {list.items.map((file) => (
            <FileItem
              key={file.id}
              file={file}
              onDownload={handleDownload}
              onDelete={handleDelete}
            />
          ))}
        </ul>
      )}
      {list?.nextCursor && (
        <Button
          variant="outline"
          disabled={loadingMore.value}
          onClick={() => list.nextCursor && handleLoadMore(list.nextCursor)}
        >
          Load more
        </Button>
      )}
      <Link to="/" className="underline underline-offset-4">
        Back to the start page
      </Link>
    </PageCard>
  );
}

function ignoreNotFound(error: unknown): void {
  if (!(error instanceof HttpError) || error.status !== 404) {
    throw error;
  }
}
