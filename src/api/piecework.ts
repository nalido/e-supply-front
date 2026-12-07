import http, { type RequestConfigWithDataflow } from './http';
import { normalizeExportDownloadUrl } from '../utils/export-download';
import { sortColorValues, sortSizeValues } from '../utils/spec';
import { createUuid } from '../utils/uuid';
import { fromBackendPage, requireNumericTenantId, toBackendPage } from './request-context';
import type {
  PieceworkDashboardDataset,
  CuttingTaskDataset,
  CuttingSheetDetail,
  CuttingSheetMaterialCalculation,
  CuttingSheetMaterialCalculationResult,
  CuttingReportDataset,
  WorkshopProgressDataset,
} from '../types';
import type {
  QualityControlCreatePayload,
  QualityControlListParams,
  QualityControlListResponse,
  QualityControlMeta,
  QualityControlRecord,
  QualityExceptionResolvePayload,
  QualityExceptionLog,
  QualityExceptionStatus,
  QualityInspectionStatus,
} from '../types/quality-control-management';
import type {
  SalaryEmployeeRecord,
  SalaryListParams,
  SalaryListResponse,
  SalaryMeta,
  SalarySettlePayload,
  SalaryTicketListParams,
  SalaryTicketListResponse,
  SalaryTicketRecord,
  SalaryTicketSummary,
  SalaryBatchAdjustPayload,
  SalaryPayslipSendPayload,
  SalaryPayslipSendResult,
  SalaryPayslipRecord,
  SalaryPayslipLogListParams,
  SalaryPayslipLogResponse,
  SalaryPayslipLogRecord,
  SalaryScanStatistics,
  SalaryScanStatisticsParams,
  SalaryTicketDetailParams,
  SalaryTicketDetailResponse,
} from '../types/salary-management';
import type {
  OrderProgressDetailsListResponse,
  OrderProgressDetailsListParams,
} from '../types/order-progress-details-report';
import type {
  OrderTicketLotListResponse,
  OrderTicketLotListParams,
  OrderTicketRecordListParams,
  OrderTicketRecordListResponse,
} from '../types/order-ticket-details-report';
import type {
  ProcessProductionListParams,
  ProcessProductionListResponse,
} from '../types/process-production-comparison-report';
import type {
  ReportDownloadListParams,
  ReportDownloadListResponse,
  ReportDownloadRecord,
} from '../types/report-download-log';
import type {
  SequentialProcessExportParams,
  SequentialProcessListParams,
  SequentialProcessListResponse,
} from '../types/sequential-process-report';

const normalizeKeyword = (value?: string): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

type CuttingDatasetPayload = Partial<{
  summary: CuttingTaskDataset['summary'];
  list: CuttingTaskDataset['list'];
  total: number;
  page: number;
  pageSize: number;
}>;

type CuttingReportPayload = Partial<{
  list: CuttingReportDataset['list'];
  total: number;
  summary: CuttingReportDataset['summary'];
  page: number;
  pageSize: number;
}>;

type PieceworkDashboardPayload = Partial<PieceworkDashboardDataset>;

type WorkshopProgressPayload = Partial<WorkshopProgressDataset>;

type QualityRecordPayload = Partial<{
  id: string | number;
  workOrderId: string | number;
  qcDate: string;
  orderNumber: string;
  styleNumber: string;
  styleName: string;
  processName: string;
  ticketNo: string;
  worker: string;
  inspectedQty: number;
  passedQty: number;
  failedQty: number;
  defectReason: string;
  disposition: QualityControlRecord['disposition'];
  inspector: string;
  inspectorId?: string | number;
  exceptionStatus?: string;
  exceptionNote?: string;
  exceptionHandledBy?: string | number;
  exceptionHandledAt?: string;
}>;

type QualityExceptionLogPayload = Partial<{
  id: string | number;
  status: string;
  note?: string;
  handledBy?: string | number;
  handledByName?: string;
  createdAt?: string;
}>;

type SalaryEmployeeApiRecord = {
  id: string | number;
  name: string;
  department?: string;
  settledAmount?: number | string;
  unsettledAmount?: number | string;
  otherAmount?: number | string;
  totalAmount?: number | string;
  lastSettlementDate?: string;
};

type SalaryListApiResponse = {
  list: SalaryEmployeeApiRecord[];
  total?: number;
  summary?: Partial<SalaryListResponse['summary']>;
};

type SalaryTicketApiRecord = {
  ticketId?: string | number;
  ticketNo?: string;
  processName?: string;
  recordedAt?: string;
  status?: SalaryTicketRecord['status'];
  quantity?: number;
  pieceRate?: number | string;
  amount?: number | string;
  workOrderId?: number;
  productionOrderId?: number;
};

type SalaryTicketApiResponse = {
  list?: SalaryTicketApiRecord[];
  total?: number;
  page?: number;
  size?: number;
  summary?: Partial<SalaryTicketSummary>;
};

type SalaryPayslipApiRecord = {
  employeeId?: string | number;
  employeeName?: string;
  settledAmount?: number | string;
  unsettledAmount?: number | string;
  adjustmentAmount?: number | string;
  totalAmount?: number | string;
};

type SalaryPayslipLogApiRecord = {
  id?: string | number;
  employeeId?: string | number;
  employeeName?: string;
  startDate?: string;
  endDate?: string;
  settledAmount?: number | string;
  unsettledAmount?: number | string;
  adjustmentAmount?: number | string;
  totalAmount?: number | string;
  status?: string;
  message?: string;
  requestedBy?: string | number;
  requestedByName?: string;
  sentAt?: string;
};

type SalaryPayslipLogApiResponse = {
  list?: SalaryPayslipLogApiRecord[];
  total?: number;
  page?: number;
  size?: number;
};

type SalaryScanSummaryPayload = Partial<{
  totalTickets: number;
  totalQuantity: number;
  settledAmount: number | string;
  unsettledAmount: number | string;
  totalAmount: number | string;
}>;

type SalaryScanEmployeePayload = Partial<{
  employeeId: string | number;
  employeeName: string;
  department: string;
  ticketCount: number;
  totalQuantity: number;
  totalAmount: number | string;
  unsettledAmount: number | string;
}>;

type SalaryScanProcessPayload = Partial<{
  processId?: string | number;
  processName?: string;
  ticketCount?: number;
  totalQuantity?: number;
  totalAmount?: number | string;
}>;

type SalaryScanTrendPayload = Partial<{
  date?: string;
  totalQuantity?: number;
  totalAmount?: number | string;
}>;

type SalaryScanStatisticsPayload = {
  summary?: SalaryScanSummaryPayload;
  topEmployees?: SalaryScanEmployeePayload[];
  topProcesses?: SalaryScanProcessPayload[];
  trend?: SalaryScanTrendPayload[];
};

type SalaryTicketDetailApiRecord = Partial<{
  employeeId: string | number;
  employeeName: string;
  department: string;
  ticketCount: number;
  totalQuantity: number;
  settledAmount: number | string;
  unsettledAmount: number | string;
  totalAmount: number | string;
  lastScanAt?: string;
}>;

type SalaryTicketDetailApiResponse = {
  list?: SalaryTicketDetailApiRecord[];
  total?: number;
  page?: number;
  size?: number;
};

type QualityStatusOptionResponse = {
  label: string;
  value: string;
};

type QualityInspectorOptionResponse = {
  id?: string | number;
  name?: string;
};

