export type OutsourcingTaskStatus = '待发出' | '已发出' | '已接收' | '已完成' | '已结算' | '已取消';

export interface OutsourcingManagementListItem {
  id: string;
  status: OutsourcingTaskStatus;
  outgoingNo: string;
  orderNo: string;
  styleNo: string;
  styleName: string;
  unit?: string;
  styleImage?: string;
  processorId: string;
  processorName: string;
  processStep: string;
  dispatchedQty: number;
  receivedQty: number;
  attritionRate: number;
  unitPrice: number;
  totalCost: number;
  dispatchDate: string;
  expectedCompletionDate?: string | null;
}

export interface OutsourcingManagementProcessorOption {
  id: string;
  name: string;
}

export interface OutsourcingManagementMeta {
  processors: OutsourcingManagementProcessorOption[];
}

export interface OutsourcingManagementListParams {
  page: number;
  pageSize: number;
  orderNo?: string;
  styleKeyword?: string;
  processorId?: string;
  dispatchDateStart?: string;
  dispatchDateEnd?: string;
  statusKey?: string;
  selectedOrderIds?: string[];
}

export interface OutsourcingManagementListResponse {
  list: OutsourcingManagementListItem[];
  total: number;
  summary?: {
    totalOrders: number;
    inProgressOrders: number;
    completedOrders: number;
    dispatchedQty: number;
    goodReceivedQty: number;
  };
}

export interface OutsourcingReceivePayload {
  orderId: string;
  receivedQty: number;
  defectQty?: number;
  reworkQty?: number;
  receivedAt: string;
  remark?: string;
  clientRequestId: string;
  items: OutsourcingReceiveItemPayload[];
}

export interface OutsourcingReceiveItemPayload {
  outsourcingDispatchItemId?: string;
  productionOrderLineId?: string;
  goodQty: number;
  defectQty: number;
  reworkQty: number;
}

export interface OutsourcingReceiptPlanItem {
  outsourcingDispatchItemId?: string;
  productionOrderLineId?: string;
  styleVariantId?: string;
  color: string;
  size: string;
  plannedQty: number;
  receivedQty: number;
  pendingQty: number;
}

export interface OutsourcingReceiptPlan {
  orderId: string;
  orderNo: string;
  dispatchQty: number;
  receivedQty: number;
  pendingQty: number;
  items: OutsourcingReceiptPlanItem[];
}

export interface OutsourcingOrderDetail {
  id: string;
  status: OutsourcingTaskStatus;
  outgoingNo: string;
  orderNo: string;
  styleNo: string;
  styleName: string;
  unit?: string;
  processorName: string;
  processStep: string;
  dispatchQty: number;
  receivedQty: number;
  goodReceivedQty: number;
  progressPercent: number;
  attritionRate: number;
  unitPrice: number;
  totalCost: number;
  dispatchDate?: string;
  expectedCompletionDate?: string;
  createdAt?: string;
  updatedAt?: string;
  workOrder?: OutsourcingWorkOrderSummary;
  productionOrder?: OutsourcingProductionOrderSummary;
  productionOrderItems: OutsourcingOrderSpecItem[];
  receipts: OutsourcingOrderReceipt[];
  materialRequests: OutsourcingMaterialRequestRecord[];
}

export interface OutsourcingWorkOrderSummary {
  id: string;
  plannedQty: number;
  completedQty: number;
  status?: string;
  remark?: string;
}

export interface OutsourcingProductionOrderSummary {
  id: string;
  orderNo: string;
  totalQuantity: number;
  completedQuantity: number;
  expectedDelivery?: string;
}

export interface OutsourcingOrderSpecItem {
  outsourcingDispatchItemId?: string;
  productionOrderLineId?: string;
  color: string;
  size: string;
  plannedQty: number;
  receivedQty: number;
  pendingQty?: number;
  quantity?: number;
  goodQty?: number;
  defectQty?: number;
  reworkQty?: number;
}

export interface OutsourcingOrderReceipt {
  id: string;
  receivedQty: number;
  defectQty: number;
  reworkQty: number;
  goodQty: number;
  receivedAt?: string;
  remark?: string;
  breakdownAvailability: 'COMPLETE' | 'GOOD_ONLY' | 'UNAVAILABLE';
  items: OutsourcingOrderSpecItem[];
}

export interface OutsourcingMaterialRequestRecord {
  id: string;
  materialId?: string;
  requestQuantity: number;
  requestedAt?: string;
  remark?: string;
}
