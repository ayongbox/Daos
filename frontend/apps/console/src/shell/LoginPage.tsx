import { useState } from 'react';
import { InfoCircleOutlined, WarningOutlined } from '@ant-design/icons';
import { Button, Checkbox, Form, Input } from 'antd';
import { requiredRule, tokens } from '@daos/ui';
import { api, errorText, tokenStore } from '../api';

interface LoginValues {
  tenantId: string;
  username: string;
  password: string;
}

/** 「记住租户」本地留存键：只保存租户标识，不保存账号密码。 */
const REMEMBER_TENANT_KEY = 'daos.login.tenant';

const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

/** 必填标签：4px 红点标记（设计稿 B1 表单语法，替代 antd 星号）。 */
function FieldLabel({ text }: { text: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13, color: tokens.colorTextSecondary }}>
      <span style={{ width: 4, height: 4, borderRadius: '50%', background: tokens.colorError, flex: 'none' }} />
      {text}
    </span>
  );
}

/** 左侧品牌区：设计器画布母题（12px 点阵、白卡节点、1.5px 关系连线、选中卡手柄）。 */
function CanvasMotif() {
  const cardFill = tokens.colorBgContainer;
  const line = tokens.colorBorder;
  const wire = tokens.colorTextSecondary;
  return (
    <svg width={620} height={420} viewBox="0 0 620 420" aria-hidden="true" style={{ display: 'block' }}>
      {/* 关系连线（选中相关连线走主色） */}
      <path d="M230 118 C 276 118, 282 210, 328 210" stroke={wire} strokeWidth={1.5} fill="none" />
      <path d="M230 132 C 272 132, 286 332, 328 332" stroke={wire} strokeWidth={1.5} fill="none" />
      <path d="M456 224 C 500 224, 500 118, 540 118" stroke={tokens.colorPrimary} strokeWidth={1.5} fill="none" />
      <circle cx={230} cy={125} r={3} fill={cardFill} stroke={wire} strokeWidth={1.5} />
      <circle cx={328} cy={210} r={3} fill={cardFill} stroke={wire} strokeWidth={1.5} />
      <circle cx={328} cy={332} r={3} fill={cardFill} stroke={wire} strokeWidth={1.5} />
      <circle cx={456} cy={224} r={3} fill={cardFill} stroke={tokens.colorPrimary} strokeWidth={1.5} />
      <circle cx={540} cy={118} r={3} fill={cardFill} stroke={tokens.colorPrimary} strokeWidth={1.5} />

      {/* 节点卡 A：供应商 */}
      <rect x={24} y={72} width={206} height={106} rx={8} fill={cardFill} stroke={line} strokeWidth={1.5} />
      <path d="M24 102h206" stroke={line} strokeWidth={1.5} />
      <text x={40} y={93} fontFamily={tokens.fontFamily} fontSize={13} fontWeight={600} fill={tokens.colorTextPrimary}>
        供应商
      </text>
      <text x={150} y={93} fontFamily={MONO} fontSize={12} fill={tokens.colorTextSecondary}>
        suppliers
      </text>
      <circle cx={42} cy={122} r={3} fill={tokens.colorError} />
      <path d="M52 122h58" stroke={line} strokeWidth={1.5} strokeLinecap="round" />
      <circle cx={42} cy={140} r={3} fill={tokens.colorWarning} />
      <path d="M52 140h76" stroke={line} strokeWidth={1.5} strokeLinecap="round" />
      <circle cx={42} cy={158} r={3} fill={tokens.colorSuccess} />
      <path d="M52 158h44" stroke={line} strokeWidth={1.5} strokeLinecap="round" />

      {/* 节点卡 B：采购单（选中态：主色描边 + 四角手柄） */}
      <rect x={328} y={158} width={180} height={118} rx={8} fill={cardFill} stroke={tokens.colorPrimary} strokeWidth={1} />
      <path d="M328 192h180" stroke={line} strokeWidth={1.5} />
      <text x={344} y={181} fontFamily={tokens.fontFamily} fontSize={13} fontWeight={600} fill={tokens.colorTextPrimary}>
        采购单
      </text>
      <text x={436} y={181} fontFamily={MONO} fontSize={12} fill={tokens.colorTextSecondary}>
        orders
      </text>
      <circle cx={346} cy={212} r={3} fill={tokens.colorPrimary} />
      <path d="M356 212h64" stroke={line} strokeWidth={1.5} strokeLinecap="round" />
      <circle cx={346} cy={230} r={3} fill={tokens.colorSuccess} />
      <path d="M356 230h82" stroke={line} strokeWidth={1.5} strokeLinecap="round" />
      <circle cx={346} cy={248} r={3} fill={tokens.colorWarning} />
      <path d="M356 248h50" stroke={line} strokeWidth={1.5} strokeLinecap="round" />
      <rect x={324} y={154} width={8} height={8} rx={1.5} fill={cardFill} stroke={tokens.colorPrimary} />
      <rect x={504} y={154} width={8} height={8} rx={1.5} fill={cardFill} stroke={tokens.colorPrimary} />
      <rect x={324} y={272} width={8} height={8} rx={1.5} fill={cardFill} stroke={tokens.colorPrimary} />
      <rect x={504} y={272} width={8} height={8} rx={1.5} fill={cardFill} stroke={tokens.colorPrimary} />

      {/* 节点卡 C：合同 */}
      <rect x={328} y={304} width={176} height={82} rx={8} fill={cardFill} stroke={line} strokeWidth={1.5} />
      <path d="M328 334h176" stroke={line} strokeWidth={1.5} />
      <text x={344} y={325} fontFamily={tokens.fontFamily} fontSize={13} fontWeight={600} fill={tokens.colorTextPrimary}>
        合同
      </text>
      <text x={416} y={325} fontFamily={MONO} fontSize={12} fill={tokens.colorTextSecondary}>
        contracts
      </text>
      <circle cx={346} cy={354} r={3} fill={tokens.colorWarning} />
      <path d="M356 354h58" stroke={line} strokeWidth={1.5} strokeLinecap="round" />
      <circle cx={346} cy={370} r={3} fill={tokens.colorPrimary} />
      <path d="M356 370h44" stroke={line} strokeWidth={1.5} strokeLinecap="round" />

      {/* 右上小节点：运行端 */}
      <rect x={500} y={76} width={88} height={52} rx={8} fill={cardFill} stroke={line} strokeWidth={1.5} />
      <path d="M516 96h40M516 108h26" stroke={line} strokeWidth={1.5} strokeLinecap="round" />
      <circle cx={568} cy={96} r={3} fill={tokens.colorSuccess} />
    </svg>
  );
}

