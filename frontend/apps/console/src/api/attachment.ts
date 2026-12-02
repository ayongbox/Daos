import type { FileReference } from '@daos/renderer';
import { client } from './client';

/** 签名下载链接：url 为相对路径，由客户端拼接服务地址。 */
export interface FileDownloadLink {
  url: string;
  expiresAt: string;
}

export interface RecordAttachmentVersion {
  version: number;
  fileId: string;
  fileName: string;
  contentType: string;
  size: number;
  sha256: string;
  uploader: string;
  createdAt: string;
}

export interface RecordAttachment {
  id: string;
  tableId: string;
  recordId: string;
  currentVersion: number;
  aggregateVersion: number;
  versions: RecordAttachmentVersion[];
}

export const attachmentApi = {
  uploadFile: (appId: string, file: File) => {
    const body = new FormData();
    body.append('file', file);
    return client.post<FileReference>(`/api/apps/${appId}/files`, body);
  },
  signedFileUrl: (appId: string, fileId: string) =>
    client.post<FileDownloadLink>(`/api/apps/${appId}/files/${fileId}/signed-url`),
  recordAttachments: (appId: string, tableId: string, recordId: string) =>
    client.get<RecordAttachment[]>(
      `/api/apps/${appId}/records/${encodeURIComponent(tableId)}/${encodeURIComponent(recordId)}/attachments`
    ),
  uploadRecordAttachment: (appId: string, tableId: string, recordId: string, file: File) => {
    const body = new FormData();
    body.append('file', file);
    return client.post<RecordAttachment>(
      `/api/apps/${appId}/records/${encodeURIComponent(tableId)}/${encodeURIComponent(recordId)}/attachments`,
      body
    );
  },
  addRecordAttachmentVersion: (
    appId: string,
    attachmentId: string,
    expectedCurrentVersion: number,
    file: File
  ) => {
    const body = new FormData();
    body.append('file', file);
    return client.post<RecordAttachment>(
      `/api/apps/${appId}/attachments/${encodeURIComponent(attachmentId)}/versions?expectedCurrentVersion=${expectedCurrentVersion}`,
      body
    );
  },
  recordAttachmentContent: (
    appId: string,
    attachmentId: string,
    version: number,
    disposition: 'preview' | 'download'
  ) =>
    client.getBlob(
      `/api/apps/${appId}/attachments/${encodeURIComponent(attachmentId)}/content?version=${version}&disposition=${disposition}`
    )
};
