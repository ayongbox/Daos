import {
  ApartmentOutlined,
  AppstoreOutlined,
  AuditOutlined,
  BankOutlined,
  BarcodeOutlined,
  BarChartOutlined,
  BellOutlined,
  BookOutlined,
  BranchesOutlined,
  BulbOutlined,
  CalendarOutlined,
  CarOutlined,
  CheckSquareOutlined,
  ClockCircleOutlined,
  CloudOutlined,
  ClusterOutlined,
  ContactsOutlined,
  CustomerServiceOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  DeploymentUnitOutlined,
  DollarOutlined,
  EnvironmentOutlined,
  ExperimentOutlined,
  FileSearchOutlined,
  FileTextOutlined,
  FlagOutlined,
  FolderOutlined,
  FormOutlined,
  FundOutlined,
  GlobalOutlined,
  HeartOutlined,
  HistoryOutlined,
  HomeOutlined,
  KeyOutlined,
  LineChartOutlined,
  LockOutlined,
  MailOutlined,
  MedicineBoxOutlined,
  MessageOutlined,
  MobileOutlined,
  MonitorOutlined,
  NodeIndexOutlined,
  PhoneOutlined,
  PictureOutlined,
  PieChartOutlined,
  ProjectOutlined,
  QrcodeOutlined,
  ReadOutlined,
  RiseOutlined,
  RocketOutlined,
  SafetyCertificateOutlined,
  ScanOutlined,
  ScheduleOutlined,
  ShopOutlined,
  ShoppingCartOutlined,
  ShoppingOutlined,
  StarOutlined,
  SyncOutlined,
  TableOutlined,
  TagsOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  TrophyOutlined,
  TruckOutlined,
  UserOutlined,
  VideoCameraOutlined,
  WalletOutlined
} from '@ant-design/icons';
import { Input, Popover } from 'antd';
import { useMemo, useState } from 'react';
import type { ComponentType, CSSProperties } from 'react';
import { tokens } from './index';

type IconComponent = ComponentType<{ style?: CSSProperties }>;

interface IconOption {
  key: string;
  label: string;
  Icon: IconComponent;
}

