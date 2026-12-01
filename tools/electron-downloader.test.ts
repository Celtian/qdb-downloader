import { ElectronDownloadCacheMode, downloadArtifact } from '@electron/get';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import downloader from './electron-downloader.cjs';

const releaseUrl =
  'https://github.com/electron/electron/releases/download/v45.5.0/runtime.zip?download=1';
let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'qdb-electron-download-'));
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(directory, { recursive: true, force: true });
});

const expiredResponse = (): Response => {
  // Response's public constructor rejects nonstandard HTTP status codes such as GitHub's 618.
  const response = new Response('jwt:expired', { status: 500, statusText: 'jwt:expired' });
  Object.defineProperty(response, 'status', { value: 618 });
  return response;
};

const requestUrl = (input: Parameters<typeof globalThis.fetch>[0]): URL => {
  if (typeof input === 'string') return new URL(input);
  if (input instanceof URL) return input;
  return new URL(input.url);
};

describe('Electron release downloads', () => {
  test('retries expired redirects with a fresh URL and writes the downloaded file', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(expiredResponse())
      .mockResolvedValueOnce(new Response('runtime'));
    vi.stubGlobal('fetch', fetch);
    const target = join(directory, 'runtime.zip');

    await downloader.download(releaseUrl, target, { quiet: true });

    expect(await readFile(target, 'utf8')).toBe('runtime');
    const urls = fetch.mock.calls.map(([url]) => requestUrl(url));
    expect(urls).toHaveLength(2);
    for (const url of urls) {
      expect(url.origin + url.pathname).toBe(releaseUrl.split('?')[0]);
      expect(url.searchParams.get('download')).toBe('1');
      expect(url.searchParams.get('cache-bust')).toBeTruthy();
    }
    expect(urls[0].searchParams.get('cache-bust')).not.toBe(urls[1].searchParams.get('cache-bust'));
  });

  test('bounds retries when GitHub continues returning expired tokens', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(() => Promise.resolve(expiredResponse()));
    vi.stubGlobal('fetch', fetch);
    await expect(
      downloader.download(releaseUrl, join(directory, 'runtime.zip'), { quiet: true }),
    ).rejects.toMatchObject({ response: { status: 618 } });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  test('reports other HTTP failures immediately', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(new Response('Not found', { status: 404 }));
    vi.stubGlobal('fetch', fetch);
    await expect(
      downloader.download(releaseUrl, join(directory, 'runtime.zip'), { quiet: true }),
    ).rejects.toMatchObject({ response: { status: 404 } });
    expect(fetch).toHaveBeenCalledOnce();
  });

  test('preserves custom mirror URLs and downloader options', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response('mirror'));
    vi.stubGlobal('fetch', fetch);
    const mirror = 'https://mirror.example.com/runtime.zip?signature=keep';
    await downloader.download(mirror, join(directory, 'runtime.zip'), {
      quiet: true,
      headers: { 'X-Download': 'keep' },
    });
    expect(fetch).toHaveBeenCalledWith(mirror, { headers: { 'X-Download': 'keep' } });
  });

  test.each([true, false])(
    'keeps checksum verification active (valid checksum: %s)',
    async (valid) => {
      const payload = 'runtime bytes';
      const hash = createHash('sha256')
        .update(valid ? payload : 'wrong payload')
        .digest('hex');
      const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockImplementation((url) =>
          Promise.resolve(
            new Response(
              requestUrl(url).pathname.endsWith('SHASUMS256.txt')
                ? `${hash} *electron-v45.5.0-win32-x64.zip\n`
                : payload,
            ),
          ),
        );
      vi.stubGlobal('fetch', fetch);
      const download = downloadArtifact({
        version: '45.5.0',
        platform: 'win32',
        arch: 'x64',
        artifactName: 'electron',
        downloader,
        downloadOptions: { quiet: true },
        cacheMode: ElectronDownloadCacheMode.Bypass,
        tempDirectory: directory,
      });
      if (valid) expect(await readFile(await download, 'utf8')).toBe(payload);
      else await expect(download).rejects.toThrow(/checksum/i);
      expect(fetch).toHaveBeenCalledTimes(2);
      for (const [url] of fetch.mock.calls)
        expect(requestUrl(url).searchParams.get('cache-bust')).toBeTruthy();
    },
  );
});