type CuttingReportExportParams = {
  orderKeyword?: string;
  styleKeyword?: string;
  cutterKeyword?: string;
  remarkKeyword?: string;
  startDate?: string;
  endDate?: string;
};

type CuttingTaskQueryParams = {
  page?: number;
  pageSize?: number;
  keyword?: string;
  includeCompleted?: boolean;
  startDate?: string;
  endDate?: string;
  includeSummary?: boolean;
  sort?: string;
};

type CuttingTaskCreateItem = {
  workOrderId: number;
  bedNumber: string;
  color?: string;
  size?: string;
  quantity: number;
  cutAt?: string;
  cutterId?: number;
  remark?: string;
};

type CuttingSheetMaterialUsagePayload = Partial<{
  calculationKey: string;
  materialType: string;
  applicableColors: string[];
  warehouseId: number;
  warehouseName: string;
  materialId: number;
  materialMinimumSpecificationId: number;
  materialMinimumSpecificationLabel: string;
  sourceInventoryBalanceId: number;
  plannedMaterialId: number;
  plannedMinimumSpecificationId: number;
  plannedMinimumSpecificationLabel: string;
  plannedMaterialCode: string;
  plannedMaterialName: string;
  substitutionReason: string;
  usageId: number;
  usageVersion: number;
  materialCode: string;
  materialName: string;
  materialUnit: string;
  plannedQty: number;
  plannedFabricQty: number;
  startActualQty: number;
  startActualFabricQty: number;
  completeActualQty: number;
  completeActualFabricQty: number;
  actualQty: number;
  actualFabricQty: number;
}>;

type CuttingSheetDetailPayload = Partial<{
  workOrderId: number;
  productionOrderId: number;
  styleId: number;
  orderCode: string;
  styleCode: string;
  styleName: string;
  customer: string;
  status: string;
  bedNumber: string;
  cutterId: number;
  plannedFabricQty: number;
  overUsedFabricQty: number;
  returnedFabricQty: number;
  fabricUsageVarianceType: string;
  usageReasonCode: string;
  usageReasonText: string;
  usageRemark: string;
  overCutReasonCode: string;
  overCutReasonText: string;
  overCutRemark: string;
  shortCutReason: string;
  warehouseId: number;
  warehouseName: string;
  materialId: number;
  materialCode: string;
  materialName: string;
  materialUnit: string;
  startActualFabricQty: number;
  completeActualFabricQty: number;
  materialUsages: CuttingSheetMaterialUsagePayload[];
  fabricUsages: CuttingSheetMaterialUsagePayload[];
  startedAt: string;
  completedAt: string;
  plannedQty: number;
  completedQty: number;
  sizes: string[];
  rows: Array<{
    color: string;
    cells: Array<{
      size: string;
      orderedQty: number;
      completedQty: number;
      pendingQty: number;
    }>;
    orderedSubtotal: number;
    completedSubtotal: number;
    pendingSubtotal: number;
  }>;
  bedRecords: Array<{
    bedId?: string;
    bedNumber: string;
    cutterId?: number;
    recordedAt?: string;
    actualFabricQty?: number;
    cuttingPieceRate?: number;
    materialUsages?: CuttingSheetMaterialUsagePayload[];
    fabricUsages?: CuttingSheetMaterialUsagePayload[];
    materialUsageEditable?: boolean;
    deletable?: boolean;
    deleteBlockedReason?: string;
    totalQty?: number;
    items?: Array<{
      color?: string;
      size?: string;
      quantity?: number;
    }>;
  }>;
  materialDocuments: Array<{
    documentCategory: string;
    documentId: number;
    documentNo: string;
    documentTypeLabel: string;
    quantity: number;
    issuedAt: string;
    jumpPath: string;
  }>;
}>;

type CuttingReportQueryParams = {
  page?: number;
  pageSize?: number;
  orderKeyword?: string;
  styleKeyword?: string;
  cutterKeyword?: string;
  remarkKeyword?: string;
  startDate?: string;
  endDate?: string;
};

type QualityInspectionExportParams = {
  keyword?: string;
  inspectorId?: string;
  workOrderId?: string;
  status?: QualityInspectionStatus | 'all';
  startDate?: string;
  endDate?: string;
};

type TicketRecordExportParams = {
  lotId: string;
  keyword?: string;
};

const adaptCuttingDataset = (payload: CuttingDatasetPayload): CuttingTaskDataset => ({
  summary: payload.summary ?? [],
  list: payload.list ?? [],
  total: payload.total ?? 0,
  page: payload.page ?? 1,
  pageSize: payload.pageSize ?? (payload.list?.length ?? 0),
});

const adaptCuttingReport = (payload: CuttingReportPayload): CuttingReportDataset => ({
  list: payload.list ?? [],
  total: payload.total ?? 0,
  summary: payload.summary ?? { cuttingQuantity: 0, ticketQuantity: 0, overCutQuantity: 0, overCutSheets: 0 },
  page: payload.page ?? 1,
  pageSize: payload.pageSize ?? (payload.list?.length ?? 0),
});

const adaptCuttingSheetMaterialUsage = (payload: CuttingSheetMaterialUsagePayload) => ({
  calculationKey: payload.calculationKey,
  materialType: payload.materialType,
  applicableColors: payload.applicableColors ?? [],
  warehouseId: Number.isFinite(Number(payload.warehouseId)) ? Number(payload.warehouseId) : undefined,
  warehouseName: payload.warehouseName,
  materialId: Number.isFinite(Number(payload.materialId)) ? Number(payload.materialId) : undefined,
  materialMinimumSpecificationId: Number.isFinite(Number(payload.materialMinimumSpecificationId))
    ? Number(payload.materialMinimumSpecificationId)
    : undefined,
  materialMinimumSpecificationLabel: payload.materialMinimumSpecificationLabel,
  sourceInventoryBalanceId: Number.isFinite(Number(payload.sourceInventoryBalanceId))
    ? Number(payload.sourceInventoryBalanceId)
    : undefined,
  plannedMaterialId: Number.isFinite(Number(payload.plannedMaterialId))
    ? Number(payload.plannedMaterialId)
    : undefined,
  plannedMinimumSpecificationId: Number.isFinite(Number(payload.plannedMinimumSpecificationId))
    ? Number(payload.plannedMinimumSpecificationId)
    : undefined,
  plannedMinimumSpecificationLabel: payload.plannedMinimumSpecificationLabel,
  plannedMaterialCode: payload.plannedMaterialCode,
  plannedMaterialName: payload.plannedMaterialName,
  substitutionReason: payload.substitutionReason,
  usageId: Number.isFinite(Number(payload.usageId)) ? Number(payload.usageId) : undefined,
  usageVersion: Number.isFinite(Number(payload.usageVersion)) ? Number(payload.usageVersion) : undefined,
  materialCode: payload.materialCode,
  materialName: payload.materialName,
  materialUnit: payload.materialUnit,
  plannedQty: Number.isFinite(Number(payload.plannedQty ?? payload.plannedFabricQty))
    ? Number(payload.plannedQty ?? payload.plannedFabricQty)
    : undefined,
  startActualQty: Number.isFinite(Number(payload.startActualQty ?? payload.startActualFabricQty))
    ? Number(payload.startActualQty ?? payload.startActualFabricQty)
    : undefined,
  completeActualQty: Number.isFinite(Number(payload.completeActualQty ?? payload.completeActualFabricQty))
    ? Number(payload.completeActualQty ?? payload.completeActualFabricQty)
    : undefined,
  actualQty: Number.isFinite(Number(payload.actualQty ?? payload.actualFabricQty))
    ? Number(payload.actualQty ?? payload.actualFabricQty)
    : undefined,
});

