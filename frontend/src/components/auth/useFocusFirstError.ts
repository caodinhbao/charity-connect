"use client";

import { useEffect, useRef } from "react";

/** Có lỗi mới → đưa con trỏ tới ô lỗi đầu tiên (người dùng bàn phím/trình đọc màn hình) */
export function useFocusFirstError(errors: Record<string, string>) {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!Object.keys(errors).length) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);
  return formRef;
}
