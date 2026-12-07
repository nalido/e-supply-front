import { isAxiosError } from 'axios';
import { buildFriendlyErrorFromUnknown } from '../../utils/http-error';

export const DEFAULT_CUTTING_TASK_SORT = 'placed-desc';

export const cuttingTaskSortOptions = [
  { label: '下单时间（新 → 旧）', value: DEFAULT_CUTTING_TASK_SORT },
  { label: '下单时间（旧 → 新）', value: 'placed-asc' },
  { label: '更新时间（新 → 旧）', value: 'updated-desc' },
  { label: '更新时间（旧 → 新）', value: 'updated-asc' },
] as const;

export type CuttingTaskSort = (typeof cuttingTaskSortOptions)[number]['value'];


export type CuttingBedSaveError = { title: string; description: string };

export const getCuttingBedSaveError = (error: unknown): CuttingBedSaveError => {
  const friendly = buildFriendlyErrorFromUnknown(error);
  const reason = friendly.description ?? friendly.title;
  const status = isAxiosError(error) ? error.response?.status : undefined;
  if (!status || status >= 500) {
    return {
      title: '暂时无法确认是否保存成功',
      description: '请关闭后重新打开床次，查看最新的裁剪数量和用料后再操作。',
    };
  }
  const title = '本次修改未保存';
  if (reason.includes('床次实际出库物料已调整')) {
    return { title, description: '页面未能读取这床原来的用料。请关闭后重新打开床次，核对用料后再保存。' };
  }
  if (reason.includes('床次物料用量已被其他操作更新')) {
    return { title, description: '这床的用料已被更新。请关闭后重新打开床次，核对用料后再保存。' };
  }
  if (reason.includes('所选最小规格已停用')) {
    return { title, description: '所选物料规格已停用。请在「面辅料实际用量」中重新选择启用的规格。' };
  }
  return { title, description: reason };
};