const normalizeCuttingSheetMaterialUsages = (payload: CuttingSheetDetailPayload) => {
  const nextMaterialUsages = (payload.materialUsages ?? []).map(adaptCuttingSheetMaterialUsage);
  const nextFabricUsages = (payload.fabricUsages ?? []).map(adaptCuttingSheetMaterialUsage);
  if (nextMaterialUsages.length > 0 || nextFabricUsages.length > 0) {
    return {
      materialUsages: nextMaterialUsages,
      fabricUsages: nextFabricUsages.length > 0 ? nextFabricUsages : nextMaterialUsages,
    };
  }
  if (
    payload.materialId != null
    || payload.materialCode
    || payload.materialName
    || payload.plannedFabricQty != null
    || payload.startActualFabricQty != null
    || payload.completeActualFabricQty != null
  ) {
    const legacyUsage = adaptCuttingSheetMaterialUsage({
      warehouseId: payload.warehouseId,
      warehouseName: payload.warehouseName,
      materialId: payload.materialId,
      materialCode: payload.materialCode,
      materialName: payload.materialName,
      materialUnit: payload.materialUnit,
      plannedFabricQty: payload.plannedFabricQty,
      startActualFabricQty: payload.startActualFabricQty,
      completeActualFabricQty: payload.completeActualFabricQty,
    });
    return {
      materialUsages: [legacyUsage],
      fabricUsages: [legacyUsage],
    };
  }
  return {
    materialUsages: [],
    fabricUsages: [],
  };
};

const adaptCuttingSheetDetail = (payload: CuttingSheetDetailPayload): CuttingSheetDetail => {
  const normalizedUsages = normalizeCuttingSheetMaterialUsages(payload);
  const sortedSizes = sortSizeValues(payload.sizes ?? []);
  const sortedRows = (payload.rows ?? [])
    .map((row) => ({
      ...row,
      cells: [...(row.cells ?? [])].sort((left, right) => {
        const [sortedLeft, sortedRight] = sortSizeValues([left.size, right.size]);
        if (!sortedLeft || !sortedRight || sortedLeft === sortedRight) {
          return 0;
        }
        return sortedLeft === left.size ? -1 : 1;
      }),
    }))
    .sort((left, right) => {
      const [sortedLeft, sortedRight] = sortColorValues([left.color, right.color]);
      if (!sortedLeft || !sortedRight || sortedLeft === sortedRight) {
        return 0;
      }
      return sortedLeft === left.color ? -1 : 1;
    });
  return {
    workOrderId: Number(payload.workOrderId ?? 0),
    productionOrderId: Number(payload.productionOrderId ?? 0),
    styleId: Number.isFinite(Number(payload.styleId)) ? Number(payload.styleId) : undefined,
    orderCode: payload.orderCode ?? '',
    styleCode: payload.styleCode,
    styleName: payload.styleName,
    customer: payload.customer,
    status: payload.status ?? 'NOT_STARTED',
    bedNumber: payload.bedNumber,
    cutterId: payload.cutterId,
    plannedFabricQty: payload.plannedFabricQty,
    overUsedFabricQty: Number.isFinite(Number(payload.overUsedFabricQty)) ? Number(payload.overUsedFabricQty) : undefined,
    returnedFabricQty: Number.isFinite(Number(payload.returnedFabricQty)) ? Number(payload.returnedFabricQty) : undefined,
    fabricUsageVarianceType: payload.fabricUsageVarianceType,
    usageReasonCode: payload.usageReasonCode,
    usageReasonText: payload.usageReasonText,
    usageRemark: payload.usageRemark,
    overCutReasonCode: payload.overCutReasonCode,
    overCutReasonText: payload.overCutReasonText,
    overCutRemark: payload.overCutRemark,
    shortCutReason: payload.shortCutReason,
    warehouseId: payload.warehouseId,
    warehouseName: payload.warehouseName,
    materialId: payload.materialId,
    materialCode: payload.materialCode,
    materialName: payload.materialName,
    materialUnit: payload.materialUnit,
    startActualFabricQty: payload.startActualFabricQty,
    completeActualFabricQty: payload.completeActualFabricQty,
    materialUsages: normalizedUsages.materialUsages,
    fabricUsages: normalizedUsages.fabricUsages,
    startedAt: payload.startedAt,
    completedAt: payload.completedAt,
    plannedQty: Number(payload.plannedQty ?? 0),
    completedQty: Number(payload.completedQty ?? 0),
    sizes: sortedSizes,
    rows: sortedRows.map((row) => ({
      color: row.color,
      cells: (row.cells ?? []).map((cell) => ({
        size: cell.size,
        orderedQty: Number(cell.orderedQty ?? 0),
        completedQty: Number(cell.completedQty ?? 0),
        pendingQty: Number(cell.pendingQty ?? 0),
      })),
      orderedSubtotal: Number(row.orderedSubtotal ?? 0),
      completedSubtotal: Number(row.completedSubtotal ?? 0),
      pendingSubtotal: Number(row.pendingSubtotal ?? 0),
    })),
    bedRecords: (payload.bedRecords ?? []).map((record) => ({
      bedId: record.bedId,
      bedNumber: record.bedNumber ?? '-',
      cutterId: Number.isFinite(Number(record.cutterId)) ? Number(record.cutterId) : undefined,
      recordedAt: record.recordedAt,
      actualFabricQty: Number.isFinite(Number(record.actualFabricQty))
        ? Number(record.actualFabricQty)
        : undefined,
      cuttingPieceRate: Number.isFinite(Number(record.cuttingPieceRate))
        ? Number(record.cuttingPieceRate)
        : undefined,
      materialUsages: (record.materialUsages?.length ? record.materialUsages : record.fabricUsages ?? [])
        .map(adaptCuttingSheetMaterialUsage),
      fabricUsages: (record.fabricUsages ?? []).map(adaptCuttingSheetMaterialUsage),
      materialUsageEditable: record.materialUsageEditable === true,
      deletable: typeof record.deletable === 'boolean' ? record.deletable : undefined,
      deleteBlockedReason: typeof record.deleteBlockedReason === 'string' ? record.deleteBlockedReason : undefined,
      totalQty: Number(record.totalQty ?? 0),
      items: (record.items ?? []).map((item) => ({
        color: item.color ?? '-',
        size: item.size ?? '-',
        quantity: Number(item.quantity ?? 0),
      })),
    })),
    materialDocuments: (payload.materialDocuments ?? []).map((doc) => ({
      documentCategory: doc.documentCategory ?? 'ISSUE',
      documentId: Number(doc.documentId ?? 0),
      documentNo: doc.documentNo ?? '',
      documentTypeLabel: doc.documentTypeLabel ?? '',
      quantity: Number(doc.quantity ?? 0),
      issuedAt: doc.issuedAt,
      jumpPath: doc.jumpPath,
    })),
  };
};

const adaptDashboard = (payload: PieceworkDashboardPayload): PieceworkDashboardDataset => ({
  metrics: payload.metrics ?? [],
  cuttingTrend: payload.cuttingTrend ?? [],
  capacityComparison: payload.capacityComparison ?? [],
  completionSlices: payload.completionSlices ?? [],
  capacityTrend: payload.capacityTrend ?? [],
  overdueOrders: payload.overdueOrders ?? [],
});

