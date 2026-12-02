/**
 * API 门面：按域拆分后在此汇出，消费方仍从 '../api' 一次性取到 api 方法与全部类型。
 */
export * from './client';
export * from './auth';
export * from './app';
export * from './draft';
export * from './release';
export * from './form';
export * from './view';
export * from './approval';
export * from './attachment';
export * from './org';
export * from './dict';
export * from './permission';
export * from './admin';

import { authApi } from './auth';
import { appApi } from './app';
import { draftApi } from './draft';
import { releaseApi } from './release';
import { formApi } from './form';
import { viewApi } from './view';
import { approvalApi } from './approval';
import { attachmentApi } from './attachment';
import { orgApi } from './org';
import { dictApi } from './dict';
import { permissionApi } from './permission';
import { adminApi } from './admin';

export const api = {
  ...authApi,
  ...appApi,
  ...draftApi,
  ...releaseApi,
  ...formApi,
  ...viewApi,
  ...approvalApi,
  ...attachmentApi,
  ...orgApi,
  ...dictApi,
  ...permissionApi,
  ...adminApi
};
