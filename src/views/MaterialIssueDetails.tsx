import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ColumnsType } from 'antd/es/table';
import { Button, Card, Form, Input, InputNumber, Modal, Space, Table, Tabs, Tag, Typography, message } from 'antd';
import { DeleteOutlined, EditOutlined, DownloadOutlined } from '@ant-design/icons';
import { materialIssueService } from '../api/material-inventory';
import { pieceworkService } from '../api/piecework';
import { useNavigate, useSearchParams } from 'react-router-dom';
import ListImage from '../components/common/ListImage';
import { buildFriendlyErrorFromUnknown } from '../utils/http-error';
import type {
  MaterialIssueListParams,
  MaterialIssueRecord,
  MaterialIssueListResponse,
  MaterialIssueMeta,
  MaterialIssueType,
  MaterialIssueStatus,
} from '../types/material-issue';

const { Text } = Typography;

const DEFAULT_PAGE_SIZE = 10;
const PAGE_SIZE_OPTIONS = [10, 20, 50];
const statusColorMap: Record<MaterialIssueStatus, string> = {
  pending: 'gold',
  issued: 'green',
  canceled: 'default',
};

const formatQuantity = (value: number): string => value.toLocaleString('zh-CN');
const formatCurrency = (value?: number): string => {
  const safeValue = typeof value === 'number' ? value : 0;
  return safeValue.toLocaleString('zh-CN', { minimumFractionDigits: 2 });
};

type ModifyFormValues = {
  quantity: number;
};