export function LoginPage({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remembered] = useState(() => window.localStorage.getItem(REMEMBER_TENANT_KEY) ?? '');
  const [remember, setRemember] = useState(() => window.localStorage.getItem(REMEMBER_TENANT_KEY) !== null);

  const submit = async (values: LoginValues) => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.login(values.tenantId, values.username, values.password);
      tokenStore.set(result.token);
      if (remember) {
        window.localStorage.setItem(REMEMBER_TENANT_KEY, values.tenantId);
      } else {
        window.localStorage.removeItem(REMEMBER_TENANT_KEY);
      }
      onLoggedIn();
    } catch (cause) {
      // 登录接口的 401 是「账号或密码错误」，不走全局会话失效静默收口
      setError(errorText(cause, '登录失败') ?? '账号或密码错误');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', background: tokens.colorBgContainer, fontFamily: tokens.fontFamily }}>
      {/* ───── 左 55% 品牌区 ───── */}
      <div style={{ width: '55%', flex: 'none', background: tokens.colorBgLayout, position: 'relative', overflow: 'hidden' }}>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `radial-gradient(circle, ${tokens.colorTextDisabled} 1.2px, transparent 1.2px)`,
            backgroundSize: '12px 12px',
            opacity: 0.55
          }}
        />
        <div style={{ position: 'absolute', left: 64, top: 60, fontSize: 40, fontWeight: 600, letterSpacing: '.2px', color: tokens.colorTextPrimary }}>
          D<span style={{ color: tokens.colorPrimary, fontStyle: 'normal' }}>a</span>os
        </div>
        <div style={{ position: 'absolute', left: 64, top: 118, fontSize: tokens.fontSizeHeading, color: tokens.colorTextSecondary }}>
          低代码应用平台
        </div>
        <div style={{ position: 'absolute', right: 40, top: 225 }}>
          <CanvasMotif />
        </div>
        <div style={{ position: 'absolute', left: 64, bottom: 56, fontFamily: MONO, fontSize: tokens.fontSizeSm, color: tokens.colorTextTertiary }}>
          12px dot grid / 1.5px 连线
        </div>
      </div>

      {/* ───── 右 45% 登录卡 ───── */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: tokens.colorBgContainer }}>
        <div style={{ width: 400 }}>
          <div style={{ fontSize: tokens.fontSizeHeading, fontWeight: 600 }}>登录 Daos</div>
          <div style={{ marginTop: 6, marginBottom: 24, fontSize: 13, color: tokens.colorTextSecondary }}>
            进入租户工作区，继续搭建你的应用
          </div>

          <Form<LoginValues> layout="vertical" onFinish={submit} requiredMark={false} initialValues={{ tenantId: remembered }}>
            <Form.Item name="tenantId" label={<FieldLabel text="租户" />} rules={[requiredRule('请输入租户')]} style={{ marginBottom: 18 }}>
              <Input placeholder="租户标识" autoComplete="organization" />
            </Form.Item>
            <Form.Item name="username" label={<FieldLabel text="账号" />} rules={[requiredRule('请输入账号')]} style={{ marginBottom: 18 }}>
              <Input placeholder="账号 / 邮箱" autoComplete="username" />
            </Form.Item>
            <Form.Item name="password" label={<FieldLabel text="密码" />} rules={[requiredRule('请输入密码')]} style={{ marginBottom: 18 }}>
              <Input.Password placeholder="密码" autoComplete="current-password" visibilityToggle={false} />
            </Form.Item>

            <div style={{ margin: '4px 0 20px' }}>
              <Checkbox checked={remember} onChange={(event) => setRemember(event.target.checked)}>
                <span style={{ fontSize: 13 }}>记住租户</span>
              </Checkbox>
            </div>

            {error ? (
              <div style={{ marginBottom: 16, fontSize: 12, color: tokens.colorError, display: 'flex', alignItems: 'center', gap: 4 }}>
                <WarningOutlined />
                {error}
              </div>
            ) : null}

            <Button type="primary" htmlType="submit" loading={loading} block>
              登录
            </Button>
          </Form>

          <div
            style={{
              marginTop: 14,
              fontSize: 13,
              color: tokens.colorTextSecondary,
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <InfoCircleOutlined style={{ color: tokens.colorTextTertiary }} />
            账号由组织管理员分配，遇到问题请联系管理员
          </div>
        </div>
      </div>
    </div>
  );
}
