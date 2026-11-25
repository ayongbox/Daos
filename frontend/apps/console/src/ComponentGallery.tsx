import { useState, type ReactNode } from 'react';
import {
  App as AntApp,
  Badge,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Divider,
  Form,
  Input,
  Modal,
  Pagination,
  Radio,
  Select,
  Segmented,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Timeline,
  Tooltip,
  Typography,
  Upload
} from 'antd';
import { SearchOutlined, UploadOutlined } from '@ant-design/icons';
import type { ConditionOperator } from '@daos/metadata';
import {
  CanvasItemShell,
  ConditionRow,
  ConditionValueControl,
  PanelField,
  PanelInput,
  PanelNumber,
  PanelSection,
  PanelSelect,
  PropertyPanel,
  SwitchRow,
  type ConditionField
} from '@daos/designer';
import {
  DetailDrawer,
  EmptyState,
  ErrorState,
  ForbiddenState,
  LabeledSelect,
  PageHeader,
  SectionHeader,
  SkeletonCard,
  SkeletonTable,
  StatCards,
  StatusTag,
  ToolbarRow,
  tokens
} from '@daos/ui';

/**
 * 组件预览页：新增基础组件须先在本页登记展示，确认视觉一致后再进入业务开发。
 * 集中展示四态组件、色彩令牌与圆角/控件高度等规格，是 UI 规范的可视化验收入口。
 */

/** 条件行示例的候选字段，覆盖数值与选项两种值控件形态。 */
const GALLERY_CONDITION_FIELDS: ConditionField[] = [
  { value: 'amount', label: '金额', component: 'number' },
  {
    value: 'status',
    label: '状态',
    component: 'select',
    options: [
      { label: '待处理', value: 'pending' },
      { label: '已完成', value: 'done' }
    ]
  }
];

function SectionTitle({ title, description }: { title: string; description?: string }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <Typography.Title level={5} style={{ margin: 0, fontSize: tokens.fontSizeLg }}>
        {title}
      </Typography.Title>
      {description ? (
        <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
          {description}
        </Typography.Text>
      ) : null}
    </div>
  );
}

