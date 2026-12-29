import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/lib/http';
import * as api from './api';
import { FilesPage } from './FilesPage';
import { maxFileBytes } from './rules';
import { saveFile } from './save-file';

vi.mock('./api');
vi.mock('./save-file');

const megabyte = 1024 * 1024;
const photo: api.StoredFile = {
  id: 1,
  name: 'photo.png',
  type: 'image/png',
  size: 2 * megabyte,
  createdAt: '2026-01-01T10:00:00.000Z',
};
const paper: api.StoredFile = {
  id: 2,
  name: 'paper.pdf',
  type: 'application/pdf',
  size: 3 * megabyte,
  createdAt: '2026-01-02T10:00:00.000Z',
};

const page = (
  items: api.StoredFile[],
  nextCursor: string | null = null,
): api.FilePage => ({
  items,
  nextCursor,
  usedBytes: 5 * megabyte,
  maxBytes: 200 * megabyte,
});

const names = () =>
  screen.queryAllByRole('listitem').map((item) => item.textContent);
const field = () => screen.getByLabelText<HTMLInputElement>('New file');
const button = (name: string) => screen.getByRole('button', { name });

async function open() {
  render(<FilesPage />, { wrapper: MemoryRouter });
  const user = userEvent.setup({ applyAccept: false });
  await waitFor(() =>
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument(),
  );
  return user;
}

function waiting<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listFiles).mockResolvedValue(page([paper, photo]));
});

describe('list', () => {
  it('shows the files with their size and date, and the used space', async () => {
    await open();
    expect(names()[0]).toContain('paper.pdf');
    expect(names()[0]).toContain('3 MB');
    expect(names()[0]).toContain(
      new Date(paper.createdAt).toLocaleDateString(),
    );
    expect(names()[1]).toContain('photo.png');
    expect(screen.getByText('5 MB of 200 MB used')).toBeInTheDocument();
  });

  it('shows an empty state', async () => {
    vi.mocked(api.listFiles).mockResolvedValue(page([]));
    await open();
    expect(screen.getByText('No files yet.')).toBeInTheDocument();
  });

  it('shows an error, not the empty state, when loading fails', async () => {
    vi.mocked(api.listFiles).mockRejectedValue(new Error('down'));
    await open();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not load the files.',
    );
    expect(screen.queryByText('No files yet.')).not.toBeInTheDocument();
    expect(button('Upload')).toBeDisabled();
  });

  it('adds the next page below, also after a failure', async () => {
    vi.mocked(api.listFiles)
      .mockResolvedValueOnce(page([paper], 'next'))
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce(page([photo]));
    const user = await open();

    await user.click(button('Load more'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load more files.',
    );
    await user.click(button('Load more'));

    await waitFor(() => expect(names()).toHaveLength(2));
    expect(names()[1]).toContain('photo.png');
    expect(api.listFiles).toHaveBeenLastCalledWith('next');
    expect(
      screen.queryByRole('button', { name: 'Load more' }),
    ).not.toBeInTheDocument();
  });
});

