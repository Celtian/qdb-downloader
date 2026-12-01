import type { Downloader, FetchDownloaderOptions } from '@electron/get';

declare const downloader: Downloader<FetchDownloaderOptions>;
export = downloader;