const adaptWorkshopProgress = (
  payload: WorkshopProgressPayload,
  fallbackPage: number,
  fallbackSize: number,
): WorkshopProgressDataset => ({
  summary:
    payload.summary ??
    {
      totalOrders: 0,
      delayedOrders: 0,
      completedOrders: 0,
      inProductionOrders: 0,
    },
  orders: payload.orders ?? [],
  total: payload.total ?? (payload.orders?.length ?? 0),
  page: (payload.page ?? Math.max(fallbackPage - 1, 0)) + 1,
  pageSize: payload.pageSize ?? fallbackSize,
});

const adaptQualityRecord = (payload: QualityRecordPayload): QualityControlRecord => ({
  id: String(payload.id ?? ''),
  workOrderId: payload.workOrderId != null ? String(payload.workOrderId) : '',
  qcDate: payload.qcDate ?? '',
  orderNumber: payload.orderNumber ?? '-',
  styleNumber: payload.styleNumber ?? '-',
  styleName: payload.styleName ?? '-',
  processName: payload.processName ?? '-',
  ticketNo: payload.ticketNo ?? '-',
  worker: payload.worker ?? '-',
  inspectedQty: Number(payload.inspectedQty ?? 0),
  passedQty: Number(payload.passedQty ?? 0),
  failedQty: Number(payload.failedQty ?? 0),
  defectReason: payload.defectReason ?? '',
  disposition: payload.disposition ?? 'accepted',
  inspector: payload.inspector ?? '-',
  inspectorId: payload.inspectorId != null ? String(payload.inspectorId) : undefined,
  exceptionStatus: (payload.exceptionStatus as QualityControlRecord['exceptionStatus']) ?? 'none',
  exceptionNote: payload.exceptionNote ?? undefined,
  exceptionHandledBy: payload.exceptionHandledBy
    ? String(payload.exceptionHandledBy)
    : undefined,
  exceptionHandledAt: payload.exceptionHandledAt ?? undefined,
});

const adaptQualityExceptionLog = (
  payload: QualityExceptionLogPayload,
): QualityExceptionLog => ({
  id: String(payload.id ?? ''),
  status: (payload.status as QualityExceptionStatus) ?? 'pending',
  note: payload.note ?? undefined,
  handledBy: payload.handledBy ? String(payload.handledBy) : undefined,
  handledByName: payload.handledByName ?? undefined,
  createdAt: payload.createdAt ?? undefined,
});

const adaptSalaryScanStatistics = (payload: SalaryScanStatisticsPayload): SalaryScanStatistics => ({
  summary: {
    totalTickets: Number(payload.summary?.totalTickets ?? 0),
    totalQuantity: Number(payload.summary?.totalQuantity ?? 0),
    settledAmount: Number(payload.summary?.settledAmount ?? 0),
    unsettledAmount: Number(payload.summary?.unsettledAmount ?? 0),
    totalAmount: Number(payload.summary?.totalAmount ?? 0),
  },
  topEmployees: (payload.topEmployees ?? []).map((item) => ({
    employeeId: String(item.employeeId ?? ''),
    employeeName: item.employeeName ?? '-',
    department: item.department ?? '计件工序',
    ticketCount: Number(item.ticketCount ?? 0),
    totalQuantity: Number(item.totalQuantity ?? 0),
    totalAmount: Number(item.totalAmount ?? 0),
    unsettledAmount: Number(item.unsettledAmount ?? 0),
  })),
  topProcesses: (payload.topProcesses ?? []).map((item) => ({
    processId: item.processId ? String(item.processId) : undefined,
    processName: item.processName ?? '计件工序',
    ticketCount: Number(item.ticketCount ?? 0),
    totalQuantity: Number(item.totalQuantity ?? 0),
    totalAmount: Number(item.totalAmount ?? 0),
  })),
  trend: (payload.trend ?? []).map((item) => ({
    date: item.date,
    totalQuantity: Number(item.totalQuantity ?? 0),
    totalAmount: Number(item.totalAmount ?? 0),
  })),
});

const adaptSalaryTicketDetailRecord = (
  payload: SalaryTicketDetailApiRecord,
): SalaryTicketDetailResponse['list'][number] => ({
  employeeId: String(payload.employeeId ?? ''),
  employeeName: payload.employeeName ?? '-',
  department: payload.department ?? '计件工序',
  ticketCount: Number(payload.ticketCount ?? 0),
  totalQuantity: Number(payload.totalQuantity ?? 0),
  settledAmount: Number(payload.settledAmount ?? 0),
  unsettledAmount: Number(payload.unsettledAmount ?? 0),
  totalAmount: Number(payload.totalAmount ?? 0),
  lastScanAt: payload.lastScanAt ?? undefined,
});

const adaptSalaryTicketRecord = (payload: SalaryTicketApiRecord): SalaryTicketRecord => ({
  id: String(payload.ticketId ?? payload.ticketNo ?? ''),
  ticketNo: payload.ticketNo ?? '-',
  processName: payload.processName ?? '-',
  recordedAt: payload.recordedAt ?? '',
  status: payload.status ?? 'PENDING',
  quantity: Number(payload.quantity ?? 0),
  pieceRate: Number(payload.pieceRate ?? 0),
  amount: Number(payload.amount ?? 0),
  workOrderId: payload.workOrderId ?? undefined,
  productionOrderId: payload.productionOrderId ?? undefined,
});