describe('upload', () => {
  const chosen = new File(['x'], 'new.png');

  it('sends the file once and puts it on top', async () => {
    const answer = waiting<api.StoredFile>();
    vi.mocked(api.uploadFile).mockReturnValue(answer.promise);
    const user = await open();

    await user.upload(field(), chosen);
    await user.click(button('Upload'));
    expect(button('Uploading…')).toBeDisabled();
    expect(field()).toBeDisabled();
    await user.click(button('Uploading…'));

    answer.resolve({ ...photo, id: 3, name: 'new.png' });
    await waitFor(() => expect(names()[0]).toContain('new.png'));
    expect(vi.mocked(api.uploadFile).mock.calls).toEqual([[chosen]]);
    expect(screen.getByText('7 MB of 200 MB used')).toBeInTheDocument();
    expect(field().files).toHaveLength(0);
    expect(button('Upload')).toBeEnabled();
  });

  it('sends nothing without a file', async () => {
    const user = await open();
    await user.click(button('Upload'));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a file first.');
    expect(api.uploadFile).not.toHaveBeenCalled();
  });

  it.each([
    ['notes.txt', 1, 'Only JPEG, PNG, WebP and PDF files are allowed'],
    ['big.png', maxFileBytes + 1, 'The file is larger than 10 MB'],
  ])('does not send %s', async (name, size, message) => {
    const refused = new File(['x'], name);
    Object.defineProperty(refused, 'size', { value: size });
    const user = await open();

    await user.upload(field(), refused);
    await user.click(button('Upload'));

    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(api.uploadFile).not.toHaveBeenCalled();
  });

  it.each([
    [409, 'You have no space left. Delete some files first.'],
    [413, 'The file is larger than 10 MB'],
    [415, 'Only JPEG, PNG, WebP and PDF files are allowed'],
    [429, 'Too many requests'],
    [507, 'There is no space for files right now'],
  ])('shows why the server refused with %d', async (status, message) => {
    vi.mocked(api.uploadFile)
      .mockRejectedValueOnce(new HttpError(status, { message }))
      .mockResolvedValueOnce({ ...photo, id: 3, name: 'new.png' });
    const user = await open();

    await user.upload(field(), chosen);
    await user.click(button('Upload'));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(names()).toHaveLength(2);

    await user.click(button('Upload'));
    await waitFor(() => expect(names()).toHaveLength(3));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    new TypeError('Failed to fetch'),
    new HttpError(500, { message: 'Internal server error' }),
    new HttpError(400, { message: 'Validation failed', details: ['x'] }),
  ])('says that it failed for "$message"', async (error) => {
    vi.mocked(api.uploadFile).mockRejectedValue(error);
    const user = await open();
    await user.upload(field(), chosen);
    await user.click(button('Upload'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not upload the file.',
    );
  });
});

describe('download', () => {
  it('saves the file under its name', async () => {
    const content = new Blob(['x']);
    vi.mocked(api.downloadFile).mockResolvedValue(content);
    const user = await open();
    await user.click(button('Download photo.png'));
    await waitFor(() =>
      expect(saveFile).toHaveBeenCalledWith('photo.png', content),
    );
    expect(api.downloadFile).toHaveBeenCalledWith(1);
  });

  it.each([
    [
      new HttpError(404, { message: 'This file is missing on the server' }),
      'This file is missing on the server',
    ],
    [new TypeError('Failed to fetch'), 'Could not download the file.'],
  ])('shows a failure', async (error, message) => {
    vi.mocked(api.downloadFile).mockRejectedValue(error);
    const user = await open();
    await user.click(button('Download photo.png'));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(saveFile).not.toHaveBeenCalled();
    expect(names()).toHaveLength(2);
  });
});

describe('delete', () => {
  it('asks first, then removes the file and frees the space', async () => {
    vi.mocked(api.deleteFile).mockResolvedValue(undefined);
    const user = await open();

    await user.click(button('Delete photo.png'));
    expect(screen.getByText('Delete this file for good?')).toBeInTheDocument();
    expect(api.deleteFile).not.toHaveBeenCalled();
    await user.click(button('Yes, delete photo.png'));

    await waitFor(() => expect(names()).toHaveLength(1));
    expect(api.deleteFile).toHaveBeenCalledWith(1);
    expect(names()[0]).toContain('paper.pdf');
    expect(screen.getByText('3 MB of 200 MB used')).toBeInTheDocument();
  });

  it('can be cancelled with the keyboard only', async () => {
    const user = await open();
    button('Delete photo.png').focus();
    await user.keyboard('{Enter}');
    expect(button('Keep photo.png')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(button('Delete photo.png')).toHaveFocus();
    expect(api.deleteFile).not.toHaveBeenCalled();
    expect(names()).toHaveLength(2);
  });

  it('keeps the file in the list when the request fails', async () => {
    vi.mocked(api.deleteFile).mockRejectedValue(new Error('down'));
    const user = await open();
    await user.click(button('Delete photo.png'));
    await user.click(button('Yes, delete photo.png'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not delete the file.',
    );
    expect(names()).toHaveLength(2);
    expect(screen.getByText('5 MB of 200 MB used')).toBeInTheDocument();
  });

  it('removes a file that is gone already', async () => {
    vi.mocked(api.deleteFile).mockRejectedValue(
      new HttpError(404, { message: 'File not found' }),
    );
    const user = await open();
    await user.click(button('Delete photo.png'));
    await user.click(button('Yes, delete photo.png'));
    await waitFor(() => expect(names()).toHaveLength(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
