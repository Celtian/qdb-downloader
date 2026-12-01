const { randomUUID } = require('node:crypto');
const { URL } = require('node:url');

const freshReleaseUrl = (value) => {
  const url = new URL(value);
  if (url.hostname !== 'github.com' || !url.pathname.includes('/releases/download/')) return value;
  // Avoid cached GitHub redirects containing already expired release-asset JWTs.
  url.searchParams.set('cache-bust', randomUUID());
  return url.toString();
};

/** @type {import('@electron/get').Downloader<import('@electron/get').FetchDownloaderOptions>} */
module.exports = {
  async download(url, targetFilePath, options) {
    const { FetchDownloader, HTTPError } = await import('@electron/get');
    const downloader = new FetchDownloader();
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await downloader.download(freshReleaseUrl(url), targetFilePath, options);
      } catch (error) {
        // Restart from the release URL, never from the expired signed redirect.
        if (!(error instanceof HTTPError) || error.response.status !== 618 || attempt >= 2) {
          throw error;
        }
      }
    }
  },
};