export const pieceworkService = {
  async getDashboard(): Promise<PieceworkDashboardDataset> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get('/api/v1/workshop/piecework-dashboard', {
      params: { tenantId },
    });
    return adaptDashboard(data);
  },

  async getCuttingPending(params?: CuttingTaskQueryParams): Promise<CuttingTaskDataset> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get('/api/v1/workshop/cutting/pending', {
      params: {
        tenantId,
        keyword: normalizeKeyword(params?.keyword),
        includeCompleted: params?.includeCompleted,
        page: toBackendPage(params?.page),
        size: params?.pageSize ?? 10,
        startDate: params?.startDate,
        endDate: params?.endDate,
        includeSummary: params?.includeSummary,
        sort: params?.sort,
      },
      skipPageNormalization: true,
    });
    return adaptCuttingDataset(data);
  },

  async createCuttingTasks(tasks: CuttingTaskCreateItem[]): Promise<void> {
    const tenantId = requireNumericTenantId();
    await http.post(
      '/api/v1/cutting-tasks',
      {
        tasks: tasks.map((task) => ({
          workOrderId: task.workOrderId,
          bedNumber: task.bedNumber,
          color: task.color,
          size: task.size,
          quantity: task.quantity,
          cutAt: task.cutAt,
          cutterId: task.cutterId,
          remark: task.remark,
        })),
      },
      { params: { tenantId } },
    );
  },

  async getCuttingCompleted(params?: CuttingTaskQueryParams): Promise<CuttingTaskDataset> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get('/api/v1/workshop/cutting/completed', {
      params: {
        tenantId,
        keyword: normalizeKeyword(params?.keyword),
        page: toBackendPage(params?.page),
        size: params?.pageSize ?? 10,
        startDate: params?.startDate,
        endDate: params?.endDate,
        includeSummary: params?.includeSummary,
        sort: params?.sort,
      },
      skipPageNormalization: true,
    });
    return adaptCuttingDataset(data);
  },

  async getCuttingSheetDetail(workOrderId: number): Promise<CuttingSheetDetail> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get(`/api/v1/workshop/cutting/sheets/${workOrderId}`, {
      params: { tenantId },
    });
    return adaptCuttingSheetDetail(data);
  },

  async startCuttingSheet(
    workOrderId: number,
    payload: {
      bedNumber: string;
      cutterId?: number;
      plannedFabricQty?: number;
      actualFabricQty?: number;
      warehouseId?: number;
      materialId?: number;
      materialUnit?: string;
      materialUsages?: Array<{
        warehouseId?: number;
        warehouseName?: string;
        materialId?: number;
        materialMinimumSpecificationId?: number;
        sourceInventoryBalanceId?: number;
        materialMinimumSpecificationLabel?: string;
        materialCode?: string;
        materialName?: string;
        materialUnit?: string;
        plannedQty?: number;
      }>;
      fabricUsages?: Array<{
        warehouseId?: number;
        warehouseName?: string;
        materialId?: number;
        materialMinimumSpecificationId?: number;
        sourceInventoryBalanceId?: number;
        materialMinimumSpecificationLabel?: string;
        materialCode?: string;
        materialName?: string;
        materialUnit?: string;
        plannedQty?: number;
      }>;
    },
  ): Promise<void> {
    const tenantId = requireNumericTenantId();
    await http.post(`/api/v1/workshop/cutting/sheets/${workOrderId}/start`, payload, {
      params: { tenantId },
    });
  },

  async completeCuttingSheet(
    workOrderId: number,
    payload?: {
      usageReasonCode?: string;
      usageRemark?: string;
      overCutReasonCode?: string;
      overCutRemark?: string;
      shortCutReason?: string;
    },
  ): Promise<void> {
    const tenantId = requireNumericTenantId();
    await http.post(`/api/v1/workshop/cutting/sheets/${workOrderId}/complete`, payload, {
      params: { tenantId },
    });
  },

  async recordCuttingSheetBed(
    workOrderId: number,
    payload: {
      bedNumber: string;
      cutterId?: number;
      startedAt?: string;
      actualFabricQty?: number;
      cuttingPieceRate?: number;
      materialUsages?: Array<{
        calculationKey?: string;
        materialType?: string;
        applicableColors?: string[];
        warehouseId?: number;
        warehouseName?: string;
        materialId?: number;
        materialMinimumSpecificationId?: number;
        materialMinimumSpecificationLabel?: string;
        materialCode?: string;
        materialName?: string;
        materialUnit?: string;
        plannedQty?: number;
        actualQty?: number;
        substitutionReason?: string;
        usageVersion?: number;
      }>;
      fabricUsages?: Array<{
        calculationKey?: string;
        materialType?: string;
        applicableColors?: string[];
        warehouseId?: number;
        warehouseName?: string;
        materialId?: number;
        materialMinimumSpecificationId?: number;
        sourceInventoryBalanceId?: number;
        materialMinimumSpecificationLabel?: string;
        materialCode?: string;
        materialName?: string;
        materialUnit?: string;
        plannedQty?: number;
        actualQty?: number;
        substitutionReason?: string;
        usageVersion?: number;
      }>;
      items: Array<{ color: string; size: string; quantity: number }>;
    },
  ): Promise<void> {
    const tenantId = requireNumericTenantId();
    const normalizeUsage = (
      usage: {
        calculationKey?: string;
        materialType?: string;
        applicableColors?: string[];
        warehouseId?: number;
        warehouseName?: string;
        materialId?: number;
        materialMinimumSpecificationId?: number;
        sourceInventoryBalanceId?: number;
        materialMinimumSpecificationLabel?: string;
        materialCode?: string;
        materialName?: string;
        materialUnit?: string;
        plannedQty?: number;
        actualQty?: number;
        substitutionReason?: string;
        usageVersion?: number;
      },
    ) => ({
      ...usage,
      actualFabricQty: usage.actualQty,
    });
    await http.post(`/api/v1/workshop/cutting/sheets/${workOrderId}/beds`, {
      ...payload,
      requestId: createUuid(),
      materialUsages: payload.materialUsages?.map(normalizeUsage),
      fabricUsages: payload.fabricUsages?.map(normalizeUsage),
    }, {
      params: { tenantId },
      suppressGlobalValidationError: true,
    } as RequestConfigWithDataflow);
  },

  async calculateCuttingSheetBedMaterials(
    workOrderId: number,
    items: Array<{ color: string; size: string; quantity: number }>,
  ): Promise<CuttingSheetMaterialCalculationResult> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.post<{
      materials?: Array<Partial<CuttingSheetMaterialCalculation> & { plannedQty?: number | string }>;
      unconfiguredItems?: Array<{ color?: string; size?: string }>;
    }>(`/api/v1/workshop/cutting/sheets/${workOrderId}/beds/materials/calculate`, { items }, {
      params: { tenantId },
    });
    const materials = (data.materials ?? []).map((item) => ({
      calculationKey: item.calculationKey ?? '',
      materialType: item.materialType ?? 'FABRIC',
      applicableColors: item.applicableColors ?? [],
      materialId: Number(item.materialId ?? 0),
      materialMinimumSpecificationId: Number.isFinite(Number(item.materialMinimumSpecificationId))
        ? Number(item.materialMinimumSpecificationId)
        : undefined,
      materialMinimumSpecificationLabel: item.materialMinimumSpecificationLabel,
      materialCode: item.materialCode,
      materialName: item.materialName,
      imageUrl: item.imageUrl,
      materialUnit: item.materialUnit,
      plannedQty: Number(item.plannedQty ?? 0),
      stockOptions: (item.stockOptions ?? []).map((option) => ({
        sourceInventoryBalanceId: Number.isFinite(Number(option.sourceInventoryBalanceId))
          ? Number(option.sourceInventoryBalanceId)
          : undefined,
        warehouseId: Number(option.warehouseId ?? 0),
        warehouseName: option.warehouseName ?? '',
        materialMinimumSpecificationId: Number.isFinite(Number(option.materialMinimumSpecificationId))
          ? Number(option.materialMinimumSpecificationId)
          : undefined,
        materialMinimumSpecificationLabel: option.materialMinimumSpecificationLabel,
        materialMinimumSpecificationColor: option.materialMinimumSpecificationColor,
        availableQty: Number(option.availableQty ?? 0),
      })),
    }));
    return {
      materials,
      unconfiguredItems: (data.unconfiguredItems ?? []).map((item) => ({
        color: item.color?.trim() || '-',
        size: item.size?.trim() || '-',
      })),
    };
  },

  async updateCuttingSheetBedMaterialUsage(
    workOrderId: number,
    payload: {
      bedId: string;
      materialUsages: Array<{
        calculationKey?: string;
        materialType?: string;
        applicableColors?: string[];
        warehouseId?: number;
        materialId?: number;
        materialMinimumSpecificationId?: number;
        sourceInventoryBalanceId?: number;
        materialUnit?: string;
        plannedQty?: number;
        actualQty: number;
        substitutionReason?: string;
        usageVersion?: number;
      }>;
    },
  ): Promise<void> {
    const tenantId = requireNumericTenantId();
    await http.post(`/api/v1/workshop/cutting/sheets/${workOrderId}/beds/material-usage/update`, {
      requestId: createUuid(),
      bedId: payload.bedId,
      materialUsages: payload.materialUsages.map((usage) => ({
        ...usage,
        plannedFabricQty: usage.plannedQty,
        actualFabricQty: usage.actualQty,
      })),
    }, {
      params: { tenantId },
    });
  },

  async updateCuttingSheetBed(
    workOrderId: number,
    payload: {
      bedId: string;
      bedNumber: string;
      cutterId?: number;
      shortCutReason?: string;
      cuttingPieceRate: number;
      materialUsages: Array<{
        calculationKey?: string;
        materialType?: string;
        applicableColors?: string[];
        warehouseId?: number;
        materialId?: number;
        materialMinimumSpecificationId?: number;
        sourceInventoryBalanceId?: number;
        materialUnit?: string;
        plannedQty?: number;
        actualQty: number;
        substitutionReason?: string;
        usageVersion?: number;
      }>;
      items: Array<{ color: string; size: string; quantity: number }>;
    },
  ): Promise<void> {
    const tenantId = requireNumericTenantId();
    await http.post(`/api/v1/workshop/cutting/sheets/${workOrderId}/beds/update`, {
      ...payload,
      requestId: createUuid(),
      materialUsages: payload.materialUsages.map((usage) => ({
        ...usage,
        plannedFabricQty: usage.plannedQty,
        actualFabricQty: usage.actualQty,
      })),
    }, {
      params: { tenantId },
      suppressGlobalError: true,
    } as RequestConfigWithDataflow);
  },

  async updateCuttingSheetStartTime(
    workOrderId: number,
    startedAt: string,
  ): Promise<void> {
    const tenantId = requireNumericTenantId();
    await http.post(`/api/v1/workshop/cutting/sheets/${workOrderId}/start-time/update`, {
      startedAt,
    }, {
      params: { tenantId },
    });
  },

  async deleteCuttingSheetBed(
    workOrderId: number,
    payload: {
      bedId: string;
    },
  ): Promise<void> {
    const tenantId = requireNumericTenantId();
    await http.post(`/api/v1/workshop/cutting/sheets/${workOrderId}/beds/delete`, {
      ...payload,
      requestId: createUuid(),
    }, {
      params: { tenantId },
      suppressGlobalError: true,
    } as RequestConfigWithDataflow);
  },

  async getCuttingReport(params?: CuttingReportQueryParams): Promise<CuttingReportDataset> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get('/api/v1/workshop/cutting/report', {
      params: {
        tenantId,
        orderKeyword: normalizeKeyword(params?.orderKeyword),
        styleKeyword: normalizeKeyword(params?.styleKeyword),
        cutterKeyword: normalizeKeyword(params?.cutterKeyword),
        remarkKeyword: normalizeKeyword(params?.remarkKeyword),
        startDate: params?.startDate,
        endDate: params?.endDate,
        page: toBackendPage(params?.page),
        size: params?.pageSize ?? 10,
      },
      skipPageNormalization: true,
    });
    return adaptCuttingReport(data);
  },

  async getWorkshopProgress(params?: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    includeCompleted?: boolean;
    includeSummary?: boolean;
  }): Promise<WorkshopProgressDataset> {
    const tenantId = requireNumericTenantId();
    const page = params?.page ?? 1;
    const pageSize = params?.pageSize ?? 10;
    const keyword = params?.keyword?.trim();
    const includeCompleted = params?.includeCompleted ?? false;
    const includeSummary = params?.includeSummary ?? true;
    const { data } = await http.get<WorkshopProgressPayload>('/api/v1/workshop/dashboard', {
      params: {
        tenantId,
        page,
        size: pageSize,
        keyword: keyword || undefined,
        includeCompleted: includeCompleted || undefined,
      },
    });
    let summaryPayload: WorkshopProgressDataset['summary'] | undefined;
    if (includeSummary) {
      const { data: summary } = await http.get<WorkshopProgressDataset['summary']>(
        '/api/v1/workshop/dashboard/summary',
        {
          params: {
            tenantId,
            keyword: keyword || undefined,
            includeCompleted: includeCompleted || undefined,
          },
        },
      );
      summaryPayload = summary;
    }
    const mergedPayload: WorkshopProgressPayload = summaryPayload
      ? { ...data, summary: summaryPayload }
      : data;
    return adaptWorkshopProgress(mergedPayload, page, pageSize);
  },

  async getSalaryMeta(): Promise<SalaryMeta> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get('/api/v1/workshop/payroll/overview/meta', {
      params: { tenantId },
    });
    return {
      departmentOptions: data.departments ?? [],
      defaultRange: { start: data.defaultStart, end: data.defaultEnd },
    } as SalaryMeta;
  },

  async getSalaryList(params: SalaryListParams): Promise<SalaryListResponse> {
    const tenantId = requireNumericTenantId();
    const { startDate, endDate, page, pageSize, department, keyword } = params;
    const normalizedPage = toBackendPage(page);
    const { data } = await http.get<SalaryListApiResponse>('/api/v1/workshop/payroll/overview/employees', {
      params: {
        tenantId,
        startDate,
        endDate,
        department,
        keyword,
        page: normalizedPage,
        size: pageSize,
      },
      skipPageNormalization: true,
    });
    const records: SalaryEmployeeRecord[] = (data.list ?? []).map((item) => ({
      id: String(item.id),
      name: item.name,
      department: item.department ?? '计件工序',
      settledAmount: Number(item.settledAmount),
      unsettledAmount: Number(item.unsettledAmount),
      otherAmount: Number(item.otherAmount),
      totalAmount: Number(item.totalAmount),
      lastSettlementDate: item.lastSettlementDate,
    }));
    return {
      list: records,
      total: data.total ?? 0,
      summary: {
        settledAmount: Number(data.summary?.settledAmount ?? 0),
        unsettledAmount: Number(data.summary?.unsettledAmount ?? 0),
        otherAmount: Number(data.summary?.otherAmount ?? 0),
        totalAmount: Number(data.summary?.totalAmount ?? 0),
        settledCount: Number(data.summary?.settledCount ?? 0),
        unsettledCount: Number(data.summary?.unsettledCount ?? 0),
      },
    };
  },

  async getSalaryTickets(params: SalaryTicketListParams): Promise<SalaryTicketListResponse> {
    const tenantId = requireNumericTenantId();
    const { employeeId, startDate, endDate, page, pageSize, status, keyword } = params;
    const normalizedStatus = !status || status === 'all' ? undefined : status;
    const { data } = await http.get<SalaryTicketApiResponse>(
      `/api/v1/workshop/payroll/overview/employees/${employeeId}/tickets`,
      {
        params: {
          tenantId,
          startDate,
          endDate,
          status: normalizedStatus,
          keyword: keyword?.trim() || undefined,
          page: toBackendPage(page),
          size: pageSize,
        },
        skipPageNormalization: true,
      },
    );
    const list = (data.list ?? []).map(adaptSalaryTicketRecord);
    const summary: SalaryTicketSummary = {
      totalQuantity: Number(data.summary?.totalQuantity ?? 0),
      settledAmount: Number(data.summary?.settledAmount ?? 0),
      unsettledAmount: Number(data.summary?.unsettledAmount ?? 0),
      totalAmount: Number(data.summary?.totalAmount ?? 0),
    };
    return {
      list,
      total: data.total ?? 0,
      page: fromBackendPage(data.page),
      pageSize: data.size ?? pageSize,
      summary,
    };
  },

  async getPayrollScanStatistics(
    params: SalaryScanStatisticsParams,
  ): Promise<SalaryScanStatistics> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get<SalaryScanStatisticsPayload>(
      '/api/v1/workshop/payroll/overview/scan-statistics',
      {
        params: {
          tenantId,
          startDate: params.startDate,
          endDate: params.endDate,
          department: params.department?.trim() || undefined,
          keyword: params.keyword?.trim() || undefined,
        },
      },
    );
    return adaptSalaryScanStatistics(data ?? {});
  },

  async getPayrollTicketDetails(
    params: SalaryTicketDetailParams,
  ): Promise<SalaryTicketDetailResponse> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get<SalaryTicketDetailApiResponse>(
      '/api/v1/workshop/payroll/overview/tickets/detail',
      {
        params: {
          tenantId,
          startDate: params.startDate,
          endDate: params.endDate,
          department: params.department?.trim() || undefined,
          keyword: params.keyword?.trim() || undefined,
          page: toBackendPage(params.page),
          size: params.pageSize,
        },
        skipPageNormalization: true,
      },
    );
    const list = (data.list ?? []).map(adaptSalaryTicketDetailRecord);
    return {
      list,
      total: data.total ?? 0,
      page: fromBackendPage(data.page),
      pageSize: data.size ?? params.pageSize,
    };
  },

  async settlePayroll(payload: SalarySettlePayload): Promise<void> {
    const tenantId = requireNumericTenantId();
    await http.post('/api/v1/workshop/payroll/overview/settle', payload, {
      params: { tenantId },
    });
  },

  async batchAdjustSalary(payload: SalaryBatchAdjustPayload): Promise<void> {
    const tenantId = requireNumericTenantId();
    await http.post('/api/v1/workshop/payroll/overview/adjustments', payload, {
      params: { tenantId },
    });
  },

  async sendPayslips(payload: SalaryPayslipSendPayload): Promise<SalaryPayslipSendResult> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.post('/api/v1/workshop/payroll/overview/payslips/send', payload, {
      params: { tenantId },
    });
    const records: SalaryPayslipRecord[] = (data.records ?? []).map((item: SalaryPayslipApiRecord) => ({
      employeeId: String(item.employeeId),
      employeeName: item.employeeName,
      settledAmount: Number(item.settledAmount ?? 0),
      unsettledAmount: Number(item.unsettledAmount ?? 0),
      adjustmentAmount: Number(item.adjustmentAmount ?? 0),
      totalAmount: Number(item.totalAmount ?? 0),
    }));
    return {
      sentCount: Number(data.sentCount ?? records.length),
      records,
    };
  },

  async getPayslipLogs(
    params: SalaryPayslipLogListParams,
  ): Promise<SalaryPayslipLogResponse> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get<SalaryPayslipLogApiResponse>(
      '/api/v1/workshop/payroll/overview/payslips',
      {
        params: {
          tenantId,
          startDate: params.startDate,
          endDate: params.endDate,
          status: params.status && params.status !== 'all' ? params.status : undefined,
          keyword: params.keyword?.trim() || undefined,
          page: toBackendPage(params.page),
          size: params.pageSize,
        },
      },
    );
    const list: SalaryPayslipLogRecord[] = (data.list ?? []).map((item: SalaryPayslipLogApiRecord) => ({
      id: String(item.id ?? ''),
      employeeId: String(item.employeeId ?? ''),
      employeeName: item.employeeName ?? '-',
      startDate: item.startDate ?? '',
      endDate: item.endDate ?? '',
      settledAmount: Number(item.settledAmount ?? 0),
      unsettledAmount: Number(item.unsettledAmount ?? 0),
      adjustmentAmount: Number(item.adjustmentAmount ?? 0),
      totalAmount: Number(item.totalAmount ?? 0),
      status: (item.status ?? 'SENT') as SalaryPayslipLogRecord['status'],
      message: item.message ?? undefined,
      requestedBy: item.requestedBy ? String(item.requestedBy) : undefined,
      requestedByName: item.requestedByName ?? undefined,
      sentAt: item.sentAt ?? undefined,
    }));
    return {
      list,
      total: data.total ?? 0,
      page: fromBackendPage(data.page),
      pageSize: data.size ?? params.pageSize,
    };
  },

  async getQualityList(params: QualityControlListParams): Promise<QualityControlListResponse> {
    const tenantId = requireNumericTenantId();
    const { page, pageSize, startDate, endDate, keyword, inspectorId, status, workOrderId } = params;
    const normalizedPage = toBackendPage(page);
    const normalizedWorkOrderId = workOrderId ? Number(workOrderId) : undefined;
    const normalizedInspectorId = inspectorId ? Number(inspectorId) : undefined;
    const normalizedStatus = status && status !== 'all' ? status : undefined;
    const { data } = await http.get('/api/v1/quality-inspections', {
      params: {
        tenantId,
        startDate,
        endDate,
        keyword,
        status: normalizedStatus,
        workOrderId: Number.isFinite(normalizedWorkOrderId) ? normalizedWorkOrderId : undefined,
        inspectorId: Number.isFinite(normalizedInspectorId) ? normalizedInspectorId : undefined,
        page: normalizedPage,
        size: pageSize,
      },
    });
    return {
      list: (data.list ?? []).map(adaptQualityRecord),
      total: data.total ?? 0,
      page: fromBackendPage(data.page),
      pageSize: data.size ?? pageSize,
      summary: data.summary ?? { inspectedQty: 0, passedQty: 0, failedQty: 0, reworkQty: 0 },
    };
  },

  async getQualityMeta(): Promise<QualityControlMeta> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get<{
      statusOptions?: QualityStatusOptionResponse[];
      inspectorOptions?: QualityInspectorOptionResponse[];
      defaultStatus?: QualityControlMeta['defaultStatus'];
    }>('/api/v1/quality-inspections/meta', {
      params: { tenantId },
    });
    const statusOptions = (data.statusOptions ?? []).map((option) => ({
      label: option.label,
      value: option.value,
    }));
    const inspectorOptions = (data.inspectorOptions ?? []).map((option) => ({
      label: option.name,
      value: option.id ? String(option.id) : '',
    }));
    return {
      statusOptions,
      inspectorOptions,
      defaultStatus: data.defaultStatus ?? 'all',
    } as QualityControlMeta;
  },

  async getOrderProgress(params: OrderProgressDetailsListParams): Promise<OrderProgressDetailsListResponse> {
    const tenantId = requireNumericTenantId();
    const { page, pageSize, orderDateStart, orderDateEnd, keyword } = params;
    const { data } = await http.get('/api/v1/workshop/reports/order-progress', {
      params: {
        tenantId,
        startDate: orderDateStart,
        endDate: orderDateEnd,
        keyword: normalizeKeyword(keyword),
        page: toBackendPage(page),
        size: pageSize,
      },
    });
    return { list: data.list ?? [], total: data.total ?? 0 };
  },

  async exportOrderProgress(
    params: Pick<OrderProgressDetailsListParams, 'orderDateStart' | 'orderDateEnd' | 'keyword'> & { maxRows?: number },
  ): Promise<{ fileUrl: string }> {
    const tenantId = requireNumericTenantId();
    const response = await http.post<{ fileUrl: string }>(
      '/api/v1/workshop/reports/order-progress/export',
      {
        startDate: params.orderDateStart,
        endDate: params.orderDateEnd,
        keyword: normalizeKeyword(params.keyword),
        maxRows: params.maxRows,
      },
      { params: { tenantId } },
    );
    return response.data;
  },

  async getTicketLots(params: OrderTicketLotListParams): Promise<OrderTicketLotListResponse> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get('/api/v1/workshop/reports/ticket-lots', {
      params: {
        tenantId,
        keyword: params.keyword,
        page: toBackendPage(params.page),
        size: params.pageSize,
      },
      skipPageNormalization: true,
    });
    return { list: data.list ?? [], total: data.total ?? 0 };
  },

  async getTicketRecords(params: OrderTicketRecordListParams): Promise<OrderTicketRecordListResponse> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get('/api/v1/workshop/reports/ticket-records', {
      params: { tenantId, lotId: params.lotId },
    });
    return {
      list: data.list ?? [],
      total: data.total ?? 0,
      summary: data.summary ?? { quantity: 0, amount: 0 },
    };
  },

  async getProcessComparison(params: ProcessProductionListParams): Promise<ProcessProductionListResponse> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get('/api/v1/workshop/reports/process-comparison', {
      params: {
        tenantId,
        startDate: params.startDate,
        endDate: params.endDate,
        keyword: params.keyword,
        page: toBackendPage(params.page),
        size: params.pageSize,
      },
      skipPageNormalization: true,
    });
    return {
      list: data.list ?? [],
      total: data.total ?? 0,
      inventoryQuantity: data.inventoryQuantity ?? 0,
    };
  },

  async getSequentialProcesses(
    params: SequentialProcessListParams,
  ): Promise<SequentialProcessListResponse> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get('/api/v1/workshop/reports/sequential-processes', {
      params: {
        tenantId,
        startDate: params.startDate,
        endDate: params.endDate,
        keyword: params.keyword,
        status: params.status,
        page: toBackendPage(params.page),
        size: params.pageSize,
      },
    });
    return {
      list: data.list ?? [],
      total: data.total ?? 0,
    };
  },

  async exportSequentialProcesses(
    params: SequentialProcessExportParams,
  ): Promise<{ fileUrl: string }> {
    const tenantId = requireNumericTenantId();
    const response = await http.post<{ fileUrl: string }>(
      '/api/v1/workshop/reports/sequential-processes/export',
      {
        keyword: normalizeKeyword(params.keyword),
        startDate: params.startDate,
        endDate: params.endDate,
        status: params.status,
      },
      { params: { tenantId } },
    );
    return response.data;
  },

  async getReportDownloads(
    params: ReportDownloadListParams,
  ): Promise<ReportDownloadListResponse> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get('/api/v1/workshop/reports/downloads', {
      params: {
        tenantId,
        reportType: params.reportType && params.reportType !== 'ALL' ? params.reportType : undefined,
        status: params.status && params.status !== 'all' ? params.status : undefined,
        keyword: params.keyword?.trim() || undefined,
        startDate: params.startDate,
        endDate: params.endDate,
        page: toBackendPage(params.page),
        size: params.pageSize,
      },
      skipPageNormalization: true,
    });
    const list: ReportDownloadRecord[] = (data.list ?? []).map((item: Record<string, unknown>) => ({
      id: item.id != null ? String(item.id) : '',
      reportType: (item.reportType ?? 'ORDER_PROGRESS') as ReportDownloadRecord['reportType'],
      status: (item.status ?? 'COMPLETED') as ReportDownloadRecord['status'],
      fileUrl:
        typeof item.fileUrl === 'string' ? normalizeExportDownloadUrl(item.fileUrl) : undefined,
      filters: typeof item.filters === 'string' ? item.filters : undefined,
      message: typeof item.message === 'string' ? item.message : undefined,
      requestedBy: item.requestedBy != null ? String(item.requestedBy) : undefined,
      requestedByName: typeof item.requestedByName === 'string' ? item.requestedByName : undefined,
      requestedAt: typeof item.requestedAt === 'string' ? item.requestedAt : undefined,
    }));
    return {
      list,
      total: data.total ?? 0,
      page: fromBackendPage(data.page),
      pageSize: data.size ?? params.pageSize,
    };
  },

  async exportCuttingReport(
    params: CuttingReportExportParams,
  ): Promise<{ fileUrl: string }> {
    const tenantId = requireNumericTenantId();
    const response = await http.post<{ fileUrl: string }>(
      '/api/v1/workshop/cutting/report/export',
      params,
      { params: { tenantId } },
    );
    return response.data;
  },

  async exportQualityInspections(
    params: QualityInspectionExportParams,
  ): Promise<{ fileUrl: string }> {
    const tenantId = requireNumericTenantId();
    const normalizedStatus = params.status && params.status !== 'all' ? params.status : undefined;
    const normalizedWorkOrderId = params.workOrderId ? Number(params.workOrderId) : undefined;
    const response = await http.post<{ fileUrl: string }>(
      '/api/v1/quality-inspections/export',
      {
        keyword: params.keyword,
        inspectorId: params.inspectorId ? Number(params.inspectorId) : undefined,
        workOrderId: Number.isFinite(normalizedWorkOrderId) ? normalizedWorkOrderId : undefined,
        status: normalizedStatus,
        startDate: params.startDate,
        endDate: params.endDate,
      },
      { params: { tenantId } },
    );
    return response.data;
  },

  async createQualityInspection(payload: QualityControlCreatePayload): Promise<void> {
    const tenantId = requireNumericTenantId();
    await http.post(
      '/api/v1/quality-inspections',
      {
        workOrderId: Number(payload.workOrderId),
        inspectorId: Number(payload.inspectorId),
        qcDate: payload.qcDate,
        inspectedQty: payload.inspectedQty,
        passedQty: payload.passedQty,
        failedQty: payload.failedQty,
        defectReason: payload.defectReason,
        disposition: payload.disposition?.toUpperCase(),
      },
      { params: { tenantId } },
    );
  },

  async getQualityDetail(inspectionId: string): Promise<QualityControlRecord> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get(`/api/v1/quality-inspections/${inspectionId}`, {
      params: { tenantId },
    });
    return adaptQualityRecord(data);
  },

  async resolveQualityException(
    inspectionId: string,
    payload: QualityExceptionResolvePayload,
  ): Promise<QualityControlRecord> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.post(
      `/api/v1/quality-inspections/${inspectionId}/resolve`,
      { note: payload.note },
      { params: { tenantId } },
    );
    return adaptQualityRecord(data);
  },

  async getQualityExceptionLogs(inspectionId: string): Promise<QualityExceptionLog[]> {
    const tenantId = requireNumericTenantId();
    const { data } = await http.get(`/api/v1/quality-inspections/${inspectionId}/logs`, {
      params: { tenantId },
    });
    const list = Array.isArray(data) ? data : [];
    return list.map((item: QualityExceptionLogPayload) => adaptQualityExceptionLog(item));
  },

  async exportTicketRecords(
    params: TicketRecordExportParams,
  ): Promise<{ fileUrl: string }> {
    const tenantId = requireNumericTenantId();
    const response = await http.post<{ fileUrl: string }>(
      '/api/v1/workshop/reports/ticket-records/export',
      {
        lotId: Number(params.lotId),
        keyword: params.keyword,
      },
      { params: { tenantId } },
    );
    return response.data;
  },
};
