import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { ColumnsType } from 'antd/es/table';
import type { RcFile } from 'antd/es/upload';
import {
  App as AntdApp,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Progress,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  AppstoreOutlined,
  DeleteOutlined,
  ExportOutlined,
  DownloadOutlined,
  EditOutlined,
  ImportOutlined,
  PlusOutlined,
  ReloadOutlined,
  SettingOutlined,
  TableOutlined,
} from '@ant-design/icons';
import type { CheckboxChangeEvent } from 'antd/es/checkbox';
import type {
  FactoryOrderItem,
  FactoryOrderMetric,
  FactoryOrderProgress,
  FactoryOrderStatusSummary,
  FactoryOrderTableRow,
} from '../types';
import {
  factoryOrdersApi,
  type FactoryOrdersQuery,
  type FactoryOrderCostDetail,
  type FactoryOrderMaterialDetail,
  type FactoryOrderProgressNode,
} from '../api/factory-orders';
import { finishedGoodsReceivedService } from '../api/finished-goods';
import materialApi from '../api/material';
import { outsourcingManagementApi } from '../api/outsourcing-management';
import { pieceworkService } from '../api/piecework';
import { stylesApi } from '../api/styles';
import styleBomApi from '../api/style-bom';
import { styleDetailApi } from '../api/style-detail';
import { partnersApi } from '../api/partners';
import sampleOrderApi from '../api/sample-order';
import { SampleStatus as SampleStatusEnum } from '../types/sample';
import type { FinishedGoodsReceivedRecord } from '../types/finished-goods-received';
import dayjs from 'dayjs';
import { SearchField } from '../components/page';
import StockingPurchaseCreateModal, {
  type StockingPurchaseInitialDraft,
} from '../components/procurement/StockingPurchaseCreateModal';
import '../styles/factory-orders.css';
import { sortColorValues, sortSizeValues, sortSpecRows } from '../utils/spec';
import CreateOrderModal from './factory-orders/CreateOrderModal';
import ImportOrdersModal from './factory-orders/ImportOrdersModal';
import CostDetailModal from './factory-orders/CostDetailModal';
import MaterialDetailModal from './factory-orders/MaterialDetailModal';
import PrintPreviewModal from './factory-orders/PrintPreviewModal';
import FactoryOrderCardList from './factory-orders/CardList';
import OrderFiltersPanel, { type OrderFilters } from './factory-orders/OrderFilters';
import AllocationCreateModal from './factory-orders/AllocationCreateModal';
import ProgressActionModal from './factory-orders/ProgressActionModal';
import { buildFriendlyErrorFromUnknown } from '../utils/http-error';
import type {
  AllocationHistoryRow,
  AllocationQuantityMatrix,
  CreateQuantityMatrix,
  CreateStyleMaterial,
  CuttingSheetTarget,
  ImportModalState,
  ImportRecord,
  InOutDataState,
  InOutSummaryRow,
  OrderActionSnapshot,
  OverallStatus,
  PendingSampleProduceContext,
  ProgressActionModalState,
  ProgressNodeQuantitySnapshot,
  ProgressStatsState,
  SelectOption,
  ViewMode,
} from './factory-orders/types';
import {
  CUTTING_SHEET_START_SOURCE,
  DEFAULT_FACTORY_ORDER_SORT,
  VIEW_MODE_STORAGE_KEY,
  buildCreateMatrix,
  formatProgressPercent,
  getMaterialStatusLabel,
  getMaterialTagColor,
  getOverallStatusMeta,
  materialStatusOptions,
  normalizeProgressLabel,
  normalizeQtyValue,
  normalizeTagValues,
  overallStatusOptions,
  parseProgressNodePayload,
  progressNodeCodeMap,
  resolveOverallStatusParam,
  sortOptions,
  statusQueryMap,
  statusTabDefaults,
} from './factory-orders/utils';

const { Text } = Typography;

