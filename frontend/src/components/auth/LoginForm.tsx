"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Alert, Button, ErrorAlert, FormField, Input, useToast } from "@/components/ui";
import { isApiError } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/AuthProvider";
import { validateLogin, type FieldErrors } from "@/lib/auth/validation";
import { useAuthRedirect } from "./useAuthRedirect";
import { useFocusFirstError } from "./useFocusFirstError";

export function LoginForm() {
  const { login } = useAuth();
  const toast = useToast();
  const next = useAuthRedirect();
  const params = useSearchParams();
  const expired = params.get("reason") === "expired";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useFocusFirstError(errors);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);
    const found = validateLogin({ email, password });
    setErrors(found);
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      toast.success(`Xin chào, ${user.full_name}!`);
      // useAuthRedirect tự chuyển sang trang `next`
    } catch (err) {
      setPassword("");
      if (isApiError(err) && err.status === 422) setErrors(err.fieldErrors);
      else setFormError(err);
    } finally {
      setSubmitting(false);
    }
  }

  const registerHref = next !== "/" ? `/register?next=${encodeURIComponent(next)}` : "/register";

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-4">
      {expired && !formError && (
        <Alert tone="warning">Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.</Alert>
      )}
      <ErrorAlert error={formError} title="Đăng nhập không thành công" />

      <FormField label="Email" required error={errors.email}>
        <Input
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="Nhập địa chỉ email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </FormField>
      <FormField label="Mật khẩu" required error={errors.password}>
        <Input
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="Nhập mật khẩu"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </FormField>

      <Button type="submit" block loading={submitting}>
        Đăng nhập
      </Button>

      <p className="text-center text-sm text-muted">
        Chưa có tài khoản?{" "}
        <Link href={registerHref} className="font-medium text-brand-700 hover:underline">
          Đăng ký
        </Link>
      </p>
    </form>
  );
}
