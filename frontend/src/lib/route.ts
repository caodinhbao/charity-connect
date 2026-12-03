import { notFound } from "next/navigation";

/** Id số nguyên dương trong đường dẫn (/campaigns/12); sai → trang 404 */
export function parseIdOrNotFound(raw: string): number {
  const id = Number(raw);
  if (!/^[0-9]+$/.test(raw) || !Number.isSafeInteger(id) || id < 1) notFound();
  return id;
}