const FactoryOrders = () => {
  const { message: exportMessage } = AntdApp.useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const keywordParam = searchParams.get('keyword')?.trim() ?? '';
  const statusParam = searchParams.get('status');
  const initialKeyword = keywordParam;
  const initialStatus = resolveOverallStatusParam(statusParam, keywordParam);
  const [metrics, setMetrics] = useState<FactoryOrderMetric[]>([]);
  const [statusTabs, setStatusTabs] = useState<FactoryOrderStatusSummary[]>([]);
  const [cardOrders, setCardOrders] = useState<FactoryOrderItem[]>([]);
  const [cardTotal, setCardTotal] = useState(0);
  const [cardPage, setCardPage] = useState(1);
  const [cardPageSize, setCardPageSize] = useState(10);
  const [tableOrders, setTableOrders] = useState<FactoryOrderTableRow[]>([]);
  const [tableTotal, setTableTotal] = useState(0);
  const [tablePage, setTablePage] = useState(1);
  const [tablePageSize, setTablePageSize] = useState(10);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [loadingCards, setLoadingCards] = useState(false);
  const [loadingTable, setLoadingTable] = useState(false);
  const [searchValue, setSearchValue] = useState(initialKeyword);
  const [appliedKeyword, setAppliedKeyword] = useState(initialKeyword);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [activeStatus, setActiveStatus] = useState<OverallStatus>(initialStatus);
  const [sortKey, setSortKey] = useState(DEFAULT_FACTORY_ORDER_SORT);
  const [orderFilters, setOrderFilters] = useState<OrderFilters>({});
  const statusFromFilter = orderFilters.orderStatus
    ? statusQueryMap.completed.includes(orderFilters.orderStatus) ? 'completed' : 'unfinished'
    : undefined;
  const displayedStatus = statusFromFilter ?? activeStatus;
  const hasFilters = Boolean(appliedKeyword) || Object.values(orderFilters).some((value) => value != null && value !== '');
  const orderQuery = useMemo<FactoryOrdersQuery>(() => {
    const { orderStatus, materialStatus, startDelivery, endDelivery, ...criteria } = orderFilters;
    return {
      status: orderStatus ? [orderStatus] : statusQueryMap[activeStatus],
      keyword: appliedKeyword,
      sort: sortKey,
      criteria,
      materialStatus,
      startDelivery,
      endDelivery,
    };
  }, [activeStatus, appliedKeyword, orderFilters, sortKey]);
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    if (typeof window !== 'undefined') {
      const stored = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (stored === 'card' || stored === 'table') {
        return stored;
      }
    }
    return 'card';
  });
  const [reloadFlag, setReloadFlag] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [importModal, setImportModal] = useState<ImportModalState>({ open: false, records: [], fileList: [], uploading: false });
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [statusForm] = Form.useForm();
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [createForm] = Form.useForm();
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editingOrderCode, setEditingOrderCode] = useState<string | null>(null);
  const [createOptionsLoading, setCreateOptionsLoading] = useState(false);
  const [styleSearchLoading, setStyleSearchLoading] = useState(false);
  const [styleOptions, setStyleOptions] = useState<SelectOption[]>([]);
  const [factoryOptions, setFactoryOptions] = useState<SelectOption[]>([]);
  const [merchandiserOptions, setMerchandiserOptions] = useState<SelectOption[]>([]);
  const [createColors, setCreateColors] = useState<string[]>([]);
  const [createSizes, setCreateSizes] = useState<string[]>([]);
  const [createMatrix, setCreateMatrix] = useState<CreateQuantityMatrix>({});
  const [createMatrixSeedStyleId, setCreateMatrixSeedStyleId] = useState<number | null>(null);
  const [createStyleMaterials, setCreateStyleMaterials] = useState<CreateStyleMaterial[]>([]);
  const [pendingSampleProduceContext, setPendingSampleProduceContext] = useState<PendingSampleProduceContext | null>(null);
  const [costDetailRecord, setCostDetailRecord] = useState<OrderActionSnapshot | null>(null);
  const [costDetailLoading, setCostDetailLoading] = useState(false);
  const [costDetailData, setCostDetailData] = useState<FactoryOrderCostDetail | null>(null);
  const [materialDetailRecord, setMaterialDetailRecord] = useState<OrderActionSnapshot | null>(null);
  const [materialDetailLoading, setMaterialDetailLoading] = useState(false);
  const [materialDetailData, setMaterialDetailData] = useState<FactoryOrderMaterialDetail | null>(null);
  const [purchaseModal, setPurchaseModal] = useState<{
    open: boolean;
    materialType: 'fabric' | 'accessory';
    draft?: StockingPurchaseInitialDraft;
  }>({ open: false, materialType: 'fabric' });
  const [printPreviewRecord, setPrintPreviewRecord] = useState<OrderActionSnapshot | null>(null);
  const [progressActionModal, setProgressActionModal] = useState<ProgressActionModalState>({ open: false, submitting: false });
  const [progressStats, setProgressStats] = useState<ProgressStatsState>({
    loading: false,
    rows: [],
  });
  const [progressNodeQuantities, setProgressNodeQuantities] = useState<ProgressNodeQuantitySnapshot>({});
  const [canReopenCutting, setCanReopenCutting] = useState(false);
  const [reopenCuttingOpen, setReopenCuttingOpen] = useState(false);
  const [reopenCuttingSubmitting, setReopenCuttingSubmitting] = useState(false);
  const [reopenCuttingForm] = Form.useForm<{ reason: string }>();
  const [cuttingSheetTarget, setCuttingSheetTarget] = useState<CuttingSheetTarget | null>(null);
  const [allocationColors, setAllocationColors] = useState<string[]>([]);
  const [allocationSizes, setAllocationSizes] = useState<string[]>([]);
  const [allocationMatrix, setAllocationMatrix] = useState<AllocationQuantityMatrix>({});
  const [allocationHistoryRows, setAllocationHistoryRows] = useState<AllocationHistoryRow[]>([]);
  const [outsourceStatusByOrderId, setOutsourceStatusByOrderId] = useState<Record<string, string>>({});
  const [allocationCreateModalOpen, setAllocationCreateModalOpen] = useState(false);
  const [allocationCreateSubmitting, setAllocationCreateSubmitting] = useState(false);
  const [allocationCreateForm] = Form.useForm();
  const [sewingTimeEditRecord, setSewingTimeEditRecord] = useState<AllocationHistoryRow | null>(null);
  const [sewingTimeEditSubmitting, setSewingTimeEditSubmitting] = useState(false);
  const [sewingTimeEditForm] = Form.useForm();
  const [progressTabKey, setProgressTabKey] = useState<'stats' | 'allocation'>('stats');
  const [inOutTabKey, setInOutTabKey] = useState<'pending' | 'detail'>('pending');
  const [inOutData, setInOutData] = useState<InOutDataState>({ loading: false, summaryRows: [], detailRows: [] });
  const [progressActionForm] = Form.useForm();
  const selectedCreateStyleId = Form.useWatch('styleId', createForm);
  const styleSearchRequestRef = useRef(0);
  const styleSearchTimerRef = useRef<number | undefined>(undefined);

  const loadFactoryOptions = useCallback(async () => {
    const [factoryResp, subcontractorResp] = await Promise.all([
      partnersApi.list({ type: 'factory', page: 1, pageSize: 200 }),
      partnersApi.list({ type: 'subcontractor', page: 1, pageSize: 200 }),
    ]);
    const optionMap = new Map<number, SelectOption>();
    [...(factoryResp.list ?? []), ...(subcontractorResp.list ?? [])].forEach((item) => {
      const id = Number(item.id);
      if (!Number.isFinite(id)) {
        return;
      }
      optionMap.set(id, {
        value: id,
        label: item.name,
      });
    });
    return Array.from(optionMap.values()).sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'));
  }, []);

  const enrichStyleMaterialsWithImages = useCallback(async (materials: CreateStyleMaterial[]) => {
    if (!materials.length) {
      return materials;
    }
    const [fabricDataset, accessoryDataset] = await Promise.all([
      materialApi.list({ page: 1, pageSize: 500, materialType: 'fabric' }).catch(() => ({ list: [], total: 0 })),
      materialApi.list({ page: 1, pageSize: 500, materialType: 'accessory' }).catch(() => ({ list: [], total: 0 })),
    ]);
    const imageById = new Map<string, string>();
    [...fabricDataset.list, ...accessoryDataset.list].forEach((item) => {
      if (item.id && item.imageUrl) {
        imageById.set(String(item.id), item.imageUrl);
      }
    });
    return materials.map((item) => ({
      ...item,
      imageUrl: item.imageUrl || imageById.get(String(item.materialId)),
    }));
  }, []);

  const fetchSummary = useCallback(() => {
    let cancelled = false;
    const loadSummary = async () => {
      setLoadingSummary(true);
      try {
        const data = await factoryOrdersApi.getSummary();
        if (cancelled) {
          return;
        }
        setMetrics(data.metrics);
        setStatusTabs(data.statusTabs);
      } catch (err) {
        console.error('failed to fetch factory order summary', err);
        if (!cancelled) {
          message.error('获取工厂订单概览失败，请稍后重试');
        }
      } finally {
        if (!cancelled) {
          setLoadingSummary(false);
        }
      }
    };
    void loadSummary();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const cancel = fetchSummary();
    return cancel;
  }, [fetchSummary, reloadFlag]);

  useEffect(() => {
    let cancelled = false;
    const loadCards = async () => {
      setLoadingCards(true);
      try {
        const response = await factoryOrdersApi.getCards({
          ...orderQuery,
          page: cardPage,
          pageSize: cardPageSize,
        });
        if (cancelled) {
          return;
        }
        setCardOrders(response.list);
        setCardTotal(response.total);
      } catch (err) {
        console.error('failed to fetch factory order cards', err);
        if (!cancelled) {
          message.error('获取工厂订单卡片失败，请稍后重试');
        }
      } finally {
        if (!cancelled) {
          setLoadingCards(false);
        }
      }
    };
    void loadCards();
    return () => {
      cancelled = true;
    };
  }, [orderQuery, cardPage, cardPageSize, reloadFlag]);

  useEffect(() => {
    let cancelled = false;
    const loadTable = async () => {
      setLoadingTable(true);
      try {
        const response = await factoryOrdersApi.getTable({
          ...orderQuery,
          page: tablePage,
          pageSize: tablePageSize,
        });
        if (cancelled) {
          return;
        }
        setTableOrders(response.list);
        setTableTotal(response.total);
      } catch (err) {
        console.error('failed to fetch factory order table rows', err);
        if (!cancelled) {
          message.error('获取工厂订单表格失败，请稍后重试');
        }
      } finally {
        if (!cancelled) {
          setLoadingTable(false);
        }
      }
    };
    void loadTable();
    return () => {
      cancelled = true;
    };
  }, [orderQuery, tablePage, tablePageSize, reloadFlag]);

  const currentVisibleIds = useMemo(
    () => (viewMode === 'card'
      ? cardOrders.map((order) => order.id)
      : tableOrders.map((record) => record.id)),
    [viewMode, cardOrders, tableOrders],
  );

  const visibleSelectedCount = currentVisibleIds.filter((id) => selectedOrderIds.includes(id)).length;
  const allVisibleSelected = currentVisibleIds.length > 0 && visibleSelectedCount === currentVisibleIds.length;
  const indeterminate = visibleSelectedCount > 0 && visibleSelectedCount < currentVisibleIds.length;

  const resetPagination = useCallback(() => {
    setCardPage(1);
    setTablePage(1);
  }, []);

  useEffect(() => {
    const nextKeyword = keywordParam;
    const nextStatus = resolveOverallStatusParam(statusParam, keywordParam);
    setSearchValue(nextKeyword);
    setAppliedKeyword(nextKeyword);
    setActiveStatus(nextStatus);
    setOrderFilters({});
    resetPagination();
  }, [keywordParam, resetPagination, statusParam]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
    }
  }, [viewMode]);

  const handleSearch = (value: string) => {
    setSearchValue(value);
    setAppliedKeyword(value.trim());
    resetPagination();
  };

  const handleSearchChange = (value: string) => {
    setSearchValue(value);
    if (!value) {
      setAppliedKeyword('');
      resetPagination();
    }
  };

  const handleApplyFilters = (filters: OrderFilters) => {
    setOrderFilters(filters);
    setSelectedOrderIds([]);
    resetPagination();
  };

  const handleRefresh = () => {
    triggerReload();
  };

  const handleToggleOrder = (orderId: string, checked: boolean) => {
    setSelectedOrderIds((prev) => {
      if (checked) {
        if (prev.includes(orderId)) return prev;
        return [...prev, orderId];
      }
      return prev.filter((id) => id !== orderId);
    });
  };

  const handleToggleVisible = (event: CheckboxChangeEvent) => {
    const { checked } = event.target;
    if (checked) {
      setSelectedOrderIds((prev) => Array.from(new Set([...prev, ...currentVisibleIds])));
      return;
    }
    const visibleSet = new Set(currentVisibleIds);
    setSelectedOrderIds((prev) => prev.filter((id) => !visibleSet.has(id)));
  };

  const triggerReload = useCallback(() => {
    setReloadFlag((flag) => flag + 1);
  }, []);

  const handleExport = async (selectedOnly: boolean) => {
    if (selectedOnly && selectedOrderIds.length === 0) {
      exportMessage.warning('请先勾选需要导出的订单');
      return;
    }
    try {
      setExporting(true);
      const response = await factoryOrdersApi.exportOrders({
        ...orderQuery,
        orderIds: selectedOnly ? selectedOrderIds : undefined,
      });
      if (response.fileUrl) {
        exportMessage.success(`已生成导出文件：${response.fileUrl}`);
      } else {
        exportMessage.success('已生成导出任务，请稍后在下载中心查看');
      }
    } catch (error) {
      console.error('failed to export factory orders', error);
      exportMessage.error('导出失败，请稍后重试');
    } finally {
      setExporting(false);
    }
  };

  const mapStyleOptions = useCallback((styles: Awaited<ReturnType<typeof stylesApi.list>>['list']): SelectOption[] => (
    styles.map((item) => ({
      value: Number(item.id),
      label: `${item.styleNo} / ${item.styleName}`,
      image: item.image,
      unit: item.defaultUnit,
      colors: item.colors ?? [],
      sizes: item.sizes ?? [],
      colorImages: {},
    }))
  ), []);

  const loadStyleOptions = useCallback(async (keyword?: string, preferredStyleId?: number) => {
    const requestId = styleSearchRequestRef.current + 1;
    styleSearchRequestRef.current = requestId;
    setStyleSearchLoading(true);
    try {
      const stylesResponse = await stylesApi.list({
        page: 1,
        pageSize: 50,
        keyword: keyword?.trim() || undefined,
      });
      if (styleSearchRequestRef.current !== requestId) {
        return;
      }
      const nextOptions = mapStyleOptions(stylesResponse.list ?? []);
      setStyleOptions((previous) => {
        const preferredOption = preferredStyleId
          ? previous.find((item) => item.value === preferredStyleId)
          : undefined;
        if (!preferredOption || nextOptions.some((item) => item.value === preferredOption.value)) {
          return nextOptions;
        }
        return [preferredOption, ...nextOptions];
      });
    } catch (error) {
      if (styleSearchRequestRef.current === requestId) {
        console.error('failed to search style options', error);
        message.error('搜索款式失败，请稍后重试');
      }
    } finally {
      if (styleSearchRequestRef.current === requestId) {
        setStyleSearchLoading(false);
      }
    }
  }, [mapStyleOptions]);

  const handleStyleSearch = useCallback((keyword: string) => {
    if (styleSearchTimerRef.current !== undefined) {
      window.clearTimeout(styleSearchTimerRef.current);
    }
    const preferredStyleId = Number(selectedCreateStyleId);
    styleSearchTimerRef.current = window.setTimeout(() => {
      void loadStyleOptions(
        keyword,
        Number.isFinite(preferredStyleId) && preferredStyleId > 0 ? preferredStyleId : undefined,
      );
    }, 300);
  }, [loadStyleOptions, selectedCreateStyleId]);

  useEffect(() => () => {
    if (styleSearchTimerRef.current !== undefined) {
      window.clearTimeout(styleSearchTimerRef.current);
    }
    styleSearchRequestRef.current += 1;
  }, []);

  useEffect(() => {
    if (createModalOpen) {
      return;
    }
    if (styleSearchTimerRef.current !== undefined) {
      window.clearTimeout(styleSearchTimerRef.current);
      styleSearchTimerRef.current = undefined;
    }
    styleSearchRequestRef.current += 1;
    setStyleSearchLoading(false);
  }, [createModalOpen]);

  const loadCreateOptions = useCallback(async (preferredStyleId?: number) => {
    setCreateOptionsLoading(true);
    try {
      const [, factoriesOptions, sampleMeta] = await Promise.all([
        loadStyleOptions(undefined, preferredStyleId),
        loadFactoryOptions(),
        sampleOrderApi.getMeta().catch(() => undefined),
      ]);

      setFactoryOptions(factoriesOptions);
      setMerchandiserOptions((sampleMeta?.merchandisers ?? []).map((item) => ({
        value: Number(item.id),
        label: item.title ? `${item.name}（${item.title}）` : item.name,
      })));
    } catch (error) {
      console.error('failed to fetch create-order options', error);
      message.error(error instanceof Error ? error.message : '加载下拉选项失败，请稍后重试');
      setStyleOptions([]);
      setFactoryOptions([]);
      setMerchandiserOptions([]);
    } finally {
      setCreateOptionsLoading(false);
    }
  }, [loadFactoryOptions, loadStyleOptions]);

  const handleOpenCreate = useCallback((presetStyleId?: number) => {
    setCreateModalOpen(true);
    setEditingOrderId(null);
    setEditingOrderCode(null);
    setCreateColors([]);
    setCreateSizes([]);
    setCreateMatrix({});
    setCreateMatrixSeedStyleId(null);
    createForm.setFieldsValue({
      overallStatus: 'unfinished',
      materialStatus: 'PENDING',
      placedAt: dayjs(),
      ...(presetStyleId && Number.isFinite(presetStyleId) ? { styleId: presetStyleId } : {}),
    });
    void loadCreateOptions(presetStyleId);
  }, [createForm, loadCreateOptions]);

  const handleCloseCreate = useCallback(() => {
    setCreateModalOpen(false);
    setEditingOrderId(null);
    setEditingOrderCode(null);
    setCreateColors([]);
    setCreateSizes([]);
    setCreateMatrix({});
    setCreateMatrixSeedStyleId(null);
    setPendingSampleProduceContext(null);
    createForm.resetFields();
  }, [createForm]);

  const handleOpenCostDetail = useCallback(async (record: OrderActionSnapshot) => {
    setCostDetailRecord(record);
    setCostDetailLoading(true);
    try {
      const detail = await factoryOrdersApi.getCostDetail(record.orderId);
      setCostDetailData(detail);
    } catch (error) {
      console.error('failed to fetch factory order cost detail', error);
      setCostDetailData(null);
      message.error('获取大货成本明细失败，请稍后重试');
    } finally {
      setCostDetailLoading(false);
    }
  }, []);

  const handleOpenMaterialDetail = useCallback(async (record: OrderActionSnapshot) => {
    setMaterialDetailRecord(record);
    setMaterialDetailLoading(true);
    try {
      const detail = await factoryOrdersApi.getMaterialDetail(record.orderId);
      setMaterialDetailData(detail);
    } catch (error) {
      console.error('failed to fetch factory order material detail', error);
      setMaterialDetailData(null);
      message.error('获取面辅料明细失败，请稍后重试');
    } finally {
      setMaterialDetailLoading(false);
    }
  }, []);

  const handleCreatePurchaseFromShortage = useCallback((materialType: 'fabric' | 'accessory') => {
    if (!materialDetailData) {
      return;
    }
    const targetType = materialType === 'fabric' ? 'FABRIC' : 'ACCESSORY';
    const items = materialDetailData.items
      .filter((item) => item.shortage && item.materialType === targetType)
      .map((item) => ({
        materialId: String(item.materialId),
        materialMinimumSpecificationId: item.materialMinimumSpecificationId == null
          ? undefined
          : String(item.materialMinimumSpecificationId),
        materialCode: item.materialCode,
        materialName: item.materialName,
        quantity: item.suggestedPurchaseQty,
      }));
    if (!items.length) {
      message.info('当前没有需要采购的面辅料');
      return;
    }
    setPurchaseModal({
      open: true,
      materialType,
      draft: {
        items,
        remark: `工厂订单 ${materialDetailData.orderNo} 缺料补货`,
      },
    });
  }, [materialDetailData]);

  const handleOpenPrintPreview = useCallback((record: OrderActionSnapshot) => {
    setPrintPreviewRecord(record);
  }, []);

  const escapeHtml = (value?: string) => {
    if (!value) {
      return '-';
    }
    return value
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  };

  const handlePrintInBrowser = useCallback(() => {
    if (!printPreviewRecord) {
      return;
    }
    const rows = [
      ['订单号', printPreviewRecord.orderCode],
      ['款号', printPreviewRecord.styleCode ?? '-'],
      ['款名', printPreviewRecord.styleName ?? '-'],
      [
        '下单数量',
        typeof printPreviewRecord.orderQuantity === 'number'
          ? `${printPreviewRecord.orderQuantity.toLocaleString()} ${printPreviewRecord.unit ?? '件'}`
          : '-',
      ],
      ['预计交货', printPreviewRecord.expectedDelivery ?? '-'],
      ['物料状态', getMaterialStatusLabel(printPreviewRecord.materialStatus)],
      ['生产阶段', printPreviewRecord.productionStage ?? '-'],
    ];
    const html = `<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <title>工厂订单打印 - ${escapeHtml(printPreviewRecord.orderCode)}</title>
    <style>
      :root { color-scheme: light; }
      * { box-sizing: border-box; }
      body {
        margin: 24px;
        color: #111827;
        font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC", "Heiti SC", sans-serif;
      }
      h1 {
        margin: 0 0 16px;
        font-size: 22px;
        font-weight: 600;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        border: 1px solid #e5e7eb;
      }
      th, td {
        border: 1px solid #e5e7eb;
        padding: 10px 12px;
        text-align: left;
        font-size: 14px;
        line-height: 1.5;
      }
      th {
        width: 160px;
        background: #f9fafb;
        font-weight: 600;
      }
      @media print {
        body { margin: 0; }
      }
    </style>
  </head>
  <body>
    <h1>工厂订单打印预览</h1>
    <table>
      <tbody>
        ${rows.map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`).join('')}
      </tbody>
    </table>
  </body>