/** 组件登记卡：名称 + 用途 + 预览区。 */
function ComponentEntry({ name, usage, token, children }: { name: string; usage: string; token?: string; children: ReactNode }) {
  return (
    <Card styles={{ body: { padding: 16 } }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <Typography.Text strong>{name}</Typography.Text>
        <Tag style={{ marginInlineEnd: 0 }}>{usage}</Tag>
        {token ? (
          <span style={{ marginLeft: 'auto', fontSize: tokens.fontSizeSm, color: tokens.colorTextTertiary, fontFamily: tokens.fontFamilyMono }}>
            {token}
          </span>
        ) : null}
      </div>
      <div
        style={{
          border: `1px dashed ${tokens.colorBorder}`,
          borderRadius: tokens.radiusMd,
          overflow: 'hidden'
        }}
      >
        {children}
      </div>
    </Card>
  );
}

/** 色彩令牌色板。 */
function Swatch({ name, value, dark = false }: { name: string; value: string; dark?: boolean }) {
  return (
    <div>
      <div
        style={{
          height: 48,
          borderRadius: tokens.radiusSm,
          background: value,
          border: `1px solid ${tokens.colorBorder}`
        }}
      />
      <div style={{ fontSize: tokens.fontSizeSm, color: tokens.colorTextPrimary, marginTop: 6 }}>{name}</div>
      <div style={{ fontSize: tokens.fontSizeSm, color: tokens.colorTextTertiary }}>{value}{dark ? ' · 深底' : ''}</div>
    </div>
  );
}

/** 规格条目：名称 + 数值 + 视觉示意。 */
function SpecItem({ label, value, preview }: { label: string; value: string; preview: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      <div style={{ width: 120, fontSize: tokens.fontSizeSm, color: tokens.colorTextSecondary }}>{label}</div>
      <div style={{ width: 72, fontSize: tokens.fontSizeSm, color: tokens.colorTextPrimary, fontWeight: 500 }}>{value}</div>
      <div style={{ flex: 1 }}>{preview}</div>
    </div>
  );
}

export function ComponentGallery() {
  const { message } = AntApp.useApp();
  const [retryCount, setRetryCount] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [basicModalOpen, setBasicModalOpen] = useState(false);
  const [panelName, setPanelName] = useState('订单编号');
  const [panelWidth, setPanelWidth] = useState<number>(24);
  const [panelSort, setPanelSort] = useState<number | null>(0);
  const [condFieldId, setCondFieldId] = useState('amount');
  const [condOperator, setCondOperator] = useState<ConditionOperator>('gt');
  const [condValue, setCondValue] = useState<unknown>(100);
  const [galleryStatus, setGalleryStatus] = useState<string | number>('all');

  return (
    <Space direction="vertical" size={24} style={{ width: '100%' }}>
      <div>
        <Typography.Title level={4} style={{ margin: 0, fontSize: tokens.fontSizeHeading }}>
          组件预览
        </Typography.Title>
        <Typography.Text type="secondary">
          新增组件需先在本页登记，确认视觉一致后再进入业务开发；颜色与圆角只能取自设计令牌。
        </Typography.Text>
      </div>

      <div>
        <SectionTitle
          title="基础控件登记"
          description="设计稿 D7 登记簿：每个视觉原语在此唯一对照；标注取自 tokens，颜色与圆角禁止写死。"
        />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 16 }}>
          <ComponentEntry name="Button" usage="操作按钮" token={`controlHeight ${tokens.controlHeight} · radiusSm ${tokens.radiusSm}`}>
            <div style={{ padding: 16, background: tokens.colorBgContainer }}>
              <Space size={8} wrap>
                <Button type="primary">主按钮</Button>
                <Button>次按钮</Button>
                <Button type="dashed">虚线按钮</Button>
                <Button type="text">文字按钮</Button>
                <Button type="link">链接按钮</Button>
                <Button danger>危险</Button>
                <Button disabled>禁用</Button>
              </Space>
              <Divider style={{ margin: '12px 0' }} />
              <Space size={8} wrap>
                <Button size="small" type="primary">小</Button>
                <Button size="middle" type="primary">中</Button>
                <Button size="large" type="primary">大</Button>
              </Space>
            </div>
          </ComponentEntry>

          <ComponentEntry name="Input" usage="文本输入" token={`radiusSm ${tokens.radiusSm} · colorBorder ${tokens.colorBorder}`}>
            <div style={{ padding: 16, background: tokens.colorBgContainer, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Input placeholder="默认" allowClear />
              <Input placeholder="带前缀图标" prefix={<SearchOutlined />} />
              <Input status="error" placeholder="错误态" defaultValue="错误值" />
              <Input placeholder="禁用" disabled />
            </div>
          </ComponentEntry>

          <ComponentEntry name="Select" usage="下拉选择" token={`colorBorder ${tokens.colorBorder} · colorPrimaryBg ${tokens.colorPrimaryBg}`}>
            <div style={{ padding: 16, background: tokens.colorBgContainer, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Select
                defaultValue="all"
                style={{ width: '100%' }}
                options={[
                  { value: 'all', label: '全部部门' },
                  { value: 'purchase', label: '采购部' },
                  { value: 'finance', label: '财务部' }
                ]}
              />
              <Select
                placeholder="禁用"
                disabled
                style={{ width: '100%' }}
                options={[{ value: 'x', label: '不可选' }]}
              />
            </div>
          </ComponentEntry>

          <ComponentEntry name="Checkbox / Switch" usage="勾选项与开关" token={`radiusSm ${tokens.radiusSm} · colorPrimary ${tokens.colorPrimary}`}>
            <div style={{ padding: 16, background: tokens.colorBgContainer, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Space size={16} wrap>
                <Checkbox>未选</Checkbox>
                <Checkbox defaultChecked>已选</Checkbox>
                <Checkbox disabled>禁用</Checkbox>
                <Checkbox disabled defaultChecked>禁用已选</Checkbox>
              </Space>
              <Space size={16} wrap>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Switch size="small" />关</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Switch size="small" defaultChecked />开</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Switch size="small" disabled />禁用</span>
              </Space>
            </div>
          </ComponentEntry>

          <ComponentEntry name="Radio" usage="单选项" token={`colorPrimary ${tokens.colorPrimary}`}>
            <div style={{ padding: 16, background: tokens.colorBgContainer }}>
              <Space size={16} wrap>
                <Radio>未选</Radio>
                <Radio defaultChecked>已选</Radio>
                <Radio disabled>禁用</Radio>
              </Space>
            </div>
          </ComponentEntry>

          <ComponentEntry name="DatePicker" usage="日期选择" token={`radiusSm ${tokens.radiusSm}`}>
            <div style={{ padding: 16, background: tokens.colorBgContainer, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Space size={8} wrap>
                <DatePicker placeholder="选择日期" />
                <DatePicker.RangePicker />
              </Space>
              <DatePicker placeholder="禁用" disabled />
            </div>
          </ComponentEntry>

          <ComponentEntry name="Upload" usage="文件上传" token={`radiusMd ${tokens.radiusMd}`}>
            <div style={{ padding: 16, background: tokens.colorBgContainer }}>
              <Upload.Dragger multiple beforeUpload={() => false} style={{ padding: 12 }}>
                <p className="ant-upload-drag-icon">
                  <UploadOutlined />
                </p>
                <p className="ant-upload-text">点击或拖拽文件到此区域上传</p>
                <p className="ant-upload-hint" style={{ color: tokens.colorTextTertiary }}>演示模式：不实际上传</p>
              </Upload.Dragger>
            </div>
          </ComponentEntry>

          <ComponentEntry name="Table" usage="数据表格" token={`rowHeight 48 · colorBorder ${tokens.colorBorder}`}>
            <div style={{ padding: 12, background: tokens.colorBgContainer }}>
              <Table
                size="small"
                pagination={false}
                rowKey="key"
                dataSource={[
                  { key: 1, name: '陈昊', dept: '采购部', status: '已发布' },
                  { key: 2, name: '林嘉', dept: '财务部', status: '草稿' },
                  { key: 3, name: '周颖', dept: '供应链部', status: '已发布' }
                ]}
                columns={[
                  { title: '成员', dataIndex: 'name' },
                  { title: '部门', dataIndex: 'dept' },
                  {
                    title: '状态',
                    dataIndex: 'status',
                    render: (value) => (
                      <StatusTag tone={value === '已发布' ? 'success' : 'info'} dot>
                        {value}
                      </StatusTag>
                    )
                  }
                ]}
              />
            </div>
          </ComponentEntry>

          <ComponentEntry name="Pagination" usage="分页" token={`colorPrimary ${tokens.colorPrimary}`}>
            <div style={{ padding: 16, background: tokens.colorBgContainer, display: 'flex', justifyContent: 'flex-end' }}>
              <Pagination defaultCurrent={2} total={128} showSizeChanger showQuickJumper />
            </div>
          </ComponentEntry>

          <ComponentEntry name="Tag / Badge" usage="标签与徽标" token={`radiusSm ${tokens.radiusSm}`}>
            <div style={{ padding: 16, background: tokens.colorBgContainer, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Space size={8} wrap>
                <Tag>默认</Tag>
                <Tag color="blue">蓝色</Tag>
                <Tag color="green">绿色</Tag>
                <Tag color="orange">橙色</Tag>
                <Tag color="red">红色</Tag>
              </Space>
              <Space size={20} wrap>
                <Badge count={5}><Button>消息</Button></Badge>
                <Badge count={0} showZero><Button>通知</Button></Badge>
                <Badge dot><Button>待办</Button></Badge>
                <Badge count={999} overflowCount={99}><Button>超限</Button></Badge>
              </Space>
            </div>
          </ComponentEntry>

          <ComponentEntry name="Tabs" usage="标签页" token={`colorPrimary ${tokens.colorPrimary}`}>
            <div style={{ padding: 16, background: tokens.colorBgContainer }}>
              <Tabs
                defaultActiveKey="members"
                items={[
                  { key: 'members', label: '成员' },
                  { key: 'departments', label: '部门' },
                  { key: 'dictionaries', label: '字典' }
                ]}
              />
            </div>
          </ComponentEntry>

          <ComponentEntry name="Segmented" usage="分段控制器" token={`radiusSm ${tokens.radiusSm} · colorPrimaryBg ${tokens.colorPrimaryBg}`}>
            <div style={{ padding: 16, background: tokens.colorBgContainer }}>
              <Segmented
                defaultValue="all"
                options={[
                  { label: '全部', value: 'all' },
                  { label: '页面', value: 'page' },
                  { label: '数据表', value: 'table' },
                  { label: '归档', value: 'archived', disabled: true }
                ]}
              />
            </div>
          </ComponentEntry>

          <ComponentEntry name="Tooltip" usage="文字提示" token={`dockBg ${tokens.colorDockBg} · fontSizeSm ${tokens.fontSizeSm}`}>
            <div style={{ padding: 16, background: tokens.colorBgContainer }}>
              <Tooltip title="保存后立即生效">
                <Button>hover 目标</Button>
              </Tooltip>
            </div>
          </ComponentEntry>

          <ComponentEntry name="Modal / Drawer" usage="弹层" token={`radiusLg ${tokens.radiusLg}`}>
            <div style={{ padding: 16, background: tokens.colorBgContainer }}>
              <Space size={8} wrap>
                <Button onClick={() => setBasicModalOpen(true)}>打开 Modal</Button>
                <Button onClick={() => setDrawerOpen(true)}>打开 Drawer</Button>
              </Space>
              <Modal
                title="Modal 示例"
                open={basicModalOpen}
                onOk={() => setBasicModalOpen(false)}
                onCancel={() => setBasicModalOpen(false)}
                okText="确定"
                cancelText="取消"
              >
                <Typography.Text type="secondary">
                  统一弹层：圆角 radiusLg {tokens.radiusLg}px，底部操作右对齐；抽屉见通用业务组件 DetailDrawer。
                </Typography.Text>
              </Modal>
            </div>
          </ComponentEntry>

          <ComponentEntry name="Toast 全局提示" usage="消息反馈" token={`radiusMd ${tokens.radiusMd}`}>
            <div style={{ padding: 16, background: tokens.colorBgContainer }}>
              <Space size={8} wrap>
                <Button onClick={() => message.success('已保存配置')}>成功</Button>
                <Button onClick={() => message.warning('存在未保存的修改')}>警告</Button>
                <Button onClick={() => message.error('保存失败，请重试')}>错误</Button>
                <Button onClick={() => message.info('这是一条普通提示')}>信息</Button>
              </Space>
            </div>
          </ComponentEntry>

          <ComponentEntry name="Form 校验" usage="表单校验" token={`colorError ${tokens.colorError} · radiusSm ${tokens.radiusSm}`}>
            <div style={{ padding: 16, background: tokens.colorBgContainer, maxWidth: 360 }}>
              <Form layout="vertical" onFinish={() => message.success('校验通过，已提交')}>
                <Form.Item label="名称" name="name" rules={[{ required: true, message: '请输入名称' }]}>
                  <Input placeholder="必填项示例" />
                </Form.Item>
                <Form.Item
                  label="编码"
                  name="code"
                  rules={[
                    { required: true, message: '请输入编码' },
                    { pattern: /^[a-z][a-z0-9_]{0,31}$/, message: '小写字母开头，仅含小写字母/数字/下划线' }
                  ]}
                >
                  <Input placeholder="必填 + 格式校验" />
                </Form.Item>
                <Form.Item style={{ marginBottom: 0 }}>
                  <Space>
                    <Button type="primary" htmlType="submit">提交</Button>
                    <Button htmlType="reset">重置</Button>
                  </Space>
                </Form.Item>
              </Form>
            </div>
          </ComponentEntry>
        </div>
      </div>

      <div>
        <SectionTitle title="四态组件" description="加载（骨架屏）/ 空态 / 错误态 / 无权限，来自 @daos/ui，替代全屏 Spin 与散落的 message.error。" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
          <ComponentEntry name="SkeletonCard" usage="卡片加载">
            <div style={{ padding: 16, background: tokens.colorBgLayout }}>
              <SkeletonCard avatar rows={3} />
            </div>
          </ComponentEntry>
          <ComponentEntry name="SkeletonTable" usage="表格加载">
            <div style={{ padding: 16, background: tokens.colorBgLayout }}>
              <SkeletonTable rows={3} columns={4} />
            </div>
          </ComponentEntry>
          <ComponentEntry name="EmptyState" usage="空数据">
            <EmptyState
              title="还没有数据"
              description="轻量图标 + 一句引导 + 操作，不使用大面积色块。"
              action={<Button type="primary" onClick={() => message.info('已触发新建')}>立即创建</Button>}
              secondaryAction={<Button onClick={() => message.info('已清除筛选')}>清除筛选</Button>}
            />
          </ComponentEntry>
          <ComponentEntry name="ErrorState" usage="加载失败">
            <ErrorState
              description={`请求未能完成，请稍后重试。${retryCount > 0 ? `（已重试 ${retryCount} 次）` : ''}`}
              onRetry={() => {
                setRetryCount((count) => count + 1);
                message.info('已触发重试');
              }}
            />
          </ComponentEntry>
          <ComponentEntry name="ForbiddenState" usage="无权限">
            <ForbiddenState
              description="你没有该模块的访问权限，可联系管理员开通。"
              action={<Button onClick={() => message.info('已发起权限申请')}>申请权限</Button>}
            />
          </ComponentEntry>
        </div>
      </div>

      <div>
        <SectionTitle title="通用业务组件" description="来自 @daos/ui patterns，替代各页自拼的页头/工具行/统计卡/详情抽屉版式。" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
          <ComponentEntry name="PageHeader" usage="页头">
            <div style={{ padding: 16, background: tokens.colorBgLayout }}>
              <PageHeader
                title="页面标题"
                description="一句话说明页面用途"
                extra={<Button type="primary" size="small">主操作</Button>}
              />
            </div>
          </ComponentEntry>
          <ComponentEntry name="LabeledSelect" usage="带 label 筛选">
            <div style={{ padding: 16, background: tokens.colorBgLayout }}>
              <LabeledSelect
                label="发布状态"
                value={galleryStatus}
                width={208}
                popupWidth={224}
                onChange={setGalleryStatus}
                options={[
                  { value: 'all', label: '全部状态 (7)' },
                  { value: 'released', label: '已发布 (3)' },
                  { value: 'unreleased', label: '未发布 (4)' }
                ]}
              />
            </div>
          </ComponentEntry>
          <ComponentEntry name="SectionHeader" usage="分区头">
            <div style={{ padding: 16, background: tokens.colorBgLayout }}>
              <SectionHeader title="最近使用" count={3} style={{ margin: 0 }} />
            </div>
          </ComponentEntry>
          <ComponentEntry name="StatusTag" usage="语义状态">
            <div style={{ padding: 16, background: tokens.colorBgLayout }}>
              <Space size={8} wrap>
                <StatusTag tone="success" dot>已发布</StatusTag>
                <StatusTag tone="warning" dot>未发布</StatusTag>
                <StatusTag tone="error" dot>校验失败</StatusTag>
                <StatusTag tone="info">草稿</StatusTag>
                <StatusTag tone="neutral">未分类</StatusTag>
              </Space>
            </div>
          </ComponentEntry>
          <ComponentEntry name="ToolbarRow" usage="工具行">
            <div style={{ padding: 16, background: tokens.colorBgLayout }}>
              <ToolbarRow
                info={<Typography.Text type="secondary">共 12 条记录</Typography.Text>}
                actions={
                  <Space size={8}>
                    <Button size="small">次要操作</Button>
                    <Button size="small" type="primary">主要操作</Button>
                  </Space>
                }
              />
            </div>
          </ComponentEntry>
          <ComponentEntry name="StatCards" usage="统计卡">
            <div style={{ padding: 16, background: tokens.colorBgLayout }}>
              <StatCards
                items={[
                  { key: 'a', label: '记录数', value: '1,280', hint: '较上周 +12' },
                  { key: 'b', label: '已发布表单', value: '6', hint: '共 8 个' },
                  { key: 'c', label: '今日新增', value: '37' }
                ]}
              />
            </div>
          </ComponentEntry>
          <ComponentEntry name="DetailDrawer" usage="详情抽屉">
            <div style={{ padding: 16, background: tokens.colorBgLayout }}>
              <Button size="small" onClick={() => setDrawerOpen(true)}>打开详情抽屉</Button>
              <DetailDrawer
                title="详情"
                open={drawerOpen}
                onClose={() => setDrawerOpen(false)}
              >
                <Typography.Text type="secondary">
                  统一详情抽屉：默认宽度 min(720px, 100vw - 48px)，关闭时销毁内容。
                </Typography.Text>
              </DetailDrawer>
            </div>
          </ComponentEntry>
        </div>
      </div>

      <div>
        <SectionTitle title="P4 运行态视觉原语" description="看板、审批与附件在运行壳内复用统一的卡片、轨迹、版本和局部四态。" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 16 }}>
          <ComponentEntry name="BoardRecordCard" usage="看板卡片">
            <div style={{ padding: 16, background: tokens.colorBgLayout, overflowX: 'auto' }}>
              <Card
                size="small"
                hoverable
                tabIndex={0}
                role="button"
                style={{ width: 280 }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    message.info('已打开看板记录');
                  }
                }}
                onClick={() => message.info('已打开看板记录')}
              >
                <Space direction="vertical" size={8} style={{ width: '100%' }}>
                  <Typography.Text strong>示例记录标题</Typography.Text>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <Typography.Text type="secondary" style={{ flex: '0 0 76px' }}>状态</Typography.Text>
                    <StatusTag tone="info" dot>处理中</StatusTag>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <Typography.Text type="secondary" style={{ flex: '0 0 76px' }}>负责人</Typography.Text>
                    <Typography.Text>成员名称</Typography.Text>
                  </div>
                  <Button type="link" size="small" style={{ alignSelf: 'flex-start', padding: 0 }}>查看</Button>
                </Space>
              </Card>
            </div>
          </ComponentEntry>

          <ComponentEntry name="ApprovalTimeline" usage="审批轨迹">
            <div style={{ padding: 20, background: tokens.colorBgContainer }}>
              <Timeline
                items={[
                  {
                    color: 'blue',
                    children: (
                      <Space direction="vertical" size={4}>
                        <Space size={8}><Typography.Text strong>发起审批</Typography.Text><Tag>发起人</Tag></Space>
                        <Typography.Text type="secondary">提交记录，指定审批人</Typography.Text>
                      </Space>
                    )
                  },
                  {
                    color: 'blue',
                    children: (
                      <Space direction="vertical" size={4}>
                        <Space size={8}><Typography.Text strong>转交</Typography.Text><Tag>处理人</Tag></Space>
                        <Typography.Text type="secondary">意见与目标成员分行展示</Typography.Text>
                      </Space>
                    )
                  },
                  {
                    color: 'green',
                    children: (
                      <Space direction="vertical" size={4}>
                        <Space size={8}><Typography.Text strong>同意</Typography.Text><StatusTag tone="success">完成</StatusTag></Space>
                        <Typography.Text type="secondary">操作时间使用本地时间格式</Typography.Text>
                      </Space>
                    )
                  }
                ]}
              />
            </div>
          </ComponentEntry>

          <ComponentEntry name="AttachmentVersionList" usage="当前/历史版本">
            <div style={{ padding: 16, background: tokens.colorBgContainer }}>
              {[true, false].map((current) => (
                <div
                  key={String(current)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                    padding: '10px 0',
                    borderTop: current ? 'none' : `1px solid ${tokens.colorBorder}`
                  }}
                >
                  <Tag color={current ? 'blue' : undefined}>{current ? '当前 v2' : '历史 v1'}</Tag>
                  <div style={{ flex: '1 1 180px' }}>
                    <Typography.Text strong style={{ display: 'block' }}>文件名称.pdf</Typography.Text>
                    <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
                      {current ? '256 KB' : '128 KB'} · 上传人 · 上传时间
                    </Typography.Text>
                  </div>
                  <Button size="small">预览</Button>
                  <Button size="small">下载</Button>
                </div>
              ))}
            </div>
          </ComponentEntry>

          <ComponentEntry name="AttachmentPreview" usage="PDF / 图片安全预览">
            <div style={{ padding: 16, background: tokens.colorBgLayout }}>
              <div
                role="img"
                aria-label="附件安全预览区域示例"
                style={{
                  minHeight: 180,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexDirection: 'column',
                  gap: 8,
                  background: tokens.colorBgContainer,
                  border: `1px solid ${tokens.colorBorder}`,
                  borderRadius: tokens.radiusSm
                }}
              >
                <Typography.Title level={5} style={{ margin: 0 }}>PDF / 图片</Typography.Title>
                <Typography.Text type="secondary">认证 Blob 预览；其他类型仅提供下载</Typography.Text>
                <Button size="small">下载原文件</Button>
              </div>
            </div>
          </ComponentEntry>

          <ComponentEntry name="RuntimePanelStates" usage="审批 / 附件四态">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', background: tokens.colorBgLayout }}>
              <div style={{ padding: 12 }}><SkeletonCard rows={2} /></div>
              <EmptyState compact title="暂无审批或附件" description="保留局部操作入口。" />
              <ErrorState compact description="加载失败，可局部重试。" onRetry={() => message.info('已重试')} />
              <ForbiddenState compact description="当前成员无权查看此区域。" />
            </div>
          </ComponentEntry>
        </div>
      </div>

      <div>
        <SectionTitle title="设计器共享组件" description="来自 @daos/designer，供表单/视图/页面设计器复用的属性面板与画布条目。" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
          <ComponentEntry name="PropertyPanel + PanelField + SwitchRow" usage="属性面板">
            <div style={{ padding: 16, background: tokens.colorBgLayout, display: 'flex', justifyContent: 'center' }}>
              <PropertyPanel>
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                  <PanelField label="显示名称">
                    <Input defaultValue="订单编号" />
                  </PanelField>
                  <PanelField label="占宽" layout="inline" labelWidth={64}>
                    <Input defaultValue="整行" />
                  </PanelField>
                  <SwitchRow label="必填" checked />
                  <SwitchRow label="只读" checked={false} onChange={() => message.info('已切换')} />
                </Space>
              </PropertyPanel>
            </div>
          </ComponentEntry>
          <ComponentEntry name="PanelSection + CanvasItemShell" usage="面板分区/画布条目">
            <div style={{ padding: 16, background: tokens.colorBgLayout }}>
              <PanelSection
                title="列配置"
                extra={<Button size="small" type="link">同步表字段</Button>}
              >
                <Space direction="vertical" size={8} style={{ width: '100%' }}>
                  <CanvasItemShell active>
                    <Typography.Text>选中态条目</Typography.Text>
                  </CanvasItemShell>
                  <CanvasItemShell>
                    <Typography.Text>普通条目</Typography.Text>
                  </CanvasItemShell>
                </Space>
              </PanelSection>
            </div>
          </ComponentEntry>
          <ComponentEntry name="PanelInput + PanelSelect + PanelNumber" usage="面板行控件">
            <div style={{ padding: 16, background: tokens.colorBgLayout, display: 'flex', justifyContent: 'center' }}>
              <PropertyPanel>
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                  <PanelInput label="显示名称" value={panelName} onChange={setPanelName} placeholder="请输入" />
                  <PanelInput label="帮助文字" layout="inline" labelWidth={64} value={null} onChange={() => message.info('已输入')} />
                  <PanelSelect
                    label="占宽"
                    value={panelWidth}
                    onChange={setPanelWidth}
                    options={[
                      { label: '整行', value: 24 },
                      { label: '半行', value: 12 },
                      { label: '三分之一', value: 8 }
                    ]}
                  />
                  <PanelNumber label="排序" value={panelSort} onChange={setPanelSort} min={0} />
                </Space>
              </PropertyPanel>
            </div>
          </ComponentEntry>
          <ComponentEntry name="ConditionRow + ConditionValueControl" usage="条件行">
            <div style={{ padding: 16, background: tokens.colorBgLayout }}>
              <Space direction="vertical" size={8} style={{ width: '100%' }}>
                <ConditionRow
                  label="当"
                  fields={GALLERY_CONDITION_FIELDS}
                  fieldId={condFieldId}
                  onFieldChange={setCondFieldId}
                  operators={[
                    { value: 'eq', label: '等于' },
                    { value: 'gt', label: '大于' },
                    { value: 'empty', label: '为空' }
                  ]}
                  operator={condOperator}
                  onOperatorChange={setCondOperator}
                >
                  <ConditionValueControl
                    field={GALLERY_CONDITION_FIELDS.find((field) => field.value === condFieldId)}
                    operator={condOperator}
                    value={condValue}
                    onChange={setCondValue}
                  />
                </ConditionRow>
                <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
                  字段切换保留条件值，值控件形态随字段类型映射，空值操作符隐藏值区。
                </Typography.Text>
              </Space>
            </div>
          </ComponentEntry>
        </div>
      </div>

      <div>
        <SectionTitle title="色彩令牌" description="取值来自 @daos/ui tokens，业务组件禁止写死色值。" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
          <Swatch name="colorPrimary" value={tokens.colorPrimary} />
          <Swatch name="colorPrimaryHover" value={tokens.colorPrimaryHover} />
          <Swatch name="colorPrimaryActive" value={tokens.colorPrimaryActive} />
          <Swatch name="colorPrimaryBg" value={tokens.colorPrimaryBg} />
          <Swatch name="colorPrimaryBorder" value={tokens.colorPrimaryBorder} />
          <Swatch name="colorSuccess" value={tokens.colorSuccess} />
          <Swatch name="colorSuccessBg" value={tokens.colorSuccessBg} />
          <Swatch name="colorSuccessBorder" value={tokens.colorSuccessBorder} />
          <Swatch name="colorWarning" value={tokens.colorWarning} />
          <Swatch name="colorWarningBg" value={tokens.colorWarningBg} />
          <Swatch name="colorWarningBorder" value={tokens.colorWarningBorder} />
          <Swatch name="colorError" value={tokens.colorError} />
          <Swatch name="colorErrorBg" value={tokens.colorErrorBg} />
          <Swatch name="colorErrorBorder" value={tokens.colorErrorBorder} />
          <Swatch name="colorBgLayout" value={tokens.colorBgLayout} />
          <Swatch name="colorBgContainer" value={tokens.colorBgContainer} />
          <Swatch name="colorFillTertiary" value={tokens.colorFillTertiary} />
          <Swatch name="colorTextPrimary" value={tokens.colorTextPrimary} dark />
          <Swatch name="colorTextSecondary" value={tokens.colorTextSecondary} />
          <Swatch name="colorTextSecondaryStrong" value={tokens.colorTextSecondaryStrong} />
          <Swatch name="colorTextTertiary" value={tokens.colorTextTertiary} />
          <Swatch name="colorTextTertiaryStrong" value={tokens.colorTextTertiaryStrong} />
          <Swatch name="colorTextDisabled" value={tokens.colorTextDisabled} />
          <Swatch name="colorBorder" value={tokens.colorBorder} />
        </div>
      </div>

      <div>
        <SectionTitle title="深色代码坞" description="DDL / 迁移 SQL 专用深色色板，与页面浅色主题分离。" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12, marginBottom: 16 }}>
          <Swatch name="colorDockBg" value={tokens.colorDockBg} dark />
          <Swatch name="colorDockSurface" value={tokens.colorDockSurface} dark />
          <Swatch name="colorDockBorder" value={tokens.colorDockBorder} dark />
          <Swatch name="colorDockText" value={tokens.colorDockText} dark />
          <Swatch name="colorDockTextSecondary" value={tokens.colorDockTextSecondary} dark />
          <Swatch name="colorDockTextTertiary" value={tokens.colorDockTextTertiary} dark />
        </div>
        <div
          style={{
            background: tokens.colorDockBg,
            border: `1px solid ${tokens.colorDockBorder}`,
            borderRadius: tokens.radiusMd,
            padding: '12px 16px',
            fontFamily: tokens.fontFamilyMono,
            fontSize: tokens.fontSizeSm,
            lineHeight: '22px'
          }}
        >
          <div style={{ color: tokens.colorDockTextTertiary }}>-- forward</div>
          <div style={{ color: tokens.colorDockText }}>
            ALTER TABLE <span style={{ color: tokens.colorPrimaryHover }}>crm_contract</span> ADD COLUMN
            amount DECIMAL(18, 2);
          </div>
          <div style={{ color: tokens.colorDockTextTertiary }}>-- rollback</div>
        </div>
      </div>

      <div>
        <SectionTitle title="圆角与规格" description="圆角 6 / 8 / 12 三档；高度规格随令牌统一。" />
        <Card styles={{ body: { padding: 20 } }}>
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <SpecItem
              label="圆角 radiusSm"
              value={`${tokens.radiusSm}px`}
              preview={<div style={{ width: 64, height: 32, borderRadius: tokens.radiusSm, background: tokens.colorPrimaryBg, border: `1px solid ${tokens.colorPrimary}` }} />}
            />
            <SpecItem
              label="圆角 radiusMd"
              value={`${tokens.radiusMd}px`}
              preview={<div style={{ width: 64, height: 32, borderRadius: tokens.radiusMd, background: tokens.colorPrimaryBg, border: `1px solid ${tokens.colorPrimary}` }} />}
            />
            <SpecItem
              label="圆角 radiusLg"
              value={`${tokens.radiusLg}px`}
              preview={<div style={{ width: 64, height: 32, borderRadius: tokens.radiusLg, background: tokens.colorPrimaryBg, border: `1px solid ${tokens.colorPrimary}` }} />}
            />
            <Divider style={{ margin: 0 }} />
            <SpecItem
              label="控件高度"
              value={`${tokens.controlHeight}px`}
              preview={<Button type="primary">按钮</Button>}
            />
            <SpecItem
              label="顶部栏高"
              value={`${tokens.headerHeight}px`}
              preview={<div style={{ height: 20, borderRadius: tokens.radiusSm, background: tokens.colorFillTertiary, border: `1px solid ${tokens.colorBorder}`, display: 'flex', alignItems: 'center', padding: '0 8px', fontSize: tokens.fontSizeSm, color: tokens.colorTextSecondary }}>Header</div>}
            />
            <SpecItem
              label="工具栏高"
              value={`${tokens.toolbarHeight}px`}
              preview={<div style={{ height: 16, borderRadius: tokens.radiusSm, background: tokens.colorFillTertiary, border: `1px solid ${tokens.colorBorder}`, display: 'flex', alignItems: 'center', padding: '0 8px', fontSize: tokens.fontSizeSm, color: tokens.colorTextSecondary }}>Toolbar</div>}
            />
            <SpecItem
              label="状态区高"
              value={`${tokens.statusBarHeight}px`}
              preview={<div style={{ height: 12, borderRadius: tokens.radiusSm, background: tokens.colorFillTertiary, border: `1px solid ${tokens.colorBorder}`, display: 'flex', alignItems: 'center', padding: '0 8px', fontSize: tokens.fontSizeSm, color: tokens.colorTextSecondary }}>Status</div>}
            />
            <SpecItem
              label="字号"
              value={`${tokens.fontSizeSm} / ${tokens.fontSizeMd} / ${tokens.fontSizeLg} / ${tokens.fontSizeHeading}`}
              preview={
                <Space size={12}>
                  <span style={{ fontSize: tokens.fontSizeSm, color: tokens.colorTextSecondary }}>12 辅助</span>
                  <span style={{ fontSize: tokens.fontSizeMd, color: tokens.colorTextPrimary }}>14 正文</span>
                  <span style={{ fontSize: tokens.fontSizeLg, color: tokens.colorTextPrimary }}>16 强调</span>
                  <span style={{ fontSize: tokens.fontSizeHeading, color: tokens.colorTextPrimary }}>18 标题</span>
                </Space>
              }
            />
          </Space>
        </Card>
      </div>
    </Space>
  );
}