const MaterialIssueDetails = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [form] = Form.useForm<ModifyFormValues>();
  const [meta, setMeta] = useState<MaterialIssueMeta | null>(null);
  const [materialType, setMaterialType] = useState<MaterialIssueType>('fabric');
  const [keyword, setKeyword] = useState(searchParams.get('keyword') ?? '');
  const [records, setRecords] = useState<MaterialIssueRecord[]>([]);
  const [tableLoading, setTableLoading] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState({ issueQtyTotal: 0, amountTotal: 0 });
  const [modifyModalOpen, setModifyModalOpen] = useState(false);
  const [modifySubmitting, setModifySubmitting] = useState(false);

  useEffect(() => {
    const loadMeta = async () => {
      try {
        const response = await materialIssueService.getMeta();
        setMeta(response);
        if (response.tabs.length) {
          setMaterialType(response.tabs[0].value);
        }
      } catch (error) {
        console.error('failed to load material issue meta', error);
        message.error('加载出库配置失败');
      }
    };
    loadMeta();
  }, []);

  const loadList = useCallback(async () => {
    setTableLoading(true);
    try {
      const params: MaterialIssueListParams = {
        page,
        pageSize,
        materialType,
        keyword: keyword.trim() || undefined,
      };
      const response: MaterialIssueListResponse = await materialIssueService.getList(params);
      setRecords(response.list);
      setTotal(response.total);
      setSummary(response.summary);
    } catch (error) {
      console.error('failed to load material issue list', error);
      message.error('获取领料出库明细失败');
    } finally {
      setTableLoading(false);
    }
  }, [keyword, materialType, page, pageSize]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleTabChange = (value: string) => {
    setMaterialType(value as MaterialIssueType);
    setPage(1);
    setSelectedRowKeys([]);
  };

  const handleSearch = () => {
    setPage(1);
    void loadList();
  };

  const handleReset = () => {
    setKeyword('');
    setPage(1);
    setPageSize(DEFAULT_PAGE_SIZE);
  };

  const handleTableChange = (nextPage: number, nextPageSize?: number) => {
    setPage(nextPage);
    if (nextPageSize && nextPageSize !== pageSize) {
      setPageSize(nextPageSize);
    }
  };

  const handleModify = () => {
    if (selectedRowKeys.length !== 1) {
      return;
    }
    const record = records.find((item) => item.id === selectedRowKeys[0]);
    if (!record) {
      return;
    }
    form.setFieldsValue({ quantity: record.issueQty });
    setModifyModalOpen(true);
  };

  const handleModifySubmit = async () => {
    if (selectedRowKeys.length !== 1) {
      return;
    }
    const lineId = String(selectedRowKeys[0]);
    try {
      const values = await form.validateFields();
      setModifySubmitting(true);
      await materialIssueService.updateLine(lineId, { quantity: Math.floor(values.quantity) });
      message.success('领料出库明细已更新');
      setModifyModalOpen(false);
      form.resetFields();
      setSelectedRowKeys([]);
      void loadList();
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'errorFields' in error) {
        return;
      }
      console.error('failed to update material issue line', error);
      message.error('修改失败，请稍后重试');
    } finally {
      setModifySubmitting(false);
    }
  };

  const handleDelete = () => {
    if (!selectedRowKeys.length) {
      return;
    }
    Modal.confirm({
      title: '确认删除所选领料出库明细？',
      content: '删除后会回滚对应物料库存，请确认已完成校对。',
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        try {
          await materialIssueService.deleteLines({ lineIds: selectedRowKeys.map(String) });
          message.success('已删除所选领料出库明细');
          setSelectedRowKeys([]);
          void loadList();
        } catch (error) {
          console.error('failed to delete material issue lines', error);
          message.error('删除失败，请稍后重试');
        }
      },
    });
  };

  const handleStatusUpdate = async (status: MaterialIssueStatus) => {
    if (!selectedRowKeys.length) {
      message.warning('请先选择需要更新状态的记录');
      return;
    }
    try {
      await materialIssueService.updateStatus({ lineIds: selectedRowKeys.map(String), status });
      message.success('状态更新成功');
      setSelectedRowKeys([]);
      void loadList();
    } catch (error) {
      const problem = buildFriendlyErrorFromUnknown(error);
      Modal.error({
        title: status === 'canceled' ? '取消领料失败' : '领料状态更新失败',
        content: problem.description ?? problem.title,
      });
    }
  };

  const handleExport = () => {
    message.success('已生成导出任务，请在下载中心查看');
  };

  const handleOpenCuttingSheet = useCallback(async (record: MaterialIssueRecord) => {
    if (!record.workOrderId) {
      message.warning('当前出库记录未关联裁床单');
      return;
    }
    try {
      const detail = await pieceworkService.getCuttingSheetDetail(Number(record.workOrderId));
      const targetPath = detail.status === 'COMPLETED' ? '/piecework/cutting/done' : '/piecework/cutting/pending';
      const params = new URLSearchParams();
      if (detail.orderCode?.trim()) {
        params.set('keyword', detail.orderCode.trim());
      }
      params.set('workOrderId', String(record.workOrderId));
      params.set('openDetail', '1');
      navigate(`${targetPath}?${params.toString()}`);
    } catch (error) {
      console.error('failed to open cutting sheet detail', error);
      message.error('打开裁床单失败，请稍后重试');
    }
  }, [navigate]);

  const columns: ColumnsType<MaterialIssueRecord> = useMemo(
    () => [
      {
        title: '序号',
        dataIndex: 'index',
        width: 80,
        align: 'center',
        render: (_value, _record, index) => (page - 1) * pageSize + index + 1,
      },
      {
        title: '图片',
        dataIndex: 'imageUrl',
        width: 96,
        render: (value: string | undefined, record) => (
          <ListImage
            src={value}
            alt={record.materialName}
          />
        ),
      },
      {
        title: '采购单号',
        dataIndex: 'poNumber',
        width: 160,
        render: (value?: string) => value ? <Link to={`/material/purchase-prep?keyword=${encodeURIComponent(value)}`}>{value}</Link> : '-',
      },
      {
        title: '仓库',
        dataIndex: 'warehouseName',
        width: 140,
      },
      {
        title: '物料名称',
        dataIndex: 'materialName',
        width: 200,
        ellipsis: true,
      },
      {
        title: '颜色',
        dataIndex: 'color',
        width: 120,
        render: (value?: string) => value || <Text type="secondary">-</Text>,
      },
      {
        title: '幅宽',
        dataIndex: 'width',
        width: 120,
        render: (value?: string) => value || <Text type="secondary">-</Text>,
      },
      {
        title: '克重',
        dataIndex: 'weight',
        width: 120,
        render: (value?: string) => value || <Text type="secondary">-</Text>,
      },
      {
        title: '单位',
        dataIndex: 'unit',
        width: 80,
        align: 'center',
      },
      {
        title: '领料数量',
        dataIndex: 'issueQty',
        width: 140,
        align: 'right',
        render: (value: number) => formatQuantity(value),
      },
      {
        title: '包装数',
        dataIndex: 'packageInfo',
        width: 140,
        render: (value?: string) => value || <Text type="secondary">-</Text>,
      },
      {
        title: '缸号',
        dataIndex: 'dyeLotNo',
        width: 120,
        render: (value?: string) => value || <Text type="secondary">-</Text>,
      },
      {
        title: '批次',
        dataIndex: 'batchNo',
        width: 120,
        render: (value?: string) => value || <Text type="secondary">-</Text>,
      },
      {
        title: '单价',
        dataIndex: 'unitPrice',
        width: 140,
        align: 'right',
        render: (value: number) => formatCurrency(value),
      },
      {
        title: '金额',
        dataIndex: 'amount',
        width: 160,
        align: 'right',
        render: (value: number) => formatCurrency(value),
      },
      {
        title: '供应商',
        dataIndex: 'supplierName',
        width: 160,
        render: (value?: string) => value || <Text type="secondary">-</Text>,
      },
      {
        title: '供应商型号',
        dataIndex: 'supplierModel',
        width: 140,
        render: (value?: string) => value || <Text type="secondary">-</Text>,
      },
      {
        title: '供应商色号',
        dataIndex: 'supplierColorNo',
        width: 140,
        render: (value?: string) => value || <Text type="secondary">-</Text>,
      },
      {
        title: '加工厂',
        dataIndex: 'processorName',
        width: 140,
        render: (value?: string) => value || <Text type="secondary">-</Text>,
      },
      {
        title: '状态',
        dataIndex: 'status',
        width: 120,
        render: (_value: MaterialIssueStatus, record) => (
          <Tag color={statusColorMap[record.status]}>{record.statusLabel}</Tag>
        ),
      },
      {
        title: '来源订单号',
        dataIndex: 'sourceOrderNo',
        width: 160,
        render: (value?: string) => value ? <Link to={`/orders/factory?keyword=${encodeURIComponent(value)}&status=all`}>{value}</Link> : <Text type="secondary">-</Text>,
      },
      {
        title: '发料订单号',
        dataIndex: 'dispatchOrderNo',
        width: 160,
        render: (value?: string) => value ? <Link to={`/orders/factory?keyword=${encodeURIComponent(value)}&status=all`}>{value}</Link> : <Text type="secondary">-</Text>,
      },
      {
        title: '出库类型',
        dataIndex: 'issueType',
        width: 120,
      },
      {
        title: '领料人',
        dataIndex: 'recipient',
        width: 120,
      },
      {
        title: '领料日期',
        dataIndex: 'issueDate',
        width: 180,
      },
      {
        title: '备注',
        dataIndex: 'remark',
        width: 220,
        ellipsis: true,
        render: (value?: string) => value || <Text type="secondary">无备注</Text>,
      },
      {
        title: '裁床单 / 床次',
        dataIndex: 'workOrderId',
        width: 180,
        fixed: 'right',
        render: (_value: string | undefined, record) => record.workOrderId ? (
          <Space direction="vertical" size={0}>
            <Button type="link" style={{ padding: 0 }} onClick={() => void handleOpenCuttingSheet(record)}>
              查看裁床单
            </Button>
            {record.cuttingBedNumber ? (
              <Text type="secondary">床次：{record.cuttingBedNumber}</Text>
            ) : null}
          </Space>
        ) : <Text type="secondary">-</Text>,
      },
    ],
    [handleOpenCuttingSheet, page, pageSize],
  );

  const tabs = useMemo(() => meta?.tabs ?? [{ value: 'fabric', label: '面料' }], [meta?.tabs]);

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card variant="borderless" title="领料出库明细">
        <Tabs
          items={tabs.map((tab) => ({ key: tab.value, label: tab.label }))}
          activeKey={materialType}
          onChange={handleTabChange}
        />
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          <Space size={12} wrap>
            <Input
              placeholder="请输入物料/来源订单号/发料订单号/备注"
              allowClear
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              style={{ width: 340 }}
            />
          </Space>
          <Space size={12}>
            <Button type="primary" onClick={handleSearch}>
              搜索
            </Button>
            <Button onClick={handleReset}>重置</Button>
            <Button icon={<EditOutlined />} disabled={selectedRowKeys.length !== 1} onClick={handleModify}>
              修改
            </Button>
            <Button
              icon={<DeleteOutlined />}
              disabled={!selectedRowKeys.length}
              danger
              onClick={handleDelete}
            >
              删除
            </Button>
            <Button
              disabled={!selectedRowKeys.length}
              onClick={() => handleStatusUpdate('issued')}
            >
              标记已出库
            </Button>
            <Button
              disabled={!selectedRowKeys.length}
              onClick={() => handleStatusUpdate('pending')}
            >
              设为待出库
            </Button>
            <Button
              disabled={!selectedRowKeys.length}
              onClick={() => handleStatusUpdate('canceled')}
            >
              取消
            </Button>
            <Button icon={<DownloadOutlined />} onClick={handleExport}>
              导出Excel
            </Button>
          </Space>
        </Space>
      </Card>

      <Card variant="borderless">
        <Table<MaterialIssueRecord>
          rowKey="id"
          loading={tableLoading}
          dataSource={records}
          columns={columns}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            pageSizeOptions: PAGE_SIZE_OPTIONS.map(String),
            onChange: handleTableChange,
            showTotal: (value) => `共 ${value} 条`,
          }}
          rowSelection={{
            selectedRowKeys,
            onChange: (keys) => setSelectedRowKeys(keys),
          }}
          scroll={{ x: 2000 }}
          summary={() => (
            <Table.Summary.Row>
              <Table.Summary.Cell index={0} colSpan={10}>
                合计
              </Table.Summary.Cell>
              <Table.Summary.Cell index={10} align="right">
                {formatQuantity(summary.issueQtyTotal)}
              </Table.Summary.Cell>
              <Table.Summary.Cell index={11} colSpan={3} />
              <Table.Summary.Cell index={14} align="right" />
              <Table.Summary.Cell index={15} align="right">
                {formatCurrency(summary.amountTotal)}
              </Table.Summary.Cell>
              <Table.Summary.Cell index={16} colSpan={12} />
            </Table.Summary.Row>
          )}
        />
      </Card>

      <Modal
        title="修改领料出库明细"
        open={modifyModalOpen}
        onCancel={() => {
          setModifyModalOpen(false);
          form.resetFields();
        }}
        onOk={handleModifySubmit}
        confirmLoading={modifySubmitting}
        okText="保存"
        destroyOnHidden
      >
        <Form form={form} layout="vertical">
          <Form.Item label="领料数量" name="quantity" rules={[{ required: true, message: '请输入领料数量' }]}>
            <InputNumber min={1} precision={0} style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
};

export default MaterialIssueDetails;