/** 通用图标注册表：图标键（antd Outlined 组件名）→ 中文展示名，供应用、页面菜单等各业务共用。 */
const ICON_OPTIONS: IconOption[] = [
  { key: 'AppstoreOutlined', label: '应用', Icon: AppstoreOutlined },
  { key: 'HomeOutlined', label: '首页', Icon: HomeOutlined },
  { key: 'TeamOutlined', label: '团队', Icon: TeamOutlined },
  { key: 'UserOutlined', label: '用户', Icon: UserOutlined },
  { key: 'ContactsOutlined', label: '联系人', Icon: ContactsOutlined },
  { key: 'ShopOutlined', label: '门店', Icon: ShopOutlined },
  { key: 'ShoppingOutlined', label: '商品', Icon: ShoppingOutlined },
  { key: 'ShoppingCartOutlined', label: '订单', Icon: ShoppingCartOutlined },
  { key: 'TagsOutlined', label: '标签', Icon: TagsOutlined },
  { key: 'DollarOutlined', label: '金额', Icon: DollarOutlined },
  { key: 'WalletOutlined', label: '财务', Icon: WalletOutlined },
  { key: 'BankOutlined', label: '机构', Icon: BankOutlined },
  { key: 'FileTextOutlined', label: '文档', Icon: FileTextOutlined },
  { key: 'FolderOutlined', label: '文件夹', Icon: FolderOutlined },
  { key: 'DatabaseOutlined', label: '数据', Icon: DatabaseOutlined },
  { key: 'TableOutlined', label: '数据表', Icon: TableOutlined },
  { key: 'FormOutlined', label: '表单', Icon: FormOutlined },
  { key: 'BookOutlined', label: '知识库', Icon: BookOutlined },
  { key: 'FileSearchOutlined', label: '检索', Icon: FileSearchOutlined },
  { key: 'AuditOutlined', label: '审批', Icon: AuditOutlined },
  { key: 'CalendarOutlined', label: '日历', Icon: CalendarOutlined },
  { key: 'ClockCircleOutlined', label: '时间', Icon: ClockCircleOutlined },
  { key: 'ScheduleOutlined', label: '日程', Icon: ScheduleOutlined },
  { key: 'CheckSquareOutlined', label: '任务', Icon: CheckSquareOutlined },
  { key: 'ProjectOutlined', label: '项目', Icon: ProjectOutlined },
  { key: 'DeploymentUnitOutlined', label: '架构', Icon: DeploymentUnitOutlined },
  { key: 'ApartmentOutlined', label: '组织', Icon: ApartmentOutlined },
  { key: 'ClusterOutlined', label: '集群', Icon: ClusterOutlined },
  { key: 'BranchesOutlined', label: '分支', Icon: BranchesOutlined },
  { key: 'NodeIndexOutlined', label: '流程', Icon: NodeIndexOutlined },
  { key: 'BarChartOutlined', label: '柱状图', Icon: BarChartOutlined },
  { key: 'LineChartOutlined', label: '折线图', Icon: LineChartOutlined },
  { key: 'PieChartOutlined', label: '饼图', Icon: PieChartOutlined },
  { key: 'FundOutlined', label: '趋势', Icon: FundOutlined },
  { key: 'DashboardOutlined', label: '仪表盘', Icon: DashboardOutlined },
  { key: 'RiseOutlined', label: '增长', Icon: RiseOutlined },
  { key: 'TrophyOutlined', label: '目标', Icon: TrophyOutlined },
  { key: 'StarOutlined', label: '收藏', Icon: StarOutlined },
  { key: 'CustomerServiceOutlined', label: '客服', Icon: CustomerServiceOutlined },
  { key: 'MessageOutlined', label: '消息', Icon: MessageOutlined },
  { key: 'MailOutlined', label: '邮件', Icon: MailOutlined },
  { key: 'PhoneOutlined', label: '电话', Icon: PhoneOutlined },
  { key: 'BellOutlined', label: '通知', Icon: BellOutlined },
  { key: 'SafetyCertificateOutlined', label: '安全', Icon: SafetyCertificateOutlined },
  { key: 'LockOutlined', label: '权限', Icon: LockOutlined },
  { key: 'KeyOutlined', label: '密钥', Icon: KeyOutlined },
  { key: 'EnvironmentOutlined', label: '位置', Icon: EnvironmentOutlined },
  { key: 'CarOutlined', label: '车辆', Icon: CarOutlined },
  { key: 'TruckOutlined', label: '物流', Icon: TruckOutlined },
  { key: 'MedicineBoxOutlined', label: '医疗', Icon: MedicineBoxOutlined },
  { key: 'ReadOutlined', label: '教育', Icon: ReadOutlined },
  { key: 'RocketOutlined', label: '启动', Icon: RocketOutlined },
  { key: 'ThunderboltOutlined', label: '自动化', Icon: ThunderboltOutlined },
  { key: 'BulbOutlined', label: '创意', Icon: BulbOutlined },
  { key: 'ExperimentOutlined', label: '实验', Icon: ExperimentOutlined },
  { key: 'GlobalOutlined', label: '全球', Icon: GlobalOutlined },
  { key: 'CloudOutlined', label: '云服务', Icon: CloudOutlined },
  { key: 'MonitorOutlined', label: '设备', Icon: MonitorOutlined },
  { key: 'MobileOutlined', label: '移动端', Icon: MobileOutlined },
  { key: 'QrcodeOutlined', label: '二维码', Icon: QrcodeOutlined },
  { key: 'ScanOutlined', label: '扫码', Icon: ScanOutlined },
  { key: 'BarcodeOutlined', label: '条码', Icon: BarcodeOutlined },
  { key: 'PictureOutlined', label: '图片', Icon: PictureOutlined },
  { key: 'VideoCameraOutlined', label: '视频', Icon: VideoCameraOutlined },
  { key: 'FlagOutlined', label: '标记', Icon: FlagOutlined },
  { key: 'SyncOutlined', label: '同步', Icon: SyncOutlined },
  { key: 'HistoryOutlined', label: '历史', Icon: HistoryOutlined },
  { key: 'HeartOutlined', label: '健康', Icon: HeartOutlined }
];

const ICON_MAP = new Map(ICON_OPTIONS.map((option) => [option.key, option]));

/** 兼容早期写入的图标键，避免存量数据失去图标。 */
const LEGACY_ICONS: Record<string, string> = {
  grid: 'AppstoreOutlined',
  users: 'TeamOutlined',
  cart: 'ShoppingCartOutlined',
  doc: 'FileTextOutlined',
  chart: 'BarChartOutlined',
  bolt: 'ThunderboltOutlined'
};

function resolveOption(icon?: string | null): IconOption | undefined {
  if (!icon) return undefined;
  return ICON_MAP.get(LEGACY_ICONS[icon] ?? icon);
}

/** 图标展示名：选择器、表单与摘要共用同一份中文名。 */
export function appIconLabel(icon?: string | null): string {
  return resolveOption(icon)?.label ?? '默认图标';
}