</html>`;
    try {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(iframe);

      const cleanup = () => {
        window.setTimeout(() => {
          iframe.remove();
        }, 800);
      };

      const triggerPrint = () => {
        const frameWindow = iframe.contentWindow;
        if (!frameWindow) {
          cleanup();
          message.error('打印失败，请稍后重试');
          return;
        }
        frameWindow.focus();
        frameWindow.print();
        cleanup();
      };

      iframe.onload = () => {
        window.setTimeout(triggerPrint, 120);
      };

      iframe.srcdoc = html;
    } catch (error) {
      console.error('failed to print factory order', error);
      message.error('打印失败，请稍后重试');
    }
  }, [printPreviewRecord]);

  const handleCopyOrder = useCallback(async (record: OrderActionSnapshot) => {
    setCreateModalOpen(true);
    setEditingOrderId(null);
    setEditingOrderCode(null);
    setCreateColors([]);
    setCreateSizes([]);
    setCreateMatrix({});
    setCreateMatrixSeedStyleId(null);
    await loadCreateOptions();
    createForm.setFieldsValue({
      orderNo: undefined,
      overallStatus: 'unfinished',
      materialStatus: 'PENDING',
      expectedDelivery: record.expectedDelivery ? dayjs(record.expectedDelivery) : undefined,
      placedAt: dayjs(),
      remarks: `复制自订单 ${record.orderCode}`,
    });
    message.success(`已打开复制创建弹窗：${record.orderCode}`);
  }, [createForm, loadCreateOptions]);

  const handleEditOrder = useCallback(async (record: OrderActionSnapshot) => {
    setCreateModalOpen(true);
    setCreateSubmitting(true);
    setEditingOrderId(record.orderId);
    setEditingOrderCode(record.orderCode);
    setCreateColors([]);
    setCreateSizes([]);
    setCreateMatrix({});
    setCreateMatrixSeedStyleId(null);
    try {
      await loadCreateOptions();
      const detail = await factoryOrdersApi.getDetail(record.orderId);
      const order = detail.order;
      if (!order?.styleId) {
        throw new Error('当前订单缺少款式信息，无法编辑');
      }
      const styleId = order.styleId;
      const [styleDetail, styleMaterials] = await Promise.all([
        styleDetailApi.fetchDetail(String(styleId)),
        styleBomApi.fetch(String(styleId)).then(enrichStyleMaterialsWithImages),
      ]);
      const lineGroups = (detail.lines ?? []).filter((line) => Number(line.orderedQty ?? 0) > 0);
      const orderUnitPrice = lineGroups
        .map((line) => line.unitPrice)
        .find((value): value is number => typeof value === 'number' && Number.isFinite(value));
      const colors = sortColorValues(lineGroups.map((line) => normalizeSpecLabel(line.color)));
      const sizes = sortSizeValues(lineGroups.map((line) => normalizeSpecLabel(line.size)));
      const nextMatrix = buildCreateMatrix(colors, sizes);
      lineGroups.forEach((line) => {
        const color = normalizeSpecLabel(line.color);
        const size = normalizeSpecLabel(line.size);
        nextMatrix[color][size] = normalizeQtyValue(line.orderedQty);
      });
      setStyleOptions((prev) => {
        const current = prev.find((item) => item.value === order.styleId);
        const nextEntry: SelectOption = {
          value: styleId,
          label: current?.label ?? `${styleDetail.styleNo} / ${styleDetail.styleName}`,
          image: current?.image ?? styleDetail.coverImageUrl,
          unit: styleDetail.defaultUnit,
          colors: styleDetail.colors ?? colors,
          sizes: styleDetail.sizes ?? sizes,
          colorImages: styleDetail.colorImages ?? {},
        };
        if (current) {
          return prev.map((item) => (item.value === styleId ? { ...item, ...nextEntry } : item));
        }
        return [...prev, nextEntry];
      });
      setCreateStyleMaterials(styleMaterials);
      setCreateColors(colors);
      setCreateSizes(sizes);
      setCreateMatrix(nextMatrix);
      setCreateMatrixSeedStyleId(styleId);
      createForm.setFieldsValue({
        orderNo: order.orderNo,
        styleId,
        expectedDelivery: order.expectedDelivery ? dayjs(order.expectedDelivery) : undefined,
        placedAt: order.placedAt ? dayjs(order.placedAt) : dayjs(),
        unitPrice: orderUnitPrice,
        factoryId: order.factoryId,
        merchandiserId: order.merchandiserId,
        overallStatus: order.status === 'COMPLETED' ? 'completed' : 'unfinished',
        materialStatus: order.materialStatus ?? 'PENDING',
        remarks: order.remarks,
      });
    } catch (error) {
      console.error('failed to open edit factory order modal', error);
      message.error(error instanceof Error ? error.message : '加载订单详情失败');
      handleCloseCreate();
    } finally {
      setCreateSubmitting(false);
    }
  }, [createForm, enrichStyleMaterialsWithImages, handleCloseCreate, loadCreateOptions]);

  const handleDeleteOrder = useCallback((record: OrderActionSnapshot) => {
    if (record.deletable === false) {
      Modal.warning({
        title: `工厂订单不可删除：${record.orderCode}`,
        content: record.deleteBlockedReason || '当前工厂订单不允许删除。',
        okText: '知道了',
      });
      return;
    }
    Modal.confirm({
      title: `删除工厂订单：${record.orderCode}`,
      content: '裁剪单未开始前可以删除；未开始的关联裁剪单会同步清理。删除后不可恢复。',
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        await factoryOrdersApi.deleteOrder(record.orderId);
        message.success(`已删除工厂订单：${record.orderCode}`);
        triggerReload();
      },
    });
  }, [triggerReload]);

  const buildSpecKey = (color?: string, size?: string) => `${(color ?? '').trim()}::${(size ?? '').trim()}`;

  const normalizeSpecLabel = (value?: string) => {
    const text = (value ?? '').trim();
    return text || '-';
  };

  const loadProgressStats = useCallback(async (orderId: string, stageKey: 'cutting' | 'sewing') => {
    setProgressStats({ loading: true, rows: [] });
    setProgressNodeQuantities({});
    setOutsourceStatusByOrderId({});
    try {
      type AllocationItem = { color: string; size: string; quantity: number };
      type AllocationEntry = {
        allocationId?: string;
        bedId?: string;
        completedAt?: string;
        bedNumber?: string;
        source?: string;
        workOrderId?: number;
        outsourcingOrderId?: number;
        subcontractorId?: number;
        unitPrice?: number;
        deletable?: boolean;
        deleteBlockedReason?: string;
        items: AllocationItem[];
      };

      const shouldIncludeAllocation = (
        source: unknown,
        currentStageKey: 'cutting' | 'sewing',
      ) => !(currentStageKey === 'cutting' && source === CUTTING_SHEET_START_SOURCE);

      const normalizeAllocationItems = (
        items?: Array<{ color?: unknown; size?: unknown; quantity?: unknown }>,
      ): AllocationItem[] => {
        const mergedMap = new Map<string, AllocationItem>();
        (items ?? []).forEach((item) => {
          const color = normalizeSpecLabel(typeof item.color === 'string' ? item.color : undefined);
          const size = normalizeSpecLabel(typeof item.size === 'string' ? item.size : undefined);
          const quantity = Number(item.quantity ?? 0);
          if (!Number.isFinite(quantity) || quantity <= 0) {
            return;
          }
          const key = buildSpecKey(color, size);
          const prev = mergedMap.get(key);
          if (prev) {
            prev.quantity += quantity;
          } else {
            mergedMap.set(key, { color, size, quantity });
          }
        });
        return Array.from(mergedMap.values());
      };

      const parseNodeAllocations = (node?: FactoryOrderProgressNode, currentStageKey?: 'cutting' | 'sewing'): AllocationEntry[] => {
        if (!node?.payloadJson) {
          return [];
        }
        try {
          const payload = JSON.parse(node.payloadJson) as {
            allocations?: Array<{
              allocationId?: unknown;
              bedId?: unknown;
              completedAt?: unknown;
              bedNumber?: unknown;
              source?: unknown;
              workOrderId?: unknown;
              outsourcingOrderId?: unknown;
              subcontractorId?: unknown;
              unitPrice?: unknown;
              deletable?: unknown;
              deleteBlockedReason?: unknown;
              items?: Array<{ color?: unknown; size?: unknown; quantity?: unknown }>;
            }>;
            items?: Array<{ color?: unknown; size?: unknown; quantity?: unknown }>;
          };
          const sourceAllocations = Array.isArray(payload.allocations)
            ? payload.allocations.filter((allocation) => !currentStageKey || shouldIncludeAllocation(allocation.source, currentStageKey))
            : [];
          if (Array.isArray(payload.allocations)) {
            return sourceAllocations.map((allocation) => ({
              allocationId: typeof allocation.allocationId === 'string' ? allocation.allocationId : undefined,
              bedId: typeof allocation.bedId === 'string' ? allocation.bedId : undefined,
              completedAt: typeof allocation.completedAt === 'string' ? allocation.completedAt : undefined,
              bedNumber: typeof allocation.bedNumber === 'string' ? allocation.bedNumber : undefined,
              source: typeof allocation.source === 'string' ? allocation.source : undefined,
              workOrderId: Number.isFinite(Number(allocation.workOrderId)) ? Number(allocation.workOrderId) : undefined,
              outsourcingOrderId: Number.isFinite(Number(allocation.outsourcingOrderId)) ? Number(allocation.outsourcingOrderId) : undefined,
              subcontractorId: Number.isFinite(Number(allocation.subcontractorId)) ? Number(allocation.subcontractorId) : undefined,
              unitPrice: Number.isFinite(Number(allocation.unitPrice)) ? Number(allocation.unitPrice) : undefined,
              deletable: typeof allocation.deletable === 'boolean' ? allocation.deletable : undefined,
              deleteBlockedReason: typeof allocation.deleteBlockedReason === 'string' ? allocation.deleteBlockedReason : undefined,
              items: normalizeAllocationItems(allocation.items),
            }));
          }
          const fallbackItems = normalizeAllocationItems(payload.items);
          return fallbackItems.length > 0 ? [{ items: fallbackItems }] : [];
        } catch {
          return [];
        }
      };

      const normalizeSewingAllocationsForDisplay = (
        allocations: AllocationEntry[],
        cuttingItems: AllocationItem[],
      ): AllocationEntry[] => {
        if (!allocations.length || !cuttingItems.length) {
          return allocations;
        }
        const remainingBySpec = new Map<string, number>();
        cuttingItems.forEach((item) => {
          const key = buildSpecKey(item.color, item.size);
          remainingBySpec.set(key, (remainingBySpec.get(key) ?? 0) + item.quantity);
        });
        const allocateFromRemaining = (requiredQty: number): AllocationItem[] => {
          const rebuilt: AllocationItem[] = [];
          let remaining = requiredQty;
          for (const [key, available] of remainingBySpec.entries()) {
            if (remaining <= 0) {
              break;
            }
            if (available <= 0) {
              continue;
            }
            const quantity = Math.min(available, remaining);
            const [color, size] = key.split('::');
            rebuilt.push({ color, size, quantity });
            remainingBySpec.set(key, available - quantity);
            remaining -= quantity;
          }
          if (remaining > 0) {
            rebuilt.push({ color: '-', size: '-', quantity: remaining });
          }
          return rebuilt;
        };
        return allocations.map((allocation) => {
          const isValid = allocation.items.every((item) => item.quantity <= (remainingBySpec.get(buildSpecKey(item.color, item.size)) ?? 0));
          if (isValid) {
            allocation.items.forEach((item) => {
              const key = buildSpecKey(item.color, item.size);
              remainingBySpec.set(key, Math.max((remainingBySpec.get(key) ?? 0) - item.quantity, 0));
            });
            return allocation;
          }
          const totalQty = allocation.items.reduce((sum, item) => sum + item.quantity, 0);
          return { ...allocation, items: allocateFromRemaining(totalQty) };
        });
      };

      const [nodes, detail] = await Promise.all([
        factoryOrdersApi.getProgress(orderId),
        factoryOrdersApi.getDetail(orderId),
      ]);
      const cuttingNode = nodes.find((item) => item.nodeCode === 'CUTTING');
      setCanReopenCutting(cuttingNode?.status === 'COMPLETED');
      const sewingNode = nodes.find((item) => item.nodeCode === 'SEWING');
      const cuttingSheetAllocations = parseNodeAllocations(cuttingNode).filter(
        (allocation) =>
          typeof allocation.workOrderId === 'number'
          && allocation.workOrderId > 0
          && allocation.source?.startsWith('CUTTING_SHEET'),
      );
      const currentCuttingSheetTarget = cuttingSheetAllocations.find(
        (allocation) => allocation.source === CUTTING_SHEET_START_SOURCE,
      ) ?? cuttingSheetAllocations[0];
      setCuttingSheetTarget(
        currentCuttingSheetTarget?.workOrderId || detail.order?.orderNo
          ? {
              workOrderId: currentCuttingSheetTarget?.workOrderId,
              orderCode: detail.order?.orderNo,
              bedNumber: currentCuttingSheetTarget?.bedNumber,
            }
          : null,
      );
      const cuttingAllocations = parseNodeAllocations(cuttingNode, 'cutting');
      const cuttingItems = cuttingAllocations.flatMap((allocation) => allocation.items);
      const sewingAllocations = normalizeSewingAllocationsForDisplay(
        parseNodeAllocations(sewingNode, 'sewing'),
        cuttingItems,
      );
      const cuttingNodePayload = parseProgressNodePayload(cuttingNode);
      const sewingNodePayload = parseProgressNodePayload(sewingNode);
      const stageNodeCode = stageKey === 'cutting' ? 'CUTTING' : 'SEWING';
      const historyRows: AllocationHistoryRow[] = [];
      const stageAllocations = stageKey === 'cutting' ? cuttingAllocations : sewingAllocations;
      stageAllocations.forEach((allocation, index) => {
        const totalQty = allocation.items.reduce((sum, item) => sum + item.quantity, 0);
        if (totalQty <= 0) {
          return;
        }
        historyRows.push({
          key: allocation.allocationId ?? `${stageNodeCode}-${index}`,
          allocationId: allocation.allocationId,
          bedId: allocation.bedId,
          completedAt: allocation.completedAt,
          bedNumber: allocation.bedNumber,
          source: allocation.source,
          workOrderId: allocation.workOrderId,
          outsourcingOrderId: allocation.outsourcingOrderId,
          factoryId: allocation.subcontractorId,
          unitPrice: allocation.unitPrice,
          deletable:
            allocation.deletable
            ?? ((stageKey === 'cutting' && allocation.source !== CUTTING_SHEET_START_SOURCE)
              || stageKey === 'sewing'),
          deleteBlockedReason: allocation.deleteBlockedReason,
          totalQty,
          itemSummary: allocation.items.map((item) => `${item.color}/${item.size}:${item.quantity}`).join('；'),
          items: allocation.items,
        });
      });
      setAllocationHistoryRows(historyRows.reverse());
      if (stageKey === 'sewing') {
        const outsourceOrderIds = Array.from(
          new Set(
            historyRows
              .map((record) => record.outsourcingOrderId)
              .filter((value): value is number => typeof value === 'number' && value > 0),
          ),
        );
        if (outsourceOrderIds.length > 0) {
          const detailResults = await Promise.allSettled(
            outsourceOrderIds.map(async (currentOrderId) => {
              const detail = await outsourcingManagementApi.getDetail(String(currentOrderId));
              return [String(currentOrderId), detail.status] as const;
            }),
          );
          setOutsourceStatusByOrderId(
            detailResults.reduce<Record<string, string>>((acc, result) => {
              if (result.status === 'fulfilled') {
                const [currentOrderId, status] = result.value;
                acc[currentOrderId] = status;
              }
              return acc;
            }, {}),
          );
        }
      }
      const specMap = new Map<string, { key: string; color: string; size: string; orderedQty: number; cuttingQty: number; sewingQty: number; sewingCompletedQty: number }>();
      (detail.lines ?? []).forEach((line) => {
        const color = normalizeSpecLabel(line.color);
        const size = normalizeSpecLabel(line.size);
        const key = buildSpecKey(color, size);
        if (!specMap.has(key)) {
          specMap.set(key, { key, color, size, orderedQty: 0, cuttingQty: 0, sewingQty: 0, sewingCompletedQty: 0 });
        }
        const row = specMap.get(key)!;
        row.orderedQty += Number(line.orderedQty ?? 0);
        row.sewingCompletedQty += Number(line.completedQuantity ?? 0);
      });

      cuttingItems.forEach((item) => {
        const key = buildSpecKey(item.color, item.size);
        if (!specMap.has(key)) {
          specMap.set(key, { key, color: item.color, size: item.size, orderedQty: 0, cuttingQty: 0, sewingQty: 0, sewingCompletedQty: 0 });
        }
        specMap.get(key)!.cuttingQty += item.quantity;
      });

      sewingAllocations.flatMap((allocation) => allocation.items).forEach((item) => {
        const key = buildSpecKey(item.color, item.size);
        if (!specMap.has(key)) {
          specMap.set(key, { key, color: item.color, size: item.size, orderedQty: 0, cuttingQty: 0, sewingQty: 0, sewingCompletedQty: 0 });
        }
        specMap.get(key)!.sewingQty += item.quantity;
      });

      const rows = sortSpecRows(Array.from(specMap.values()));
      setProgressStats({ loading: false, rows });
      setProgressNodeQuantities({
        cuttingCompletedQty: cuttingNodePayload.completedQuantity,
        sewingAllocatedQty: sewingNodePayload.allocatedQuantity,
        sewingCompletedQty: sewingNodePayload.completedQuantity,
        sewingCompletionMode: sewingNodePayload.completionMode,
        upstreamShortCutReason: sewingNodePayload.upstreamShortCutReason,
      });
      const colors = sortColorValues(rows.map((row) => row.color));
      const sizes = sortSizeValues(rows.map((row) => row.size));
      setAllocationColors(colors);
      setAllocationSizes(sizes);
      setAllocationMatrix(
        colors.reduce<AllocationQuantityMatrix>((matrix, color) => {
          matrix[color] = sizes.reduce<Record<string, number>>((row, size) => {
            row[size] = 0;
            return row;
          }, {});
          return matrix;
        }, {}),
      );
    } catch (error) {
      console.error('failed to load progress stats', error);
      setProgressStats({ loading: false, rows: [] });
      setProgressNodeQuantities({});
      setAllocationColors([]);
      setAllocationSizes([]);
      setAllocationMatrix({});
      setAllocationHistoryRows([]);
      setCuttingSheetTarget(null);
    }
  }, []);

  const loadInOutData = useCallback(async (orderId: string) => {
    setInOutData({ loading: true, summaryRows: [], detailRows: [] });
    try {
      const [nodes, detail, received] = await Promise.all([
        factoryOrdersApi.getProgress(orderId),
        factoryOrdersApi.getDetail(orderId),
        finishedGoodsReceivedService.getList({
          page: 0,
          pageSize: 200,
          viewMode: 'spec',
          productionOrderId: orderId,
        }),
      ]);
      const inboundNode = nodes.find((item) => item.nodeCode === 'INBOUND');
      const targetNode = inboundNode;
      const doneMap = new Map<string, number>();
      const receiptRecords = received.list.filter((item): item is FinishedGoodsReceivedRecord => 'receiptNo' in item);
      receiptRecords.forEach((item) => {
        const key = buildSpecKey(item.color, item.size);
        doneMap.set(key, (doneMap.get(key) ?? 0) + item.quantity);
      });
      const isDone = targetNode?.status === 'COMPLETED';

      const summaryMap = new Map<string, InOutSummaryRow>();
      (detail.lines ?? []).forEach((line) => {
        const color = normalizeSpecLabel(line.color);
        const size = normalizeSpecLabel(line.size);
        const key = buildSpecKey(color, size);
        const totalQty = Number(line.orderedQty ?? 0);
        const existing = summaryMap.get(key);
        if (existing) {
          existing.totalQty += totalQty;
        } else {
          summaryMap.set(key, {
            key,
            color,
            size,
            totalQty,
            pendingQty: 0,
            doneQty: 0,
          });
        }
      });
      const summaryRows = Array.from(summaryMap.values())
        .map((row) => {
          const rawDoneQty = doneMap.get(row.key);
          const doneQty = Number.isFinite(rawDoneQty) ? Number(rawDoneQty) : (isDone ? row.totalQty : 0);
          return {
            ...row,
            doneQty,
            pendingQty: Math.max(row.totalQty - doneQty, 0),
          };
        })
        .sort((a, b) => (a.color !== b.color ? a.color.localeCompare(b.color, 'zh-CN') : a.size.localeCompare(b.size, 'zh-CN')));
      setInOutData({
        loading: false,
        summaryRows,
        detailRows: receiptRecords
          .map((item) => ({
            key: item.id,
            receiptNo: item.receiptNo,
            receiptDate: item.receiptDate,
            warehouseName: item.warehouseName,
            processorName: item.processorName,
            color: normalizeSpecLabel(item.color),
            size: normalizeSpecLabel(item.size),
            quantity: Number(item.quantity ?? 0),
          }))
          .sort((a, b) => {
          if (a.receiptDate !== b.receiptDate) {
            return String(b.receiptDate).localeCompare(String(a.receiptDate), 'zh-CN');
          }
          if (a.receiptNo !== b.receiptNo) {
            return a.receiptNo.localeCompare(b.receiptNo, 'zh-CN');
          }
          if (a.color !== b.color) {
            return a.color.localeCompare(b.color, 'zh-CN');
          }
          return a.size.localeCompare(b.size, 'zh-CN');
        }),
      });
    } catch (error) {
      console.error('failed to load inbound data', error);
      setInOutData({ loading: false, summaryRows: [], detailRows: [] });
    }
  }, []);

  const handleOpenProgressAction = useCallback((record: OrderActionSnapshot, stage: FactoryOrderProgress) => {
    setCanReopenCutting(false);
    setProgressActionModal({ open: true, submitting: false, order: record, stage });
    setAllocationCreateModalOpen(false);
    allocationCreateForm.resetFields();
    setProgressTabKey(stage.key === 'cutting' || stage.key === 'sewing' ? 'stats' : 'allocation');
    setInOutTabKey('pending');
    if (stage.key === 'cutting' || stage.key === 'sewing') {
      void loadProgressStats(record.orderId, stage.key);
      void loadFactoryOptions()
        .then((options) => setFactoryOptions(options))
        .catch((error) => {
          console.error('failed to load factory options for progress action', error);
          setFactoryOptions([]);
          message.error('加载工厂列表失败，请稍后重试');
        });
      setInOutData({ loading: false, summaryRows: [], detailRows: [] });
    } else if (stage.key === 'inbound') {
      void loadInOutData(record.orderId);
      void loadFactoryOptions()
        .then((options) => setFactoryOptions(options))
        .catch(() => undefined);
    } else {
      setProgressStats({ loading: false, rows: [] });
      setProgressNodeQuantities({});
      setAllocationColors([]);
      setAllocationSizes([]);
      setAllocationMatrix({});
      setAllocationHistoryRows([]);
      setCuttingSheetTarget(null);
      setInOutData({ loading: false, summaryRows: [], detailRows: [] });
    }
    if (stage.key === 'fabric_arrived' || stage.key === 'accessory_arrived') {
      progressActionForm.setFieldsValue({ arrivedAt: dayjs() });
    } else if (stage.key === 'cutting' || stage.key === 'sewing') {
      progressActionForm.setFieldsValue({
        items: [{ quantity: 1 }],
      });
    } else {
      progressActionForm.resetFields();
    }
  }, [allocationCreateForm, loadFactoryOptions, loadInOutData, loadProgressStats, progressActionForm]);

  const handleSubmitProgressAction = useCallback(async () => {
    if (!progressActionModal.order || !progressActionModal.stage) {
      return;
    }
    const nodeCode = progressNodeCodeMap[progressActionModal.stage.key];
    if (!nodeCode) {
      message.warning('当前节点不支持直接执行');
      return;
    }
    try {
      const values = await progressActionForm.validateFields();
      const payload: Record<string, unknown> = {};
      if (nodeCode === 'INBOUND') {
        message.info('入库节点状态由成品入库记录自动联动，请到成品入库中处理。');
        return;
      }
      if (nodeCode === 'FABRIC_ARRIVED' || nodeCode === 'ACCESSORY_ARRIVED') {
        payload.arrivedAt = values.arrivedAt ? values.arrivedAt.toISOString() : dayjs().toISOString();
      }
      if (nodeCode === 'CUTTING' || nodeCode === 'SEWING') {
        payload.subcontractorId = values.factoryId;
        payload.unitPrice = values.unitPrice;
        const requiredTotal = progressStats.rows.reduce((sum, row) => sum + row.orderedQty, 0);
        const matrixItems = allocationColors.flatMap((color) =>
          allocationSizes.map((size) => ({
            color: color === '-' ? undefined : color,
            size: size === '-' ? undefined : size,
            quantity: normalizeQtyValue(allocationMatrix[color]?.[size]),
          })),
        ).filter((item) => item.quantity > 0);
        const totalAllocated = matrixItems.reduce((sum, item) => sum + item.quantity, 0);
        if (totalAllocated <= 0) {
          message.warning('请在分配矩阵中填写大于 0 的数量');
          return;
        }
        if (requiredTotal > 0 && totalAllocated > requiredTotal) {
          message.warning(`分配总量不能超过下单总量（${requiredTotal}），当前为 ${totalAllocated}`);
          return;
        }
        payload.items = matrixItems;
      }
      setProgressActionModal((prev) => ({ ...prev, submitting: true }));
      await factoryOrdersApi.completeProgress(
        progressActionModal.order.orderId,
        nodeCode,
        { payload },
      );
      message.success(`${normalizeProgressLabel(progressActionModal.stage)} 已执行`);
      setProgressActionModal({ open: false, submitting: false });
      progressActionForm.resetFields();
      triggerReload();
    } catch (error) {
      if (error && typeof error === 'object' && 'errorFields' in error) {
        return;
      }
      console.error('failed to complete progress node', error);
      if (error && typeof error === 'object' && 'response' in error) {
        return;
      }
      message.error(error instanceof Error ? error.message : '节点执行失败');
    } finally {
      setProgressActionModal((prev) => ({ ...prev, submitting: false }));
    }
  }, [allocationColors, allocationMatrix, allocationSizes, progressActionForm, progressActionModal, progressStats.rows, triggerReload]);

  useEffect(() => {
    if (searchParams.get('quickCreate') !== '1') {
      return;
    }
    const styleIdRaw = searchParams.get('styleId');
    const parsedStyleId = styleIdRaw ? Number(styleIdRaw) : NaN;
    const presetStyleId = Number.isFinite(parsedStyleId) && parsedStyleId > 0 ? parsedStyleId : undefined;
    const sampleOrderId = searchParams.get('sampleOrderId');
    const sampleOrderNo = searchParams.get('sampleOrderNo') ?? undefined;
    const sampleOrderStatus = searchParams.get('sampleOrderStatus');
    setPendingSampleProduceContext(sampleOrderId ? {
      sampleOrderId,
      sampleOrderNo,
      sampleOrderStatus: sampleOrderStatus === SampleStatusEnum.COMPLETED
        ? SampleStatusEnum.COMPLETED
        : undefined,
    } : null);
    handleOpenCreate(presetStyleId);

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('quickCreate');
    nextParams.delete('styleId');
    nextParams.delete('sampleOrderId');
    nextParams.delete('sampleOrderNo');
    nextParams.delete('sampleOrderStatus');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams, handleOpenCreate]);

  useEffect(() => {
    if (!createModalOpen) {
      return;
    }
    const styleId = Number(selectedCreateStyleId);
    if (!Number.isFinite(styleId) || styleId <= 0) {
      setCreateColors([]);
      setCreateSizes([]);
      setCreateMatrix({});
      setCreateMatrixSeedStyleId(null);
      return;
    }
    if (createMatrixSeedStyleId === styleId) {
      return;
    }
    const style = styleOptions.find((item) => item.value === styleId);
    const styleColors = normalizeTagValues(style?.colors ?? []);
    const styleSizes = normalizeTagValues(style?.sizes ?? []);
    if (styleColors.length > 0 || styleSizes.length > 0) {
      setCreateColors(styleColors);
      setCreateSizes(styleSizes);
      setCreateMatrix(buildCreateMatrix(styleColors, styleSizes));
      setCreateMatrixSeedStyleId(styleId);
      return;
    }

    let cancelled = false;
    const fillFromStyleDetail = async () => {
      try {
        const [detail, materials] = await Promise.all([
          styleDetailApi.fetchDetail(String(styleId)),
          styleBomApi.fetch(String(styleId)).then(enrichStyleMaterialsWithImages),
        ]);
        if (cancelled) {
          return;
        }
        const detailColors = normalizeTagValues(detail.colors ?? []);
        const detailSizes = normalizeTagValues(detail.sizes ?? []);
        setStyleOptions((prev) => {
          const current = prev.find((item) => item.value === styleId);
          const nextEntry: SelectOption = {
            value: styleId,
            label: current?.label ?? `${detail.styleNo} / ${detail.styleName}`,
            image: current?.image ?? detail.coverImageUrl,
            unit: detail.defaultUnit,
            colors: detailColors,
            sizes: detailSizes,
            colorImages: detail.colorImages ?? {},
          };
          if (current) {
            return prev.map((item) => (item.value === styleId ? { ...item, ...nextEntry } : item));
          }
          return [...prev, nextEntry];
        });
        setCreateColors(detailColors);
        setCreateSizes(detailSizes);
        setCreateMatrix(buildCreateMatrix(detailColors, detailSizes));
        setCreateStyleMaterials(materials);
        setCreateMatrixSeedStyleId(styleId);
      } catch (error) {
        if (cancelled) {
          return;
        }
        console.error('failed to load style detail for quick create', error);
        setCreateStyleMaterials([]);
        setCreateMatrixSeedStyleId(styleId);
      }
    };

    void fillFromStyleDetail();
    return () => {
      cancelled = true;
    };
  }, [createMatrixSeedStyleId, createModalOpen, selectedCreateStyleId, styleOptions]);

  useEffect(() => {
    if (!createModalOpen || selectedCreateStyleId == null) {
      setCreateStyleMaterials([]);
      return;
    }
    const styleId = Number(selectedCreateStyleId);
    if (!Number.isFinite(styleId) || styleId <= 0) {
      setCreateStyleMaterials([]);
      return;
    }
    let cancelled = false;
    const loadMaterials = async () => {
      try {
        const materials = await styleBomApi.fetch(String(styleId)).then(enrichStyleMaterialsWithImages);
        if (!cancelled) {
          setCreateStyleMaterials(materials);
        }
      } catch (error) {
        if (!cancelled) {
          console.error('failed to load style bom materials', error);
          setCreateStyleMaterials([]);
        }
      }
    };
    void loadMaterials();
    return () => {
      cancelled = true;
    };
  }, [createModalOpen, selectedCreateStyleId]);

  const handleCreateColorsChange = useCallback((values: string[]) => {
    const nextColors = normalizeTagValues(values);
    setCreateColors(nextColors);
    setCreateMatrix((prev) => buildCreateMatrix(nextColors, createSizes, prev));
  }, [createSizes]);

  const handleCreateSizesChange = useCallback((values: string[]) => {
    const nextSizes = normalizeTagValues(values);
    setCreateSizes(nextSizes);
    setCreateMatrix((prev) => buildCreateMatrix(createColors, nextSizes, prev));
  }, [createColors]);

  const handleCreateMatrixQtyChange = useCallback((color: string, size: string, value?: number | null) => {
    setCreateMatrix((prev) => ({
      ...prev,
      [color]: {
        ...(prev[color] ?? {}),
        [size]: value == null ? null : normalizeQtyValue(value),
      },
    }));
  }, []);

  const handleAllocationMatrixQtyChange = useCallback((color: string, size: string, value?: number | null) => {
    setAllocationMatrix((prev) => ({
      ...prev,
      [color]: {
        ...(prev[color] ?? {}),
        [size]: value == null ? null : normalizeQtyValue(value),
      },
    }));
  }, []);

  const progressStageKey = progressActionModal.stage?.key;
  const isCuttingProgressStage = progressStageKey === 'cutting';
  const isSewingProgressStage = progressStageKey === 'sewing';
  const isWideProgressStage = progressStageKey === 'cutting' || progressStageKey === 'sewing';
  const isInOutProgressStage = progressStageKey === 'inbound';
  const inOutIsInbound = progressStageKey === 'inbound';
  const inOutPendingLabel = inOutIsInbound ? '待收货' : '待处理';
  const inOutDetailLabel = inOutIsInbound ? '收货明细' : '处理明细';
  const inOutDoneLabel = inOutIsInbound ? '已收货' : '已处理';
  const inOutStageStatus = String(progressActionModal.stage?.status ?? '').toLowerCase();
  const inOutStageCompleted = isInOutProgressStage
    && (
      inOutStageStatus === 'success'
      || inOutStageStatus === 'completed'
      || (typeof progressActionModal.stage?.value === 'string' && progressActionModal.stage.value.includes('已完成'))
    );
  const progressModalWidth = isWideProgressStage ? 1360 : isInOutProgressStage ? 1400 : 560;

  const handleLoadRemainingAllocation = useCallback(() => {
    if (!allocationColors.length || !allocationSizes.length) {
      message.warning(isCuttingProgressStage ? '暂无可加载的颜色/尺码裁剪数据' : '暂无可加载的车缝可领取数据');
      return;
    }
    const capacityMatrix = progressStats.rows.reduce<Record<string, Record<string, number>>>((matrix, row) => {
      if (!matrix[row.color]) {
        matrix[row.color] = {};
      }
      matrix[row.color][row.size] = isCuttingProgressStage ? row.orderedQty : row.cuttingQty;
      return matrix;
    }, {});
    const historyMatrix = allocationHistoryRows.reduce<Record<string, Record<string, number>>>((matrix, row) => {
      row.items.forEach((item) => {
        if (!matrix[item.color]) {
          matrix[item.color] = {};
        }
        matrix[item.color][item.size] = (matrix[item.color][item.size] ?? 0) + item.quantity;
      });
      return matrix;
    }, {});
    setAllocationMatrix((prev) => {
      const globalRemaining = isCuttingProgressStage
        ? Number.POSITIVE_INFINITY
        : Math.max(
          progressStats.rows.reduce((sum, row) => sum + row.cuttingQty, 0)
            - allocationHistoryRows.reduce((sum, row) => sum + row.totalQty, 0),
          0,
        );
      let distributableRemaining = globalRemaining;
      return allocationColors.reduce<AllocationQuantityMatrix>((matrix, color) => {
        matrix[color] = allocationSizes.reduce<Record<string, number>>((row, size) => {
          const capacity = capacityMatrix[color]?.[size] ?? 0;
          const historyAllocated = historyMatrix[color]?.[size] ?? 0;
          const current = normalizeQtyValue(prev[color]?.[size]);
          const specRemaining = Math.max(capacity - historyAllocated - current, 0);
          const loadable = isCuttingProgressStage
            ? specRemaining
            : Math.max(Math.min(specRemaining, distributableRemaining), 0);
          row[size] = current + loadable;
          if (!isCuttingProgressStage) {
            distributableRemaining = Math.max(distributableRemaining - loadable, 0);
          }
          return row;
        }, {});
        return matrix;
      }, {});
    });
    message.success(isCuttingProgressStage ? '已加载剩余未录入数量' : '已加载当前可继续领取数量');
  }, [allocationColors, allocationHistoryRows, allocationSizes, isCuttingProgressStage, progressStats.rows]);

  const handleOpenFactoryGuide = useCallback(() => {
    navigate('/basic/partners?type=factory');
  }, [navigate]);

  const handleNavigateToCuttingSheetByWorkOrder = useCallback(async (workOrderId?: number) => {
    if (!workOrderId) {
      return;
    }
    try {
      const detail = await pieceworkService.getCuttingSheetDetail(workOrderId);
      const targetPath =
        detail.status === 'COMPLETED'
          ? '/piecework/cutting/done'
          : '/piecework/cutting/pending';
      const nextSearchParams = new URLSearchParams({
        workOrderId: String(workOrderId),
        openDetail: '1',
      });
      if (detail.orderCode?.trim()) {
        nextSearchParams.set('keyword', detail.orderCode.trim());
      }
      navigate(`${targetPath}?${nextSearchParams.toString()}`);
    } catch (error) {
      console.error('failed to resolve cutting sheet route', error);
      message.error('跳转裁床单失败，请稍后重试');
    }
  }, [navigate]);

  const handleNavigateToCuttingSheet = useCallback(async (record: AllocationHistoryRow) => {
    if (!record.workOrderId || !record.source?.startsWith('CUTTING_SHEET')) {
      return;
    }
    await handleNavigateToCuttingSheetByWorkOrder(record.workOrderId);
  }, [handleNavigateToCuttingSheetByWorkOrder]);

  const handleNavigateToCurrentCuttingSheet = useCallback(() => {
    if (cuttingSheetTarget?.workOrderId) {
      void handleNavigateToCuttingSheetByWorkOrder(cuttingSheetTarget.workOrderId);
      return;
    }
    if (cuttingSheetTarget?.orderCode?.trim()) {
      navigate(`/piecework/cutting/pending?keyword=${encodeURIComponent(cuttingSheetTarget.orderCode.trim())}`);
      return;
    }
    if (!cuttingSheetTarget?.workOrderId) {
      message.warning('当前节点还没有可跳转的裁床单');
      return;
    }
  }, [cuttingSheetTarget?.orderCode, cuttingSheetTarget?.workOrderId, handleNavigateToCuttingSheetByWorkOrder, navigate]);

  const handleNavigateToOutsourceOrder = useCallback((record: AllocationHistoryRow) => {
    if (!record.outsourcingOrderId) {
      return;
    }
    navigate(`/piecework/outsource?orderId=${record.outsourcingOrderId}&openDetail=1`);
  }, [navigate]);

  const handleOpenAllocationCreate = useCallback(() => {
    if (!allocationColors.length || !allocationSizes.length) {
      message.warning(isCuttingProgressStage ? '暂无可录入的颜色/尺码数据' : '暂无可领取的颜色/尺码数据');
      return;
    }
    setAllocationMatrix(
      allocationColors.reduce<AllocationQuantityMatrix>((matrix, color) => {
        matrix[color] = allocationSizes.reduce<Record<string, number | null>>((row, size) => {
          row[size] = null;
          return row;
        }, {});
        return matrix;
      }, {}),
    );
    allocationCreateForm.setFieldsValue({
      completedAt: dayjs(),
      bedNumber: isCuttingProgressStage
        ? `BED-${dayjs().format('MMDD-HHmmss')}`
        : undefined,
    });
    setAllocationCreateModalOpen(true);
  }, [allocationColors, allocationCreateForm, allocationSizes, isCuttingProgressStage]);

  const handleSubmitAllocationCreate = useCallback(async () => {
    if (!progressActionModal.order || !progressActionModal.stage) {
      return;
    }
    const nodeCode = progressNodeCodeMap[progressActionModal.stage.key];
    if (nodeCode !== 'CUTTING' && nodeCode !== 'SEWING') {
      return;
    }
    try {
      const values = await allocationCreateForm.validateFields();
      const payload: Record<string, unknown> = {
        subcontractorId: values.factoryId,
        unitPrice: values.unitPrice ?? 0,
      };
      if (isCuttingProgressStage) {
        payload.bedNumber = values.bedNumber;
      }
      const matrixItems = allocationColors.flatMap((color) =>
        allocationSizes.map((size) => ({
          color: color === '-' ? undefined : color,
          size: size === '-' ? undefined : size,
          quantity: normalizeQtyValue(allocationMatrix[color]?.[size]),
        })),
      ).filter((item) => item.quantity > 0);
      const totalAllocated = matrixItems.reduce((sum, item) => sum + item.quantity, 0);
      if (totalAllocated <= 0) {
        message.warning(isCuttingProgressStage ? '请在裁剪矩阵中填写大于 0 的数量' : '请在领取矩阵中填写大于 0 的数量');
        return;
      }
      if (!isCuttingProgressStage) {
        const currentCuttingCompletedTotal = progressStats.rows.reduce((sum, row) => sum + row.cuttingQty, 0);
        const currentAllocationRemainingTotal = Math.max(currentCuttingCompletedTotal - allocationHistoryRows.reduce((sum, row) => sum + row.totalQty, 0), 0);
        const rowMap = new Map(progressStats.rows.map((row) => [buildSpecKey(row.color, row.size), row]));
        const historyMap = allocationHistoryRows.reduce<Map<string, number>>((map, row) => {
          row.items.forEach((item) => {
            const key = buildSpecKey(item.color, item.size);
            map.set(key, (map.get(key) ?? 0) + item.quantity);
          });
          return map;
        }, new Map<string, number>());
        const exceededItem = matrixItems.find((item) => {
          const color = normalizeSpecLabel(item.color);
          const size = normalizeSpecLabel(item.size);
          const row = rowMap.get(buildSpecKey(color, size));
          const capacityQty = row?.cuttingQty ?? 0;
          const historyAllocatedQty = historyMap.get(buildSpecKey(color, size)) ?? 0;
          return item.quantity > Math.max(capacityQty - historyAllocatedQty, 0);
        });
        if (exceededItem) {
          const color = normalizeSpecLabel(exceededItem.color);
          const size = normalizeSpecLabel(exceededItem.size);
          message.warning(`颜色 ${color} / 尺码 ${size} 的领取量超过当前可放量`);
          return;
        }
        if (totalAllocated > currentAllocationRemainingTotal) {
          message.warning(`本次最多还能领取 ${currentAllocationRemainingTotal}，当前填写为 ${totalAllocated}`);
          return;
        }
      }
      payload.items = matrixItems;

      setAllocationCreateSubmitting(true);
      await factoryOrdersApi.completeProgress(progressActionModal.order.orderId, nodeCode, {
        completedAt: values.completedAt
          ? values.completedAt.format('YYYY-MM-DDTHH:mm:ss')
          : dayjs().format('YYYY-MM-DDTHH:mm:ss'),
        payload,
      });
      message.success(isCuttingProgressStage ? '裁剪数据已提交' : '车缝领取已提交');
      setAllocationCreateModalOpen(false);
      allocationCreateForm.resetFields();
      await loadProgressStats(progressActionModal.order.orderId, progressActionModal.stage.key as 'cutting' | 'sewing');
      triggerReload();
    } catch (error) {
      if (error && typeof error === 'object' && 'errorFields' in error) {
        return;
      }
      console.error('failed to submit allocation', error);
      message.error(error instanceof Error ? error.message : (isCuttingProgressStage ? '提交裁剪数据失败' : '提交车缝领取失败'));
    } finally {
      setAllocationCreateSubmitting(false);
    }
  }, [
    allocationHistoryRows,
    allocationColors,
    allocationCreateForm,
    allocationMatrix,
    allocationSizes,
    isCuttingProgressStage,
    loadProgressStats,
    progressStats.rows,
    progressActionModal.order,
    progressActionModal.stage,
    triggerReload,
  ]);

  const handleDeleteAllocationRecord = useCallback((record: AllocationHistoryRow) => {
    if (!progressActionModal.order || !progressActionModal.stage) {
      return;
    }
    const canIdentifySewingRecordWithoutTime = progressActionModal.stage.key === 'sewing' && Boolean(record.allocationId);
    if (!record.completedAt && !canIdentifySewingRecordWithoutTime) {
      message.warning(progressActionModal.stage.key === 'cutting' ? '该条裁剪记录缺少录入时间，暂时无法删除' : '该条车缝领取记录缺少领取时间，暂时无法删除');
      return;
    }
    if (record.deletable === false) {
      message.warning(record.deleteBlockedReason || (progressActionModal.stage.key === 'cutting' ? '该条裁剪记录不允许删除' : '该条车缝领取记录不允许删除'));
      return;
    }
    const completedAtLabel = record.completedAt
      ? dayjs(record.completedAt).format('YYYY-MM-DD HH:mm:ss')
      : '未记录';
    if (progressActionModal.stage.key === 'cutting') {
      const isCuttingBed = record.source === 'CUTTING_SHEET_BED';
      Modal.confirm({
        title: '确认删除该条裁剪数据？',
        content: (
          <Space direction="vertical" size={4}>
            <span>{`床次 ${record.bedNumber ?? '-'}，${completedAtLabel} 录入，共 ${record.totalQty} ${progressActionModal.order?.unit ?? '件'}`}</span>
            {isCuttingBed && <span>将回退裁剪数量，并退回该床自动出库的用料。手工领料记录会保留。</span>}
          </Space>
        ),
        okText: '删除',
        okButtonProps: { danger: true },
        cancelText: '取消',
        onOk: async () => {
          try {
            await factoryOrdersApi.deleteCuttingRecord(progressActionModal.order!.orderId, {
              bedId: record.bedId,
              bedNumber: record.bedNumber,
              source: record.source,
              workOrderId: record.workOrderId,
              completedAt: record.completedAt!,
              items: record.items,
            });
          } catch (error) {
            if (!isCuttingBed) throw error;
            const friendlyError = buildFriendlyErrorFromUnknown(error);
            Modal.error({ title: '床次未删除', content: friendlyError.description ?? friendlyError.title });
            return;
          }
          message.success('裁剪数据已删除');
          await loadProgressStats(progressActionModal.order!.orderId, 'cutting');
          triggerReload();
        },
      });
      return;
    }
    if (progressActionModal.stage.key === 'sewing') {
      Modal.confirm({
        title: '确认删除该条车缝领取记录？',
        content: `领取时间：${completedAtLabel}；数量：${record.totalQty}`,
        okText: '删除',
        okButtonProps: { danger: true },
        cancelText: '取消',
        onOk: async () => {
          await factoryOrdersApi.deleteSewingRecord(progressActionModal.order!.orderId, {
            allocationId: record.allocationId,
            workOrderId: record.workOrderId,
            outsourcingOrderId: record.outsourcingOrderId,
            completedAt: record.completedAt!,
            items: record.items,
          });
          message.success('车缝领取记录已删除');
          await loadProgressStats(progressActionModal.order!.orderId, 'sewing');
          triggerReload();
        },
      });
    }
  }, [loadProgressStats, progressActionModal.order, progressActionModal.stage, triggerReload]);

  const handleOpenSewingTimeEdit = useCallback((record: AllocationHistoryRow) => {
    if (!record.allocationId && !record.completedAt) {
      message.warning('该条领取记录缺少领取时间，暂时无法修改');
      return;
    }
    setSewingTimeEditRecord(record);
    sewingTimeEditForm.setFieldsValue({ completedAt: record.completedAt ? dayjs(record.completedAt) : dayjs() });
  }, [sewingTimeEditForm]);

  const handleSubmitSewingTimeEdit = useCallback(async () => {
    if (!progressActionModal.order || !sewingTimeEditRecord?.completedAt) {
      return;
    }
    try {
      const values = await sewingTimeEditForm.validateFields();
      setSewingTimeEditSubmitting(true);
      await factoryOrdersApi.updateSewingRecordTime(progressActionModal.order.orderId, {
        allocationId: sewingTimeEditRecord.allocationId,
        workOrderId: sewingTimeEditRecord.workOrderId,
        outsourcingOrderId: sewingTimeEditRecord.outsourcingOrderId,
        completedAt: sewingTimeEditRecord.completedAt,
        newCompletedAt: values.completedAt.format('YYYY-MM-DDTHH:mm:ss'),
        items: sewingTimeEditRecord.items,
      });
      message.success('车缝领料时间已修改');
      setSewingTimeEditRecord(null);
      sewingTimeEditForm.resetFields();
      await loadProgressStats(progressActionModal.order.orderId, 'sewing');
      triggerReload();
    } catch (error) {
      if (error && typeof error === 'object' && 'errorFields' in error) {
        return;
      }
      console.error('failed to update sewing claim time', error);
      message.error(error instanceof Error ? error.message : '修改车缝领料时间失败');
    } finally {
      setSewingTimeEditSubmitting(false);
    }
  }, [loadProgressStats, progressActionModal.order, sewingTimeEditForm, sewingTimeEditRecord, triggerReload]);

  const handleCloseProgressActionModal = useCallback(() => {
    setProgressActionModal({ open: false, submitting: false });
    setAllocationCreateModalOpen(false);
    setAllocationCreateSubmitting(false);
    setSewingTimeEditRecord(null);
    setSewingTimeEditSubmitting(false);
    setProgressTabKey('stats');
    setProgressStats({ loading: false, rows: [] });
    setProgressNodeQuantities({});
    setAllocationColors([]);
    setAllocationSizes([]);
    setAllocationMatrix({});
    setAllocationHistoryRows([]);
    setCuttingSheetTarget(null);
    allocationCreateForm.resetFields();
    sewingTimeEditForm.resetFields();
    progressActionForm.resetFields();
  }, [allocationCreateForm, progressActionForm, sewingTimeEditForm]);

  const handleSubmitCreate = async () => {
    try {
      const values = await createForm.validateFields();
      if (!createColors.length || !createSizes.length) {
        message.warning('请选择颜色和尺码后再填写下单数量');
        return;
      }
      const lineItems = createColors.flatMap((color) => createSizes.map((size) => {
        const quantity = normalizeQtyValue(createMatrix[color]?.[size]);
        return {
          color,
          size,
          quantity,
        };
      })).filter((item) => item.quantity > 0);
      const totalQuantity = lineItems.reduce(
        (sum: number, item) => sum + item.quantity,
        0,
      );
      if (!lineItems.length || totalQuantity <= 0) {
        message.warning('请在颜色/尺码数量矩阵中至少填写一个大于 0 的数量');
        return;
      }
      setCreateSubmitting(true);
      const payload = {
        orderNo: values.orderNo,
        sourceSampleOrderId: pendingSampleProduceContext?.sampleOrderId,
        styleId: values.styleId,
        totalQuantity,
        unitPrice: values.unitPrice,
        expectedDelivery: values.expectedDelivery ? values.expectedDelivery.format('YYYY-MM-DD') : undefined,
        placedAt: values.placedAt
          ? values.placedAt.format('YYYY-MM-DDTHH:mm:ss')
          : dayjs().format('YYYY-MM-DDTHH:mm:ss'),
        status: values.overallStatus === 'completed' ? 'COMPLETED' : 'RELEASED',
        materialStatus: values.materialStatus,
        merchandiserId: values.merchandiserId,
        factoryId: values.factoryId,
        remarks: values.remarks,
        lines: lineItems,
      };
      const wasEditing = Boolean(editingOrderId);
      const savedDetail = editingOrderId
        ? await factoryOrdersApi.updateOrder(editingOrderId, payload)
        : await factoryOrdersApi.createOrder(payload);
      if (
        !editingOrderId
        && pendingSampleProduceContext?.sampleOrderId
        && pendingSampleProduceContext.sampleOrderStatus !== SampleStatusEnum.COMPLETED
      ) {
        await sampleOrderApi.updateStatus(
          pendingSampleProduceContext.sampleOrderId,
          SampleStatusEnum.PRODUCING,
          '转大货生产',
        );
      }
      message.success(wasEditing ? '工厂订单更新成功' : '工厂订单创建成功');
      const savedOrderId = savedDetail.order?.id || editingOrderId;
      const savedOrderCode = savedDetail.order?.orderNo || editingOrderCode || payload.orderNo || '';
      setPendingSampleProduceContext(null);
      handleCloseCreate();
      triggerReload();
      if (savedOrderId) {
        try {
          const materialDetail = await factoryOrdersApi.getMaterialDetail(savedOrderId);
          if (materialDetail.shortage) {
            setMaterialDetailRecord({
              orderId: String(savedOrderId),
              orderCode: savedOrderCode || materialDetail.orderNo,
              styleName: selectedStyleOption?.label,
              expectedDelivery: payload.expectedDelivery,
              materialStatus: payload.materialStatus,
              orderQuantity: totalQuantity,
            });
            setMaterialDetailData(materialDetail);
          } else if (!materialDetail.fullyConfigured) {
            message.warning(`订单已保存，但有 ${materialDetail.unconfiguredLineCount} 条颜色尺码尚未配置面辅料，暂时无法完整核算库存`);
          }
        } catch (materialError) {
          console.error('failed to check material stock after saving factory order', materialError);
          message.warning('订单已保存，但面辅料库存检查失败，请在订单列表中重新查看');
        }
      }
    } catch (error) {
      if (error && typeof error === 'object' && 'errorFields' in error) {
        return;
      }
      const errMsg = error instanceof Error ? error.message : '创建失败，请稍后重试';
      message.error(errMsg);
      console.error('failed to create factory order', error);
    } finally {
      setCreateSubmitting(false);
    }
  };

  const handleOpenImport = () => {
    setImportModal((prev) => ({ ...prev, open: true }));
  };

  const handleCloseImport = () => {
    setImportModal({ open: false, records: [], fileList: [], uploading: false });
  };

  const handleImportBeforeUpload = (file: RcFile) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const content = typeof reader.result === 'string' ? reader.result : '';
        const parsed = JSON.parse(content);
        const normalized: ImportRecord[] = Array.isArray(parsed)
          ? parsed
              .map((item) => ({
                orderNo: String(item.orderNo ?? '').trim(),
                styleId: Number(item.styleId),
                merchandiserId: item.merchandiserId ? Number(item.merchandiserId) : undefined,
                factoryId: item.factoryId ? Number(item.factoryId) : undefined,
                totalQuantity: Number(item.totalQuantity ?? 0),
                unitPrice: Number(item.unitPrice),
                expectedDelivery: item.expectedDelivery,
                status: item.status,
                materialStatus: item.materialStatus,
                remarks: item.remarks,
              }))
              .filter((record) => record.orderNo
                && Number.isFinite(record.styleId)
                && Number.isFinite(record.totalQuantity)
                && record.totalQuantity > 0
                && Number.isFinite(record.unitPrice)
                && record.unitPrice >= 0)
          : [];
        if (!normalized.length) {
          throw new Error('文件内容为空或格式不正确');
        }
        setImportModal((prev) => ({
          ...prev,
          records: normalized,
          fileList: [{ uid: file.uid, name: file.name, status: 'done' }],
          error: undefined,
        }));
      } catch (error) {
        const messageText = error instanceof Error ? error.message : '无法解析文件内容';
        setImportModal((prev) => ({ ...prev, error: messageText, records: [], fileList: [] }));
      }
    };
    reader.readAsText(file, 'utf-8');
    return false;
  };

  const handleConfirmImport = async () => {
    if (!importModal.records.length) {
      message.warning('请先上传包含订单数据的 JSON 文件');
      return;
    }
    setImportModal((prev) => ({ ...prev, uploading: true }));
    try {
      const result = await factoryOrdersApi.importOrders({ orders: importModal.records });
      message.success(`导入完成：新增 ${result.created} 条，更新 ${result.updated} 条`);
      handleCloseImport();
      triggerReload();
      if (result.materialWarnings?.length) {
        const shortageCount = result.materialWarnings.filter((item) => item.shortage).length;
        const unconfiguredCount = result.materialWarnings.filter((item) => !item.fullyConfigured).length;
        Modal.warning({
          title: '导入订单面辅料检查结果',
          width: 620,
          content: (
            <Space direction="vertical" size={8} style={{ width: '100%' }}>
              {shortageCount ? <div>{shortageCount} 张订单存在面辅料缺口，请在工厂订单列表打开“面辅料明细”处理。</div> : null}
              {unconfiguredCount ? <div>{unconfiguredCount} 张订单缺少可核算的颜色尺码面辅料配置，系统未猜测用量。</div> : null}
              <div>涉及订单：{result.materialWarnings.map((item) => item.orderNo).join('、')}</div>
            </Space>
          ),
          okText: '知道了',
        });
      }
    } catch (error) {
      console.error('failed to import factory orders', error);
      message.error('导入失败，请稍后重试');
      setImportModal((prev) => ({ ...prev, uploading: false }));
    }
  };

  const handleOpenStatusModal = () => {
    if (!selectedOrderIds.length) {
      message.warning('请先勾选需要设置状态的订单');
      return;
    }
    setStatusModalOpen(true);
  };

  const handleSubmitStatus = async () => {
    try {
      const values = await statusForm.validateFields();
      setStatusSubmitting(true);
      await factoryOrdersApi.batchUpdateStatus({
        orderIds: selectedOrderIds,
        status: values.overallStatus
          ? (values.overallStatus === 'completed' ? 'COMPLETED' : 'RELEASED')
          : undefined,
        materialStatus: values.materialStatus,
        completedQuantity: values.completedQuantity,
        note: values.note,
      });
      message.success('批量更新状态成功');
      setStatusModalOpen(false);
      statusForm.resetFields();
      triggerReload();
    } catch (error) {
      if (error instanceof Error) {
        message.error(error.message);
      } else if (error && typeof error === 'object' && 'errorFields' in error) {
        // 表单校验错误，忽略
      } else {
        console.error('failed to batch update factory order status', error);
        message.error('批量更新状态失败，请稍后重试');
      }
    } finally {
      setStatusSubmitting(false);
    }
  };

  useEffect(() => {
    if (loadingCards || loadingTable) {
      return;
    }
    if (!cardOrders.length && !tableOrders.length) {
      setSelectedOrderIds([]);
      return;
    }
    setSelectedOrderIds((prev) => {
      const validIds = new Set([
        ...cardOrders.map((order) => order.id),
        ...tableOrders.map((record) => record.id),
      ]);
      return prev.filter((id) => validIds.has(id));
    });
  }, [cardOrders, tableOrders, loadingCards, loadingTable]);

  const mergedStatusTabs = useMemo<FactoryOrderStatusSummary[]>(
    () => statusTabDefaults.map((defaultTab) => {
      const tab = statusTabs.find((item) => item.key === defaultTab.key);
      return tab ?? {
        key: defaultTab.key,
        label: defaultTab.label,
        styles: 0,
        orders: 0,
        quantity: 0,
      };
    }),
    [statusTabs],
  );

  const statusFilterOptions = useMemo(
    () => {
      const completedOrders = mergedStatusTabs
        .filter((tab) => tab.key === 'COMPLETED' || tab.key === 'CANCELLED')
        .reduce((sum, tab) => sum + tab.orders, 0);
      const unfinishedOrders = mergedStatusTabs
        .filter((tab) => tab.key !== 'COMPLETED' && tab.key !== 'CANCELLED')
        .reduce((sum, tab) => sum + tab.orders, 0);
      const totalOrders = mergedStatusTabs.reduce((sum, tab) => sum + tab.orders, 0);
      return [
        { label: `全部（${totalOrders}）`, value: 'all' },
        { label: `未完成（${unfinishedOrders}）`, value: 'unfinished' },
        { label: `已完成（${completedOrders}）`, value: 'completed' },
      ] as Array<{ label: string; value: OverallStatus }>;
    },
    [mergedStatusTabs],
  );

  const viewOptions = useMemo(() => [
    { label: <span><AppstoreOutlined /> 卡片</span>, value: 'card' },
    { label: <span><TableOutlined /> 列表</span>, value: 'table' },
  ], []);

  const tableColumns: ColumnsType<FactoryOrderTableRow> = useMemo(() => [
    {
      title: '订单号',
      dataIndex: 'orderCode',
      width: 200,
      fixed: 'left',
      render: (value: string, record) => (
        <Space size={4}>
          <span>{value}</span>
          {(() => {
            const meta = getOverallStatusMeta(record.isCompleted, record.statusKey);
            return <Tag color={meta.color}>{meta.label}</Tag>;
          })()}
        </Space>
      ),
    },
    { title: '款号', dataIndex: 'styleCode', width: 135 },
    { title: '款名', dataIndex: 'styleName', width: 165, ellipsis: true },
    {
      title: '备注',
      dataIndex: 'remarks',
      width: 200,
      ellipsis: true,
      render: (value?: string) => value || '—',
    },
    {
      title: '下单数量',
      dataIndex: 'orderQuantity',
      width: 95,
      align: 'right',
      render: (value: number, record) => `${value.toLocaleString()} ${record.unit ?? '件'}`,
    },
    {
      title: '物料状态',
      dataIndex: 'materialStatus',
      width: 105,
      render: (value: string) =>
        value && value !== 'PENDING' ? <Tag color={getMaterialTagColor(value)}>{getMaterialStatusLabel(value)}</Tag> : '-',
    },
    {
      title: '生产进度',
      dataIndex: 'productionPercent',
      width: 135,
      render: (_value: number, record) => (
        <div className="factory-orders-table-progress">
          <Progress percent={record.productionPercent} showInfo={false} size="small" />
          <Text type="secondary" style={{ fontSize: 12 }}>{record.productionStage}</Text>
        </div>
      ),
    },
    { title: '下单日期', dataIndex: 'orderDate', width: 105 },
    { title: '预计交货日期', dataIndex: 'expectedDelivery', width: 125 },
    { title: '跟单员', dataIndex: 'merchandiser', width: 100 },
    {
      title: '操作',
      dataIndex: 'actions',
      fixed: 'right',
      width: 190,
      render: (_value, record) => (
        <Space size={[4, 0]} wrap>
          <Button
            type="link"
            size="small"
            onClick={() => void handleOpenMaterialDetail({
              orderId: record.id,
              orderCode: record.orderCode,
              styleCode: record.styleCode,
              styleName: record.styleName,
              expectedDelivery: record.expectedDelivery,
              materialStatus: record.materialStatus,
              orderQuantity: record.orderQuantity,
              unit: record.unit,
              productionStage: record.productionStage,
            })}
          >
            面辅料明细
          </Button>
          <Button
            type="link"
            size="small"
            onClick={() => void handleOpenCostDetail({
              orderId: record.id,
              orderCode: record.orderCode,
              styleCode: record.styleCode,
              styleName: record.styleName,
              expectedDelivery: record.expectedDelivery,
              materialStatus: record.materialStatus,
              orderQuantity: record.orderQuantity,
              unit: record.unit,
              productionStage: record.productionStage,
            })}
          >
            大货成本
          </Button>
          <Button
            type="link"
            size="small"
            onClick={() => void handleCopyOrder({
              orderId: record.id,
              orderCode: record.orderCode,
              styleCode: record.styleCode,
              styleName: record.styleName,
              expectedDelivery: record.expectedDelivery,
              materialStatus: record.materialStatus,
              orderQuantity: record.orderQuantity,
              unit: record.unit,
              productionStage: record.productionStage,
            })}
          >
            复制
          </Button>
          <Button
            type="link"
            size="small"
            onClick={() => handleOpenPrintPreview({
              orderId: record.id,
              orderCode: record.orderCode,
              styleCode: record.styleCode,
              styleName: record.styleName,
              expectedDelivery: record.expectedDelivery,
              materialStatus: record.materialStatus,
              orderQuantity: record.orderQuantity,
              unit: record.unit,
              productionStage: record.productionStage,
            })}
          >
            打印
          </Button>
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            onClick={() => void handleEditOrder({
              orderId: record.id,
              orderCode: record.orderCode,
              styleCode: record.styleCode,
              styleName: record.styleName,
              expectedDelivery: record.expectedDelivery,
              materialStatus: record.materialStatus,
              orderQuantity: record.orderQuantity,
              unit: record.unit,
              productionStage: record.productionStage,
            })}
          >
            编辑
          </Button>
          <Button
            type="link"
            size="small"
            danger
            icon={<DeleteOutlined />}
            onClick={() => handleDeleteOrder({
              orderId: record.id,
              orderCode: record.orderCode,
              styleCode: record.styleCode,
              styleName: record.styleName,
              expectedDelivery: record.expectedDelivery,
              materialStatus: record.materialStatus,
              orderQuantity: record.orderQuantity,
              unit: record.unit,
              productionStage: record.productionStage,
              deletable: record.deletable,
              deleteBlockedReason: record.deleteBlockedReason,
            })}
          >
            删除
          </Button>
        </Space>
      ),
    },
  ], [handleCopyOrder, handleDeleteOrder, handleEditOrder, handleOpenCostDetail, handleOpenMaterialDetail, handleOpenPrintPreview]);

  const rowSelection = useMemo(() => ({
    selectedRowKeys: selectedOrderIds,
    onChange: (keys: React.Key[]) => setSelectedOrderIds(keys.map(String)),
  }), [selectedOrderIds]);

  const selectedStyleOption = useMemo(
    () => styleOptions.find((item) => item.value === Number(selectedCreateStyleId)),
    [selectedCreateStyleId, styleOptions],
  );
  const createColorOptions = useMemo(
    () => (selectedStyleOption?.colors ?? []).map((color) => ({ label: color, value: color })),
    [selectedStyleOption],
  );
  const createSizeOptions = useMemo(
    () => (selectedStyleOption?.sizes ?? []).map((size) => ({ label: size, value: size })),
    [selectedStyleOption],
  );
  const createRowTotals = useMemo(
    () => createColors.reduce<Record<string, number>>((acc, color) => {
      acc[color] = createSizes.reduce((sum, size) => sum + normalizeQtyValue(createMatrix[color]?.[size]), 0);
      return acc;
    }, {}),
    [createColors, createMatrix, createSizes],
  );
  const createColumnTotals = useMemo(
    () => createSizes.reduce<Record<string, number>>((acc, size) => {
      acc[size] = createColors.reduce((sum, color) => sum + normalizeQtyValue(createMatrix[color]?.[size]), 0);
      return acc;
    }, {}),
    [createColors, createMatrix, createSizes],
  );
  const createGrandTotal = useMemo(
    () => Object.values(createColumnTotals).reduce((sum, value) => sum + value, 0),
    [createColumnTotals],
  );
  const allocationCapacityMatrix = useMemo(
    () => progressStats.rows.reduce<Record<string, Record<string, number>>>((matrix, row) => {
      if (!matrix[row.color]) {
        matrix[row.color] = {};
      }
      matrix[row.color][row.size] = isCuttingProgressStage ? row.orderedQty : row.cuttingQty;
      return matrix;
    }, {}),
    [isCuttingProgressStage, progressStats.rows],
  );
  const allocationRowTotals = useMemo(
    () => allocationColors.reduce<Record<string, number>>((acc, color) => {
      acc[color] = allocationSizes.reduce((sum, size) => sum + normalizeQtyValue(allocationMatrix[color]?.[size]), 0);
      return acc;
    }, {}),
    [allocationColors, allocationMatrix, allocationSizes],
  );
  const allocationColumnTotals = useMemo(
    () => allocationSizes.reduce<Record<string, number>>((acc, size) => {
      acc[size] = allocationColors.reduce((sum, color) => sum + normalizeQtyValue(allocationMatrix[color]?.[size]), 0);
      return acc;
    }, {}),
    [allocationColors, allocationMatrix, allocationSizes],
  );
  const allocationGrandTotal = useMemo(
    () => Object.values(allocationColumnTotals).reduce((sum, value) => sum + value, 0),
    [allocationColumnTotals],
  );
  const orderedTotal = useMemo(
    () => progressStats.rows.reduce((sum, row) => sum + row.orderedQty, 0),
    [progressStats.rows],
  );
  const cuttingCompletedTotalFromRows = useMemo(
    () => progressStats.rows.reduce((sum, row) => sum + row.cuttingQty, 0),
    [progressStats.rows],
  );
  const sewingAllocatedTotalFromRows = useMemo(
    () => progressStats.rows.reduce((sum, row) => sum + row.sewingQty, 0),
    [progressStats.rows],
  );
  const sewingCompletedTotalFromRows = useMemo(
    () => progressStats.rows.reduce((sum, row) => sum + row.sewingCompletedQty, 0),
    [progressStats.rows],
  );
  const allocationDisplayColors = useMemo(() => {
    if (allocationColors.length > 0) {
      return allocationColors;
    }
    const historyColors = allocationHistoryRows.flatMap((row) => row.items.map((item) => item.color));
    return sortColorValues(historyColors);
  }, [allocationColors, allocationHistoryRows]);
  const allocationDisplaySizes = useMemo(() => {
    if (allocationSizes.length > 0) {
      return allocationSizes;
    }
    const historySizes = allocationHistoryRows.flatMap((row) => row.items.map((item) => item.size));
    return sortSizeValues(historySizes);
  }, [allocationHistoryRows, allocationSizes]);
  const statsDisplayColors = useMemo(
    () => sortColorValues(progressStats.rows.map((row) => row.color)),
    [progressStats.rows],
  );
  const statsDisplaySizes = useMemo(
    () => sortSizeValues(progressStats.rows.map((row) => row.size)),
    [progressStats.rows],
  );
  const statsDoneMatrix = useMemo(
    () =>
      progressStats.rows.reduce<Record<string, Record<string, number>>>((matrix, row) => {
        if (!matrix[row.color]) {
          matrix[row.color] = {};
        }
        const doneQty = progressActionModal.stage?.key === 'sewing' ? row.sewingCompletedQty : row.cuttingQty;
        matrix[row.color][row.size] = doneQty;
        return matrix;
      }, {}),
    [progressActionModal.stage?.key, progressStats.rows],
  );
  const statsSecondaryMatrix = useMemo(
    () =>
      progressStats.rows.reduce<Record<string, Record<string, number>>>((matrix, row) => {
        if (!matrix[row.color]) {
          matrix[row.color] = {};
        }
        matrix[row.color][row.size] = isCuttingProgressStage ? row.orderedQty : row.sewingQty;
        return matrix;
      }, {}),
    [isCuttingProgressStage, progressStats.rows],
  );
  const statsCapacityMatrix = useMemo(
    () =>
      progressStats.rows.reduce<Record<string, Record<string, number>>>((matrix, row) => {
        if (!matrix[row.color]) {
          matrix[row.color] = {};
        }
        matrix[row.color][row.size] = isCuttingProgressStage ? row.orderedQty : row.cuttingQty;
        return matrix;
      }, {}),
    [isCuttingProgressStage, progressStats.rows],
  );
  const statsDoneRowTotals = useMemo(
    () =>
      statsDisplayColors.reduce<Record<string, number>>((acc, color) => {
        acc[color] = statsDisplaySizes.reduce((sum, size) => sum + (statsDoneMatrix[color]?.[size] ?? 0), 0);
        return acc;
      }, {}),
    [statsDisplayColors, statsDisplaySizes, statsDoneMatrix],
  );
  const statsCapacityRowTotals = useMemo(
    () =>
      statsDisplayColors.reduce<Record<string, number>>((acc, color) => {
        acc[color] = statsDisplaySizes.reduce((sum, size) => sum + (statsCapacityMatrix[color]?.[size] ?? 0), 0);
        return acc;
      }, {}),
    [statsCapacityMatrix, statsDisplayColors, statsDisplaySizes],
  );
  const statsDoneColumnTotals = useMemo(
    () =>
      statsDisplaySizes.reduce<Record<string, number>>((acc, size) => {
        acc[size] = statsDisplayColors.reduce((sum, color) => sum + (statsDoneMatrix[color]?.[size] ?? 0), 0);
        return acc;
      }, {}),
    [statsDisplayColors, statsDisplaySizes, statsDoneMatrix],
  );
  const statsCapacityColumnTotals = useMemo(
    () =>
      statsDisplaySizes.reduce<Record<string, number>>((acc, size) => {
        acc[size] = statsDisplayColors.reduce((sum, color) => sum + (statsCapacityMatrix[color]?.[size] ?? 0), 0);
        return acc;
      }, {}),
    [statsCapacityMatrix, statsDisplayColors, statsDisplaySizes],
  );
  const statsDoneTotal = useMemo(
    () => Object.values(statsDoneColumnTotals).reduce((sum, value) => sum + value, 0),
    [statsDoneColumnTotals],
  );
  const statsSecondaryRowTotals = useMemo(
    () =>
      statsDisplayColors.reduce<Record<string, number>>((acc, color) => {
        acc[color] = statsDisplaySizes.reduce((sum, size) => sum + (statsSecondaryMatrix[color]?.[size] ?? 0), 0);
        return acc;
      }, {}),
    [statsDisplayColors, statsDisplaySizes, statsSecondaryMatrix],
  );
  const statsSecondaryColumnTotals = useMemo(
    () =>
      statsDisplaySizes.reduce<Record<string, number>>((acc, size) => {
        acc[size] = statsDisplayColors.reduce((sum, color) => sum + (statsSecondaryMatrix[color]?.[size] ?? 0), 0);
        return acc;
      }, {}),
    [statsDisplayColors, statsDisplaySizes, statsSecondaryMatrix],
  );
  const statsSecondaryTotal = useMemo(
    () => Object.values(statsSecondaryColumnTotals).reduce((sum, value) => sum + value, 0),
    [statsSecondaryColumnTotals],
  );
  const allocationCapacityRowTotals = useMemo(
    () =>
      allocationDisplayColors.reduce<Record<string, number>>((acc, color) => {
        acc[color] = allocationDisplaySizes.reduce((sum, size) => sum + (allocationCapacityMatrix[color]?.[size] ?? 0), 0);
        return acc;
      }, {}),
    [allocationCapacityMatrix, allocationDisplayColors, allocationDisplaySizes],
  );
  const allocationCapacityColumnTotals = useMemo(
    () =>
      allocationDisplaySizes.reduce<Record<string, number>>((acc, size) => {
        acc[size] = allocationDisplayColors.reduce((sum, color) => sum + (allocationCapacityMatrix[color]?.[size] ?? 0), 0);
        return acc;
      }, {}),
    [allocationCapacityMatrix, allocationDisplayColors, allocationDisplaySizes],
  );
  const allocationHistoryMatrix = useMemo(
    () =>
      allocationHistoryRows.reduce<Record<string, Record<string, number>>>((matrix, row) => {
        row.items.forEach((item) => {
          if (!matrix[item.color]) {
            matrix[item.color] = {};
          }
          matrix[item.color][item.size] = (matrix[item.color][item.size] ?? 0) + item.quantity;
        });
        return matrix;
      }, {}),
    [allocationHistoryRows],
  );
  const allocationHistoryTotal = useMemo(
    () => allocationHistoryRows.reduce((sum, row) => sum + row.totalQty, 0),
    [allocationHistoryRows],
  );
  const cuttingCompletedTotal = cuttingCompletedTotalFromRows;
  const sewingAllocatedTotal = sewingAllocatedTotalFromRows;
  const sewingCompletedTotal = sewingCompletedTotalFromRows;
  const allocationCapacityTotal = isCuttingProgressStage ? orderedTotal : cuttingCompletedTotal;
  const allocationRemainingTotal = Math.max(allocationCapacityTotal - allocationHistoryTotal, 0);
  const progressPercentLabel = isCuttingProgressStage ? '裁床进度' : '车缝进度';
  const progressPercentValue = formatProgressPercent(
    isCuttingProgressStage ? cuttingCompletedTotal : sewingCompletedTotal,
    orderedTotal,
  );
  const statsPrimaryLabel = isCuttingProgressStage ? '已裁' : '已完成';
  const statsSecondaryLabel = isCuttingProgressStage ? undefined : '已领取';
  const statsCapacityLabel = isCuttingProgressStage ? '下单量' : '裁床已完成';
  const renderCardView = () => (
    <FactoryOrderCardList
      loading={loadingCards}
      orders={cardOrders}
      total={cardTotal}
      page={cardPage}
      pageSize={cardPageSize}
      hasFilters={hasFilters}
      selectedOrderIds={selectedOrderIds}
      onToggleOrder={handleToggleOrder}
      onPageChange={(page, size) => {
        setCardPage(page);
        if (size) {
          setCardPageSize(size);
        }
      }}
      onOpenMaterialDetail={(record) => void handleOpenMaterialDetail(record)}
      onOpenCostDetail={(record) => void handleOpenCostDetail(record)}
      onCopyOrder={(record) => void handleCopyOrder(record)}
      onEditOrder={(record) => void handleEditOrder(record)}
      onDeleteOrder={handleDeleteOrder}
      onOpenPrintPreview={handleOpenPrintPreview}
      onOpenProgressAction={handleOpenProgressAction}
    />
  );

  const renderTableView = () => {
    if (!loadingTable && tableOrders.length === 0) {
      return <Empty description={hasFilters ? '未找到匹配的工厂订单' : '暂无工厂订单'} />;
    }

    return (
      <Table<FactoryOrderTableRow>
        bordered
        rowKey={(record) => record.id}
        columns={tableColumns}
        dataSource={tableOrders}
        loading={loadingTable}
        rowSelection={rowSelection}
        pagination={{
          current: tablePage,
          pageSize: tablePageSize,
          total: tableTotal,
          showQuickJumper: true,
          showSizeChanger: true,
          pageSizeOptions: ['10', '20', '40'],
          showTotal: (total, range) => `${range[0]}-${range[1]} / 共 ${total} 单`,
          onChange: (page, size) => {
            setTablePage(page);
            if (size) {
              setTablePageSize(size);
            }
          },
        }}
        scroll={{ x: 1600 }}
      />
    );
  };

  return (
    <div className="factory-orders-page">
      <section className="factory-orders-page-header">
        <div className="factory-orders-page-heading">
          <div className="factory-orders-page-title">工厂订单</div>
          <div className="factory-orders-summary-cards">
            {(loadingSummary && metrics.length === 0 ? Array.from({ length: 4 }).map((_, index) => ({
              key: `loading-${index}`,
              label: '加载中',
              primaryValue: '—',
            })) : metrics).map((metric: FactoryOrderMetric | { key: string; label: string; primaryValue: string }) => (
              <div
                key={metric.key}
                className={`factory-orders-summary-card${'tone' in metric && metric.tone === 'warning' ? ' warning' : ''}`}
              >
                <div className="factory-orders-summary-label">{metric.label}</div>
                <div className="factory-orders-summary-value">{metric.primaryValue}</div>
                {'secondaryValue' in metric && metric.secondaryValue ? (
                  <div className="factory-orders-summary-meta">{metric.secondaryValue}</div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </section>

      <Card className="factory-orders-panel">
        <div className="factory-orders-toolbar">
          <div className="factory-orders-action-row">
            <Space size={8} wrap>
              <Button type="primary" icon={<PlusOutlined />} onClick={() => handleOpenCreate()}>新建</Button>
              <Button icon={<ImportOutlined />} onClick={handleOpenImport}>导入</Button>
              <Button icon={<ExportOutlined />} loading={exporting} onClick={() => handleExport(false)}>导出</Button>
              <Button icon={<DownloadOutlined />} loading={exporting} onClick={() => handleExport(true)}>导出所选</Button>
              <Button icon={<SettingOutlined />} onClick={handleOpenStatusModal}>设置状态</Button>
            </Space>
            <div className="factory-orders-view-switch">
              <Segmented options={viewOptions} value={viewMode} onChange={(value) => setViewMode(value as ViewMode)} />
            </div>
          </div>
          <div className="factory-orders-query-row">
            <Select
              className="factory-orders-status-select"
              options={statusFilterOptions}
              value={displayedStatus}
              placeholder="完成状态"
              onSelect={(value) => {
                setActiveStatus(value as OverallStatus);
                setOrderFilters((filters) => filters.orderStatus ? { ...filters, orderStatus: undefined } : filters);
                resetPagination();
              }}
            />
            <Select
              className="factory-orders-sort-select"
              options={sortOptions}
              value={sortKey}
              onChange={(value) => {
                setSortKey(value);
                resetPagination();
              }}
            />
            <SearchField
              allowClear
              placeholder="搜索订单号、款号、款名、跟单员"
              enterButton
              value={searchValue}
              onSearch={handleSearch}
              onChange={handleSearchChange}
              className="factory-orders-search-field"
              testId="factory-orders-search-input"
            />
            <OrderFiltersPanel value={orderFilters} onApply={handleApplyFilters} />
            <Button onClick={() => {
              setSearchValue('');
              setAppliedKeyword('');
              setSortKey(DEFAULT_FACTORY_ORDER_SORT);
              setActiveStatus('unfinished');
              handleApplyFilters({});
            }}>
              重置
            </Button>
            <Button icon={<ReloadOutlined />} onClick={handleRefresh}>刷新</Button>
          </div>
        </div>

        <div className="factory-orders-selection-row">
          <Checkbox
            indeterminate={indeterminate}
            checked={allVisibleSelected}
            onChange={handleToggleVisible}
          >
            仅勾选当前视图列表
          </Checkbox>
          <div className="factory-orders-legend" aria-label="生产进度图例">
            <span><i className="completed" />已完成</span>
            <span><i className="partial" />进行中</span>
            <span><i className="pending" />待处理</span>
            <span><i className="overcut" />异常</span>
            <Text type="secondary">
              {statusFilterOptions.find((item) => item.value === displayedStatus)?.label ?? displayedStatus}
            </Text>
          </div>
        </div>

        <div className="factory-orders-content">
          {viewMode === 'card' ? renderCardView() : renderTableView()}
        </div>
      </Card>

      <CreateOrderModal
        open={createModalOpen}
        title={editingOrderId ? `编辑工厂订单${editingOrderCode ? ` - ${editingOrderCode}` : ''}` : '新建工厂订单'}
        okText={editingOrderId ? '保存' : '创建'}
        isEditing={Boolean(editingOrderId)}
        confirmLoading={createSubmitting}
        onCancel={handleCloseCreate}
        onOk={handleSubmitCreate}
        form={createForm}
        createOptionsLoading={createOptionsLoading}
        styleSearchLoading={styleSearchLoading}
        styleOptions={styleOptions}
        factoryOptions={factoryOptions}
        merchandiserOptions={merchandiserOptions}
        selectedStyleOption={selectedStyleOption}
        createStyleMaterials={createStyleMaterials}
        createColors={createColors}
        createSizes={createSizes}
        createColorOptions={createColorOptions}
        createSizeOptions={createSizeOptions}
        createMatrix={createMatrix}
        createRowTotals={createRowTotals}
        createColumnTotals={createColumnTotals}
        createGrandTotal={createGrandTotal}
        onCreateColorsChange={handleCreateColorsChange}
        onCreateSizesChange={handleCreateSizesChange}
        onCreateMatrixQtyChange={handleCreateMatrixQtyChange}
        onStyleSearch={handleStyleSearch}
      />

      <ImportOrdersModal
        state={importModal}
        onCancel={handleCloseImport}
        onOk={handleConfirmImport}
        onBeforeUpload={handleImportBeforeUpload}
        onRemove={() => setImportModal((prev) => ({ ...prev, fileList: [], records: [] }))}
      />

      <Modal
        title="退回裁剪为未完成"
        zIndex={1100}
        forceRender
        open={reopenCuttingOpen}
        confirmLoading={reopenCuttingSubmitting}
        okText="确认退回"
        cancelText="取消"
        onCancel={() => { if (!reopenCuttingSubmitting) setReopenCuttingOpen(false); }}
        onOk={async () => {
          if (!progressActionModal.order || reopenCuttingSubmitting) return;
          try {
            const { reason } = await reopenCuttingForm.validateFields();
            setReopenCuttingSubmitting(true);
            await factoryOrdersApi.reopenCutting(progressActionModal.order.orderId, reason.trim());
            message.success('裁剪已退回未完成，可继续修改裁床数据');
            setReopenCuttingOpen(false);
            handleCloseProgressActionModal();
            triggerReload();
          } catch (error) {
            if (error && typeof error === 'object' && 'errorFields' in error) return;
            if (!(error && typeof error === 'object' && 'response' in error)) message.error('退回失败，请稍后重试');
          } finally {
            setReopenCuttingSubmitting(false);
          }
        }}
      >
        <p>关联的已完成裁床单将恢复为进行中。已有床次、已裁数量、用料和车缝记录会保留，修改后可再次完成裁床。</p>
        <Form form={reopenCuttingForm} layout="vertical">
          <Form.Item name="reason" label="退回原因" rules={[{ required: true, whitespace: true, message: '请填写退回原因' }, { max: 500, message: '退回原因最多500字' }]}>
            <Input.TextArea rows={3} maxLength={500} showCount placeholder="请说明操作错误及需要修改的内容" />
          </Form.Item>
        </Form>
      </Modal>
      <ProgressActionModal
        canReopenCutting={canReopenCutting && !progressStats.loading}
        onReopenCutting={() => { reopenCuttingForm.resetFields(); setReopenCuttingOpen(true); }}
        state={progressActionModal}
        form={progressActionForm}
        tabKey={progressTabKey}
        inOutTabKey={inOutTabKey}
        inOutData={inOutData}
        stats={progressStats}
        width={progressModalWidth}
        isWideProgressStage={isWideProgressStage}
        isInOutProgressStage={isInOutProgressStage}
        isInOutStageCompleted={inOutStageCompleted}
        isCuttingProgressStage={isCuttingProgressStage}
        isSewingProgressStage={isSewingProgressStage}
        orderedTotal={orderedTotal}
        cuttingCompletedTotal={cuttingCompletedTotal}
        sewingAllocatedTotal={sewingAllocatedTotal}
        sewingCompletedTotal={sewingCompletedTotal}
        sewingCompletionMode={progressNodeQuantities.sewingCompletionMode}
        upstreamShortCutReason={progressNodeQuantities.upstreamShortCutReason}
        allocationRemainingTotal={allocationRemainingTotal}
        allocationCapacityTotal={allocationCapacityTotal}
        progressPercentLabel={progressPercentLabel}
        progressPercentValue={progressPercentValue}
        statsPrimaryLabel={statsPrimaryLabel}
        statsSecondaryLabel={statsSecondaryLabel}
        statsCapacityLabel={statsCapacityLabel}
        statsDisplayColors={statsDisplayColors}
        statsDisplaySizes={statsDisplaySizes}
        statsDoneMatrix={statsDoneMatrix}
        statsSecondaryMatrix={statsSecondaryMatrix}
        statsCapacityMatrix={statsCapacityMatrix}
        statsDoneRowTotals={statsDoneRowTotals}
        statsSecondaryRowTotals={statsSecondaryRowTotals}
        statsCapacityRowTotals={statsCapacityRowTotals}
        statsDoneColumnTotals={statsDoneColumnTotals}
        statsSecondaryColumnTotals={statsSecondaryColumnTotals}
        statsCapacityColumnTotals={statsCapacityColumnTotals}
        statsDoneTotal={statsDoneTotal}
        statsSecondaryTotal={statsSecondaryTotal}
        allocationHistoryRows={allocationHistoryRows}
        allocationDisplayColors={allocationDisplayColors}
        allocationDisplaySizes={allocationDisplaySizes}
        allocationCapacityMatrix={allocationCapacityMatrix}
        allocationCapacityRowTotals={allocationCapacityRowTotals}
        allocationCapacityColumnTotals={allocationCapacityColumnTotals}
        factoryOptions={factoryOptions}
        outsourceStatusByOrderId={outsourceStatusByOrderId}
        cuttingSheetTarget={cuttingSheetTarget}
        inOutPendingLabel={inOutPendingLabel}
        inOutDoneLabel={inOutDoneLabel}
        inOutDetailLabel={inOutDetailLabel}
        onCancel={handleCloseProgressActionModal}
        onSubmit={handleSubmitProgressAction}
        onTabChange={setProgressTabKey}
        onInOutTabChange={setInOutTabKey}
        onOpenAllocationCreate={handleOpenAllocationCreate}
        onNavigateToCurrentCuttingSheet={handleNavigateToCurrentCuttingSheet}
        onNavigateToCuttingSheet={handleNavigateToCuttingSheet}
        onNavigateToOutsourceOrder={handleNavigateToOutsourceOrder}
        onEditAllocationTime={handleOpenSewingTimeEdit}
        onDeleteAllocationRecord={handleDeleteAllocationRecord}
      />

      <AllocationCreateModal
        open={allocationCreateModalOpen}
        isCuttingProgressStage={isCuttingProgressStage}
        unit={progressActionModal.order?.unit}
        submitting={allocationCreateSubmitting}
        form={allocationCreateForm}
        factoryOptions={factoryOptions}
        allocationHistoryTotal={allocationHistoryTotal}
        allocationCapacityTotal={allocationCapacityTotal}
        orderedTotal={orderedTotal}
        cuttingCompletedTotal={cuttingCompletedTotal}
        allocationGrandTotal={allocationGrandTotal}
        allocationColors={allocationColors}
        allocationSizes={allocationSizes}
        allocationCapacityMatrix={allocationCapacityMatrix}
        allocationHistoryMatrix={allocationHistoryMatrix}
        allocationMatrix={allocationMatrix}
        allocationRowTotals={allocationRowTotals}
        allocationColumnTotals={allocationColumnTotals}
        onCancel={() => {
          setAllocationCreateModalOpen(false);
          setAllocationCreateSubmitting(false);
          allocationCreateForm.resetFields();
        }}
        onOk={handleSubmitAllocationCreate}
        onOpenFactoryGuide={handleOpenFactoryGuide}
        onLoadRemainingAllocation={handleLoadRemainingAllocation}
        onAllocationMatrixQtyChange={handleAllocationMatrixQtyChange}
      />

      <Modal
        open={Boolean(sewingTimeEditRecord)}
        title="修改车缝领料时间"
        onCancel={() => {
          setSewingTimeEditRecord(null);
          setSewingTimeEditSubmitting(false);
          sewingTimeEditForm.resetFields();
        }}
        onOk={() => void handleSubmitSewingTimeEdit()}
        confirmLoading={sewingTimeEditSubmitting}
        destroyOnHidden
      >
        <Form form={sewingTimeEditForm} layout="vertical">
          <Form.Item
            label="领料时间"
            name="completedAt"
            rules={[{ required: true, message: '请选择领料时间' }]}
          >
            <DatePicker
              showTime
              style={{ width: '100%' }}
              format="YYYY-MM-DD HH:mm:ss"
              inputReadOnly={false}
              data-testid="sewing-claim-time-edit"
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={statusModalOpen}
        title="批量设置状态"
        onCancel={() => setStatusModalOpen(false)}
        onOk={handleSubmitStatus}
        confirmLoading={statusSubmitting}
        destroyOnHidden
      >
        <Form form={statusForm} layout="vertical">
          <Form.Item label="整体状态" name="overallStatus">
            <Select allowClear options={overallStatusOptions} placeholder="请选择需要设置的整体状态" />
          </Form.Item>
          <Form.Item label="物料状态" name="materialStatus">
            <Select allowClear options={materialStatusOptions} placeholder="请选择物料状态" />
          </Form.Item>
          <Form.Item label="已完成数量" name="completedQuantity">
            <InputNumber min={0} style={{ width: '100%' }} placeholder="填写时将覆盖当前完成数量" />
          </Form.Item>
          <Form.Item label="备注" name="note">
            <Input.TextArea rows={3} placeholder="可选，方便记录操作人" />
          </Form.Item>
        </Form>
      </Modal>

      <MaterialDetailModal
        record={materialDetailRecord}
        data={materialDetailData}
        loading={materialDetailLoading}
        onCancel={() => {
          setMaterialDetailRecord(null);
          setMaterialDetailData(null);
          setMaterialDetailLoading(false);
        }}
        onCreatePurchase={handleCreatePurchaseFromShortage}
      />

      <StockingPurchaseCreateModal
        open={purchaseModal.open}
        materialType={purchaseModal.materialType}
        initialDraft={purchaseModal.draft}
        onClose={() => setPurchaseModal((prev) => ({ ...prev, open: false, draft: undefined }))}
        onCreated={(summary) => {
          message.success(`已创建采购单 ${summary.orderNo}`);
          setPurchaseModal((prev) => ({ ...prev, open: false, draft: undefined }));
        }}
      />

      <CostDetailModal
        record={costDetailRecord}
        data={costDetailData}
        loading={costDetailLoading}
        onCancel={() => {
          setCostDetailRecord(null);
          setCostDetailData(null);
          setCostDetailLoading(false);
        }}
        onCreateOtherFee={async (payload) => {
          if (!costDetailRecord) {
            return;
          }
          const detail = await factoryOrdersApi.createOtherFee(costDetailRecord.orderId, payload);
          setCostDetailData(detail);
        }}
        onOpenCuttingSheet={() => {
          if (!costDetailRecord?.orderCode) {
            return;
          }
          navigate(`/piecework/cutting/pending?keyword=${encodeURIComponent(costDetailRecord.orderCode)}`);
          setCostDetailRecord(null);
          setCostDetailData(null);
        }}
        onOpenMaterialIssue={(issueNo) => {
          navigate(`/material/issue?keyword=${encodeURIComponent(issueNo)}`);
          setCostDetailRecord(null);
          setCostDetailData(null);
        }}
        onOpenOutsourcingOrder={(orderId) => {
          navigate(`/piecework/outsource?orderId=${orderId}&openDetail=1`);
          setCostDetailRecord(null);
          setCostDetailData(null);
        }}
        onOpenStyle={(styleNo) => {
          navigate(`/basic/styles?keyword=${encodeURIComponent(styleNo)}`);
          setCostDetailRecord(null);
          setCostDetailData(null);
        }}
      />

      <PrintPreviewModal
        record={printPreviewRecord}
        onCancel={() => setPrintPreviewRecord(null)}
        onPrint={handlePrintInBrowser}
      />
    </div>
  );
};

export default FactoryOrders;
