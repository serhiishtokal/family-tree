export type Bytes = Uint8Array<ArrayBuffer>;
export interface Photo {
  type: string;
  bytes: Bytes;
}
export interface Attachment {
  key: string;
  person: string;
  name: string;
  bytes: Bytes;
}
export interface Tree {
  key: string;
  name: string;
  home: string;
  ged: string;
  attachments: Attachment[];
}
export interface Library {
  active: string;
  trees: Tree[];
  pics: Record<string, string>;
  binaries: Record<string, Photo>;
}
export function emptyLibrary(): Library {
  return { active: '', trees: [], pics: Object.create(null), binaries: Object.create(null) };
}
export function emptyTree(): Tree {
  return { key: '', name: '', home: '', ged: '', attachments: [] };
}
