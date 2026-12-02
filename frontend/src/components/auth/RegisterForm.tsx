"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Button, Checkbox, ErrorAlert, FormField, Input, useToast } from "@/components/ui";
import { isApiError } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/AuthProvider";
import { validateRegister, type FieldErrors, type RegisterInput } from "@/lib/auth/validation";
import { useAuthRedirect } from "./useAuthRedirect";
import { useFocusFirstError } from "./useFocusFirstError";

const EMPTY: RegisterInput = { full_name: "", email: "", password: "", confirm: "", agree: false };

export function RegisterForm() {
  const { register } = useAuth();
  const toast = useToast();
  const next = useAuthRedirect();

  const [form, setForm] = useState<RegisterInput>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useFocusFirstError(errors);

  const set = <K extends keyof RegisterInput>(key: K, value: RegisterInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);
    const found = validateRegister(form);
    setErrors(found);
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      await register({
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      toast.success("Tạo tài khoản thành công. Chào mừng bạn đến với CharityConnect!");
    } catch (err) {
      if (isApiError(err) && err.status === 422) setErrors(err.fieldErrors);
      else if (isApiError(err) && err.code === "email_taken") setErrors({ email: err.message });
      else setFormError(err);
    } finally {
      setSubmitting(false);
    }
  }

  const loginHref = next !== "/" ? `/login?next=${encodeURIComponent(next)}` : "/login";

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-4">
      <ErrorAlert error={formError} title="Đăng ký không thành công" />

      <FormField label="Họ và tên" required error={errors.full_name}>
        <Input
          name="full_name"
          autoComplete="name"
          placeholder="Nhập họ và tên"
          maxLength={150}
          value={form.full_name}
          onChange={(e) => set("full_name", e.target.value)}
        />
      </FormField>
      <FormField label="Email" required error={errors.email}>
        <Input
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="Nhập địa chỉ email"
          value={form.email}
          onChange={(e) => set("email", e.target.value)}
        />
      </FormField>
      <FormField
        label="Mật khẩu"
        required
        error={errors.password}
        hint="Tối thiểu 8 ký tự, có cả chữ và số"
      >
        <Input
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder="Nhập mật khẩu"
          value={form.password}
          onChange={(e) => set("password", e.target.value)}
        />
      </FormField>
      <FormField label="Xác nhận mật khẩu" required error={errors.confirm}>
        <Input
          name="confirm"
          type="password"
          autoComplete="new-password"
          placeholder="Nhập lại mật khẩu"
          value={form.confirm}
          onChange={(e) => set("confirm", e.target.value)}
        />
      </FormField>

      <div className="space-y-1">
        <Checkbox
          name="agree"
          label="Tôi đồng ý với điều khoản sử dụng"
          checked={form.agree}
          aria-invalid={errors.agree ? true : undefined}
          aria-describedby={errors.agree ? "agree-error" : undefined}
          onChange={(e) => set("agree", e.target.checked)}
        />
        {errors.agree && (
          <p id="agree-error" role="alert" className="text-xs text-red-600">{errors.agree}</p>
        )}
      </div>

      <Button type="submit" block loading={submitting}>
        Đăng ký
      </Button>

      <p className="text-center text-sm text-muted">
        Đã có tài khoản?{" "}
        <Link href={loginHref} className="font-medium text-brand-700 hover:underline">
          Đăng nhập
        </Link>
      </p>
    </form>
  );
}
