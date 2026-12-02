"use client";

import {
  cloneElement,
  forwardRef,
  isValidElement,
  useId,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";

import { cn } from "@/lib/cn";

const CONTROL =
  "block w-full rounded-lg border bg-surface px-3 text-sm text-ink placeholder:text-muted/70 " +
  "transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500/40 " +
  "disabled:cursor-not-allowed disabled:bg-canvas";

function controlClass(invalid?: boolean, extra?: string) {
  return cn(
    CONTROL,
    invalid ? "border-red-500 focus:border-red-500" : "border-line focus:border-brand-500",
    extra,
  );
}

interface ControlProps {
  invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & ControlProps>(
  function Input({ invalid, className, ...props }, ref) {
    return (
      <input ref={ref} aria-invalid={invalid || undefined}
             className={controlClass(invalid, cn("h-10", className))} {...props} />
    );
  },
);

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement> & ControlProps
>(function Textarea({ invalid, className, rows = 4, ...props }, ref) {
  return (
    <textarea ref={ref} rows={rows} aria-invalid={invalid || undefined}
              className={controlClass(invalid, cn("py-2", className))} {...props} />
  );
});

export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement> & ControlProps
>(function Select({ invalid, className, children, ...props }, ref) {
  return (
    <select ref={ref} aria-invalid={invalid || undefined}
            className={controlClass(invalid, cn("h-10 pr-8", className))} {...props}>
      {children}
    </select>
  );
});

export function Checkbox({
  label,
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  return (
    <label className={cn("inline-flex cursor-pointer items-center gap-2 text-sm", className)}>
      <input type="checkbox" className="h-4 w-4 rounded border-line accent-brand-600" {...props} />
      {label}
    </label>
  );
}

interface FormFieldProps {
  label: ReactNode;
  /** Thông báo lỗi dưới ô (vd. từ `ApiError.fieldErrors[name]`) */
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  className?: string;
  /** Một Input / Textarea / Select – tự gắn id, aria và trạng thái lỗi */
  children: ReactElement<{
    id?: string;
    invalid?: boolean;
    required?: boolean;
    "aria-describedby"?: string;
  }>;
}

/**
 *   <FormField label="Email" required error={errors.email}>
 *     <Input type="email" name="email" />
 *   </FormField>
 */
export function FormField({ label, error, hint, required, className, children }: FormFieldProps) {
  const id = useId();
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ");
  const control = isValidElement(children)
    ? cloneElement(children, {
        id: children.props.id ?? id,
        invalid: Boolean(error) || children.props.invalid,
        required: required ?? children.props.required,
        "aria-describedby": describedBy || undefined,
      })
    : children;

  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={children.props.id ?? id} className="block text-sm font-medium text-ink">
        {label}
        {required && <span className="ml-0.5 text-red-600" aria-hidden>*</span>}
      </label>
      {control}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-muted">{hint}</p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-red-600">{error}</p>
      )}
    </div>
  );
}
