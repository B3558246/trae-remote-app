import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { DownloadedFile } from '../types';

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv',
  json: 'application/json',
  xml: 'application/xml',
  zip: 'application/zip',
  md: 'text/markdown',
  txt: 'text/plain',
};

function mimeTypeForName(name: string) {
  const extension = name.split('.').pop()?.toLowerCase() || '';
  return MIME_BY_EXTENSION[extension] || 'application/octet-stream';
}

/** 把 Relay 返回的文件内容写入手机缓存，并交给系统打开预览。 */
export async function downloadAndPreviewFile(downloaded: DownloadedFile) {
  const directory = new Directory(Paths.document, 'TraeRemote');
  directory.create({ intermediates: true, idempotent: true });

  const safeName = downloaded.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_') || 'download.txt';
  const file = new File(directory, `${Date.now()}-${safeName}`);

  if (downloaded.encoding === 'base64') {
    await file.write(downloaded.content, { encoding: 'base64' });
  } else {
    await file.write(downloaded.content);
  }

  const mimeType = mimeTypeForName(downloaded.name);
  try {
    await file.preview({ mimeType, title: downloaded.name });
  } catch {
    await Sharing.shareAsync(file.uri, {
      mimeType,
      dialogTitle: `查看 ${downloaded.name}`,
    });
  }

  return file.uri;
}
