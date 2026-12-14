import { Button, DatePicker, Form, Input, InputNumber, Modal, Select, Typography } from 'antd';
import type { FormInstance } from 'antd/es/form';
import { ExcelGrid } from '../../components/common/ExcelTable';
import '../../styles/matrix-table.css';
import type { AllocationQuantityMatrix, SelectOption } from './types';

const { Text } = Typography;

type Props = {
  open: boolean;
  isCuttingProgressStage: boolean;
  unit?: string;
  submitting: boolean;
  form: FormInstance;
  factoryOptions: SelectOption[];
  allocationHistoryTotal: number;
  allocationCapacityTotal: number;
  orderedTotal: number;
  cuttingCompletedTotal: number;
  allocationGrandTotal: number;
  allocationColors: string[];
  allocationSizes: string[];
  allocationCapacityMatrix: AllocationQuantityMatrix;
  allocationHistoryMatrix: AllocationQuantityMatrix;
  allocationMatrix: AllocationQuantityMatrix;
  allocationRowTotals: Record<string, number>;
  allocationColumnTotals: Record<string, number>;
  onCancel: () => void;
  onOk: () => void;
  onOpenFactoryGuide: () => void;
  onLoadRemainingAllocation: () => void;
  onAllocationMatrixQtyChange: (color: string, size: string, value: number | null) => void;
};

export default function AllocationCreateModal({
  open,
  isCuttingProgressStage,
  unit,
  submitting,
  form,
  factoryOptions,
  allocationHistoryTotal,
  orderedTotal,
  allocationGrandTotal,
  allocationColors,
  allocationSizes,
  allocationCapacityMatrix,
  allocationHistoryMatrix,
  allocationMatrix,
  allocationRowTotals,
  allocationColumnTotals,
  onCancel,
  onOk,
  onOpenFactoryGuide,
  onLoadRemainingAllocation,
  onAllocationMatrixQtyChange,
}: Props) {
  return (
    <Modal
      open={open}
      title={isCuttingProgressStage ? '新增裁床记录' : '新建车缝领取'}
      onCancel={onCancel}
      onOk={onOk}
      confirmLoading={submitting}
      width={1360}
      styles={{ body: { maxHeight: '72vh', overflow: 'auto' } }}
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        <Form.Item
          label={isCuttingProgressStage ? '裁剪时间' : '领料时间'}
          name="completedAt"
          rules={[{ required: true, message: isCuttingProgressStage ? '请选择裁剪时间' : '请选择领料时间' }]}
        >
          <DatePicker
            showTime
            style={{ width: '100%' }}
            format="YYYY-MM-DD HH:mm:ss"
            inputReadOnly={false}
            data-testid="factory-allocation-completed-at"
          />
        </Form.Item>
        {isCuttingProgressStage ? (
          <Form.Item label="床次编号" name="bedNumber" rules={[{ required: true, message: '请输入床次编号' }]}>
            <Input maxLength={32} placeholder="请输入床次编号" />
          </Form.Item>
        ) : null}
        <Form.Item
          label="工厂"
          name="factoryId"
          rules={isCuttingProgressStage ? [] : [{ required: true, message: '请选择工厂' }]}
        >
          <Select
            showSearch
            optionFilterProp="label"
            options={factoryOptions}
            placeholder="请选择工厂"
            notFoundContent="暂无工厂，请先新增合作方工厂"
          />
        </Form.Item>
        {!isCuttingProgressStage ? (
          <div style={{ marginTop: -8, marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text type="secondary">没有可选工厂？请先到合作方页面新增工厂。</Text>
            <Button type="link" size="small" onClick={onOpenFactoryGuide}>
              去新建工厂
            </Button>
          </div>
        ) : null}
        <Form.Item label={unit ? `工价（元/${unit}）` : '工价'} name="unitPrice" rules={[{ required: true, message: '请输入工价' }]}>
          <InputNumber min={0} precision={2} style={{ width: '100%' }} placeholder="请输入工价" />
        </Form.Item>
        <div className="factory-allocation-toolbar">
          <Text strong>{isCuttingProgressStage ? '颜色/尺码裁剪矩阵' : '颜色/尺码领取矩阵'}</Text>
          <Button type="link" size="small" onClick={onLoadRemainingAllocation}>
            {isCuttingProgressStage ? '加载剩余待裁' : '加载当前可领'}
          </Button>
        </div>
        {allocationColors.length === 0 || allocationSizes.length === 0 ? (
          <Text type="secondary">{isCuttingProgressStage ? '暂无可录入的颜色/尺码裁剪数据' : '暂无可领取的颜色/尺码数据'}</Text>
        ) : (
          <>
            {isCuttingProgressStage ? (
              <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
                {`下单总量：${orderedTotal}，已裁：${allocationHistoryTotal}，本次录入：${allocationGrandTotal}，录入后：${allocationHistoryTotal + allocationGrandTotal}`}
              </Text>
            ) : null}
            <ExcelGrid className="factory-create-matrix-wrap">
              <table className="factory-create-matrix-table factory-editable-matrix-table">
                <thead>
                  <tr>
                    <th>颜色 \ 尺码</th>
                    {allocationSizes.map((size) => (
                      <th key={`alloc-create-head-${size}`}>{size}</th>
                    ))}
                    <th>小计</th>
                  </tr>
                </thead>
                <tbody>
                  {allocationColors.map((color) => (
                    <tr key={`alloc-create-row-${color}`}>
                      <td>{color}</td>
                      {allocationSizes.map((size) => {
                        const capacityQty = allocationCapacityMatrix[color]?.[size] ?? 0;
                        const historyAllocatedQty = allocationHistoryMatrix[color]?.[size] ?? 0;
                        const allocatedValue = allocationMatrix[color]?.[size];
                        const availableQty = Math.max(capacityQty - historyAllocatedQty, 0);
                        return (
                          <td key={`alloc-create-${color}-${size}`}>
                            <InputNumber
                              className="factory-matrix-cell-input"
                              min={0}
                              precision={0}
                              max={isCuttingProgressStage ? undefined : availableQty}
                              value={allocatedValue ?? null}
                              onChange={(value) => onAllocationMatrixQtyChange(color, size, value)}
                              controls={false}
                              keyboard
                              placeholder={isCuttingProgressStage ? '填写裁剪数量' : undefined}
                              style={{ width: '100%' }}
                            />
                          </td>
                        );
                      })}
                      <td>{allocationRowTotals[color] ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>合计</td>
                    {allocationSizes.map((size) => (
                      <td key={`alloc-create-sum-${size}`}>{allocationColumnTotals[size] ?? 0}</td>
                    ))}
                    <td>{allocationGrandTotal}</td>
                  </tr>
                </tfoot>
              </table>
            </ExcelGrid>
          </>
        )}
      </Form>
    </Modal>
  );
}
