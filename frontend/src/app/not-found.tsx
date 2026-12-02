import { Container } from "@/components/layout/Container";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Card";

export default function NotFound() {
  return (
    <Container>
      <EmptyState
        icon="🔎"
        title="Không tìm thấy trang"
        description="Trang bạn tìm không tồn tại hoặc đã bị chuyển đi."
        action={<ButtonLink href="/">Về trang chủ</ButtonLink>}
      />
    </Container>
  );
}