/** 应用图标盒：圆角盒 + 图标字形，无图标时回退应用名首字。 */
export function AppIcon({
  icon,
  name,
  size = 40,
  variant = 'primary'
}: {
  icon?: string | null;
  name: string;
  size?: number;
  /** primary：主色浅底（工作台等）；neutral：灰底描边（应用卡等弱化场景）。 */
  variant?: 'primary' | 'neutral';
}) {
  const option = resolveOption(icon);
  const neutral = variant === 'neutral';
  return (
    <div
      style={{
        width: size,
        height: size,
        boxSizing: 'border-box',
        borderRadius: tokens.radiusMd,
        background: neutral ? tokens.colorFillTertiary : tokens.colorPrimaryBg,
        border: neutral ? `1px solid ${tokens.colorBorder}` : 'none',
        color: neutral ? tokens.colorTextPrimary : tokens.colorPrimary,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0
      }}
    >
      {option ? (
        <option.Icon style={{ fontSize: Math.round(size * 0.5) }} />
      ) : (
        <span style={{ fontSize: Math.round(size * 0.4), fontWeight: 600 }}>
          {name.trim().charAt(0) || '应'}
        </span>
      )}
    </div>
  );
}

/**
 * 通用图标选择器：方形图标按钮触发，弹出「通用图标」面板（搜索 + 10 列网格）。
 * 图标值为注册表图标键，应用、页面菜单等业务复用同一套选择交互。
 */
export function IconPicker({
  value,
  onChange,
  size = 32,
  disabled
}: {
  value?: string;
  onChange?: (value: string) => void;
  /** 触发按钮边长。 */
  size?: number;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = resolveOption(value);
  const options = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return ICON_OPTIONS;
    return ICON_OPTIONS.filter(
      (option) => option.label.includes(keyword) || option.key.toLowerCase().includes(keyword)
    );
  }, [query]);

  return (
    <Popover
      trigger="click"
      placement="bottomLeft"
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery('');
      }}
      content={
        <div style={{ width: 372 }}>
          <Input
            allowClear
            size="small"
            placeholder="搜索图标名称"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(10, 1fr)',
              gap: 6,
              marginTop: 8,
              maxHeight: 232,
              overflowY: 'auto'
            }}
          >
            {options.map((option) => {
              const active = selected?.key === option.key;
              const Icon = option.Icon;
              return (
                <button
                  key={option.key}
                  type="button"
                  title={option.label}
                  aria-label={option.label}
                  aria-pressed={active}
                  onClick={() => {
                    onChange?.(option.key);
                    setOpen(false);
                    setQuery('');
                  }}
                  style={{
                    height: 32,
                    padding: 0,
                    borderRadius: tokens.radiusSm,
                    border: '1px solid transparent',
                    background: active ? tokens.colorPrimaryBg : 'transparent',
                    color: active ? tokens.colorPrimary : tokens.colorTextSecondary,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <Icon style={{ fontSize: 16 }} />
                </button>
              );
            })}
            {options.length === 0 ? (
              <span style={{ gridColumn: '1 / -1', fontSize: tokens.fontSizeSm, color: tokens.colorTextTertiary }}>
                没有匹配的图标
              </span>
            ) : null}
          </div>
          <div
            style={{
              marginTop: 8,
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: tokens.fontSizeSm
            }}
          >
            <span style={{ color: tokens.colorTextSecondary }}>
              当前图标
              <span style={{ marginLeft: 4, color: tokens.colorTextPrimary, fontWeight: 500 }}>
                {appIconLabel(value)}
              </span>
            </span>
            <span style={{ color: tokens.colorTextTertiary }}>
              {query ? `匹配 ${options.length} 个图标` : `共 ${options.length} 个图标`}
            </span>
          </div>
        </div>
      }
    >
      <button
        type="button"
        disabled={disabled}
        title={selected ? `选择图标（当前：${selected.label}）` : '选择图标'}
        aria-label={selected ? `选择图标（当前：${selected.label}）` : '选择图标'}
        style={{
          width: size,
          height: size,
          padding: 0,
          borderRadius: tokens.radiusSm,
          border: `1px solid ${open ? tokens.colorPrimary : tokens.colorBorder}`,
          background: open ? tokens.colorPrimaryBg : tokens.colorBgContainer,
          color: open ? tokens.colorPrimary : tokens.colorTextSecondary,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.6 : 1
        }}
      >
        {selected ? (
          <selected.Icon style={{ fontSize: Math.round(size * 0.55) }} />
        ) : (
          <AppstoreOutlined style={{ fontSize: Math.round(size * 0.55) }} />
        )}
      </button>
    </Popover>
  );
}
