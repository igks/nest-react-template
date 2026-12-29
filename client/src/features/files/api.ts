import type { components } from '../../lib/api-schema';
import { send } from '../../lib/session';

type Schemas = components['schemas'];
export type StoredFile = Schemas['StoredFile'];
export type FilePage = Schemas['FilePage'];

export async function listFiles(cursor?: string): Promise<FilePage> {
  const query = cursor ? `?${new URLSearchParams({ cursor })}` : '';
  return (await send(`/files${query}`)).json();
}

export async function uploadFile(file: File): Promise<StoredFile> {
  const body = new FormData();
  body.append('file', file);
  return (await send('/files', 'POST', body)).json();
}

export async function downloadFile(id: number): Promise<Blob> {
  return (await send(`/files/${id}/content`)).blob();
}

export async function deleteFile(id: number): Promise<void> {
  await send(`/files/${id}`, 'DELETE');
}
