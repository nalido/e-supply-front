import { useState } from 'react';
import { Badge, Button, DatePicker, Drawer, Form, Grid, Input, InputNumber, Select, Space } from 'antd';
import { FilterOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import type { FactoryOrderCriteria } from '../../api/factory-orders';
import { materialStatusOptions, statusTabDefaults } from './utils';

export type OrderFilters = FactoryOrderCriteria & {
  orderStatus?: string;
  materialStatus?: string;
  startDelivery?: string;
  endDelivery?: string;
};

type DateRange = [Dayjs | null, Dayjs | null];
type FilterForm = Omit<OrderFilters, 'startPlaced' | 'endPlaced' | 'startDelivery' | 'endDelivery'> & {
  placedDates?: DateRange;
  deliveryDates?: DateRange;
};

const dateFormat = 'YYYY-MM-DD';
const textFields = [
  ['orderNo', '订单号'],
  ['styleCode', '款号'],
  ['styleName', '款名'],
  ['merchandiser', '跟单员'],
  ['customer', '客户'],
  ['factory', '加工厂'],
  ['productionStage', '生产阶段'],
  ['remarks', '备注'],
] as const;

const toDateRange = (start?: string, end?: string): DateRange | undefined => (
  start || end ? [start ? dayjs(start) : null, end ? dayjs(end) : null] : undefined
);

type FilterDateRangeProps = {
  id?: string;
  value?: DateRange | null;
  onChange?: (dates: DateRange | null) => void;
};

const FilterDateRange = ({ id, value, onChange }: FilterDateRangeProps) => {
  const { sm } = Grid.useBreakpoint();
  if (sm !== false) {
    return (
      <DatePicker.RangePicker
        id={id ? { start: id } : undefined}
        allowEmpty={[true, true]}
        format={dateFormat}
        value={value}
        onChange={onChange}
      />
    );
  }

  const [start, end] = value ?? [null, null];
  return (
    <div className="factory-orders-filter-range">
      <DatePicker
        id={id}
        aria-label="开始日期"
        placeholder="开始日期"
        format={dateFormat}
        value={start}
        maxDate={end ?? undefined}
        onChange={(date) => onChange?.([date, end])}
      />
      <span>至</span>
      <DatePicker
        aria-label="结束日期"
        placeholder="结束日期"
        format={dateFormat}
        value={end}
        minDate={start ?? undefined}
        onChange={(date) => onChange?.([start, date])}
      />
    </div>
  );
};

const countOrderFilters = (filters: OrderFilters) =>
  textFields.filter(([field]) => Boolean(filters[field])).length
  + Number(Boolean(filters.orderStatus))
  + Number(Boolean(filters.materialStatus))
  + Number(Boolean(filters.startPlaced || filters.endPlaced))
  + Number(Boolean(filters.startDelivery || filters.endDelivery))
  + Number(filters.quantityMin != null || filters.quantityMax != null)
  + Number(filters.progressMin != null || filters.progressMax != null);

type OrderFiltersProps = {
  value: OrderFilters;
  onApply: (filters: OrderFilters) => void;
};

const OrderFiltersPanel = ({ value, onApply }: OrderFiltersProps) => {
  const [open, setOpen] = useState(false);
  const [formSession, setFormSession] = useState(0);
  const count = countOrderFilters(value);
  const initialValues: FilterForm = {
    ...value,
    placedDates: toDateRange(value.startPlaced, value.endPlaced),
    deliveryDates: toDateRange(value.startDelivery, value.endDelivery),
  };

  const apply = ({ placedDates, deliveryDates, ...filters }: FilterForm) => {
    for (const [field] of textFields) {
      filters[field] = filters[field]?.trim() || undefined;
    }
    onApply({
      ...filters,
      startPlaced: placedDates?.[0]?.format(dateFormat),
      endPlaced: placedDates?.[1]?.format(dateFormat),
      startDelivery: deliveryDates?.[0]?.format(dateFormat),
      endDelivery: deliveryDates?.[1]?.format(dateFormat),
      quantityMin: filters.quantityMin ?? undefined,
      quantityMax: filters.quantityMax ?? undefined,
      progressMin: filters.progressMin ?? undefined,
      progressMax: filters.progressMax ?? undefined,
    });
    setOpen(false);
  };

  return (
    <>
      <Badge count={count} size="small" offset={[-2, 2]}>
        <Button
          icon={<FilterOutlined />}
          aria-label="筛选"
          aria-expanded={open}
          onClick={() => {
            setFormSession((session) => session + 1);
            setOpen(true);
          }}
        >
          筛选
        </Button>
      </Badge>
      <Drawer
        title="筛选工厂订单"
        aria-label="筛选工厂订单"
        open={open}
        onClose={() => setOpen(false)}
        width={600}
        rootClassName="factory-orders-filter-drawer"
        destroyOnHidden
        footer={(
          <Space>
            <Button type="primary" htmlType="submit" form="factory-order-filters">应用筛选</Button>
            <Button onClick={() => {
              onApply({});
              setOpen(false);
            }}>清除筛选</Button>
          </Space>
        )}
      >
        <Form<FilterForm>
          key={formSession}
          id="factory-order-filters"
          name="factory-order-filters"
          layout="vertical"
          initialValues={initialValues}
          onFinish={apply}
          className="factory-orders-filter-form"
        >
          <div className="factory-orders-filter-grid">
            {textFields.map(([field, label]) => (
              <Form.Item label={label} name={field} key={field}>
                <Input allowClear placeholder={`输入${label}`} />
              </Form.Item>
            ))}
            <Form.Item label="订单状态" name="orderStatus">
              <Select allowClear placeholder="全部状态" options={statusTabDefaults.map(({ key, label }) => ({
                value: key, label,
              }))} />
            </Form.Item>
            <Form.Item label="物料状态" name="materialStatus">
              <Select allowClear placeholder="全部物料状态" options={materialStatusOptions} />
            </Form.Item>
            <Form.Item label="下单日期" name="placedDates">
              <FilterDateRange />
            </Form.Item>
            <Form.Item label="预计交货日期" name="deliveryDates">
              <FilterDateRange />
            </Form.Item>
            <Form.Item label="下单数量" className="factory-orders-filter-range-item">
              <div className="factory-orders-filter-range">
                <Form.Item name="quantityMin" noStyle>
                  <InputNumber min={0} precision={0} aria-label="最少下单数量" placeholder="最少件数" />
                </Form.Item>
                <span>至</span>
                <Form.Item name="quantityMax" noStyle dependencies={['quantityMin']} rules={[
                  ({ getFieldValue }) => ({
                    validator: (_, max) => max != null && getFieldValue('quantityMin') != null
                      && max < getFieldValue('quantityMin')
                      ? Promise.reject(new Error('最多件数不能小于最少件数'))
                      : Promise.resolve(),
                  }),
                ]}>
                  <InputNumber min={0} precision={0} aria-label="最多下单数量" placeholder="最多件数" />
                </Form.Item>
              </div>
            </Form.Item>
            <Form.Item label="生产进度" className="factory-orders-filter-range-item">
              <div className="factory-orders-filter-range">
                <Form.Item name="progressMin" noStyle>
                  <InputNumber min={0} precision={0} aria-label="最低生产进度" placeholder="最低 %" />
                </Form.Item>
                <span>至</span>
                <Form.Item name="progressMax" noStyle dependencies={['progressMin']} rules={[
                  ({ getFieldValue }) => ({
                    validator: (_, max) => max != null && getFieldValue('progressMin') != null
                      && max < getFieldValue('progressMin')
                      ? Promise.reject(new Error('最高进度不能低于最低进度'))
                      : Promise.resolve(),
                  }),
                ]}>
                  <InputNumber min={0} precision={0} aria-label="最高生产进度" placeholder="最高 %" />
                </Form.Item>
              </div>
            </Form.Item>
          </div>
        </Form>
      </Drawer>
    </>
  );
};

export default OrderFiltersPanel;
