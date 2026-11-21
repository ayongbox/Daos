import type { ReactNode } from 'react';
import { Form, Modal, type FormInstance } from 'antd';

/**
 * 表单交互组件：各页面「Modal + Form + 提交」样板的统一壳。
 * 只消费 antd，表单项仍由调用方以 children 提供。
 */

export interface ModalFormProps {
  title: ReactNode;
  open: boolean;
  /** 受控表单实例：外部回填与提交都挂在该实例上。 */
  form: FormInstance;
  /** 校验通过后的提交回调。 */
  onSubmit: (values: any) => void | Promise<void>;
  onCancel: () => void;
  /** 提交中状态，锁定确定按钮。 */
  confirmLoading?: boolean;
  okText?: string;
  cancelText?: string;
  width?: number | string;
  /** 表单初始值（如新建场景的默认项）。 */
  initialValues?: Record<string, unknown>;
  /** 必填星号策略，缺省展示必填标记。 */
  requiredMark?: boolean | 'optional';
  children: ReactNode;
}

/**
 * 弹窗表单：统一 okText/cancelText、提交触发（确定=校验并提交）与关闭即销毁行为，
 * 替换各页自拼的 Modal + Form 样板。
 */
export function ModalForm({
  title,
  open,
  form,
  onSubmit,
  onCancel,
  confirmLoading,
  okText = '保存',
  cancelText = '取消',
  width,
  initialValues,
  requiredMark,
  children
}: ModalFormProps) {
  return (
    <Modal
      title={title}
      open={open}
      onCancel={onCancel}
      onOk={() => form.submit()}
      okText={okText}
      cancelText={cancelText}
      confirmLoading={confirmLoading}
      destroyOnHidden
      width={width}
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={onSubmit}
        initialValues={initialValues}
        requiredMark={requiredMark}
      >
        {children}
      </Form>
    </Modal>
  );
}
