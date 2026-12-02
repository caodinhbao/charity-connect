import { Container } from "@/components/layout/Container";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";

// Trang chủ tạm – C08 (TV2) thay bằng số liệu tổng + chiến dịch nổi bật.
const STEPS = [
  { icon: "📝", title: "Gửi hồ sơ", text: "Người cần hỗ trợ gửi hoàn cảnh kèm minh chứng." },
  { icon: "🔍", title: "Xác minh", text: "Admin kiểm tra từng hồ sơ trước khi gây quỹ." },
  { icon: "💚", title: "Quyên góp", text: "Nhà hảo tâm ủng hộ tiền hoặc hiện vật." },
  { icon: "📊", title: "Công khai", text: "Mọi khoản thu chi đều được công khai." },
];

export default function HomePage() {
  return (
    <Container className="space-y-10">
      <section className="rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 px-6 py-12 text-white sm:px-12 sm:py-16">
        <h1 className="max-w-2xl text-3xl font-bold leading-tight sm:text-4xl">
          Kết nối yêu thương, minh bạch từng đồng
        </h1>
        <p className="mt-3 max-w-xl text-brand-100">
          Nền tảng kết nối người cần hỗ trợ đã được xác minh với các nhà hảo tâm.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <ButtonLink href="/campaigns" size="lg" variant="secondary">Xem chiến dịch</ButtonLink>
          <ButtonLink href="/profiles/new" size="lg" variant="outline"
                      className="border-white/40 bg-transparent text-white hover:bg-white/10">
            Gửi hồ sơ cần hỗ trợ
          </ButtonLink>
        </div>
      </section>

      <section aria-labelledby="how" className="space-y-4">
        <h2 id="how" className="text-xl font-semibold">Cách hoạt động</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s) => (
            <Card key={s.title}>
              <CardBody className="space-y-2">
                <div aria-hidden className="text-3xl">{s.icon}</div>
                <h3 className="font-semibold">{s.title}</h3>
                <p className="text-sm text-muted">{s.text}</p>
              </CardBody>
            </Card>
          ))}
        </div>
      </section>
    </Container>
  );
}
