import { client } from './client';

export interface DictionaryItemView {
  id: string;
  parentId?: string | null;
  code: string;
  label: string;
  value?: string | null;
  color?: string | null;
  icon?: string | null;
  sortOrder: number;
  enabled: boolean;
  defaultSelected: boolean;
  description?: string | null;
}

export interface DictionaryView {
  id: string;
  code: string;
  name: string;
  description: string | null;
  tree: boolean;
  enabled: boolean;
  items: DictionaryItemView[];
  updatedAt: string;
}

/** 字典项保存入参：已有项携带 id，新建项由后端生成 id。 */
export interface DictionaryItemInput {
  id?: string;
  parentId?: string | null;
  code: string;
  label: string;
  value?: string | null;
  color?: string | null;
  icon?: string | null;
  sortOrder: number;
  enabled: boolean;
  defaultSelected: boolean;
  description?: string | null;
}

export interface DictionarySaveBody {
  name: string;
  description?: string;
  tree?: boolean;
  enabled?: boolean;
  items: DictionaryItemInput[];
}

export const dictApi = {
  listDictionaries: (appId: string) =>
    client.get<DictionaryView[]>(`/api/apps/${appId}/dictionaries`),
  saveDictionary: (appId: string, code: string, body: DictionarySaveBody) =>
    client.put<DictionaryView>(
      `/api/apps/${appId}/dictionaries/${encodeURIComponent(code)}`,
      body
    ),
  deleteDictionary: (appId: string, code: string) =>
    client.delete<void>(`/api/apps/${appId}/dictionaries/${encodeURIComponent(code)}`)
};
