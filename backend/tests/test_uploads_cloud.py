"""F04 – Lưu file trên Cloudinary (giả lập SDK + mạng, không gọi Cloudinary thật)."""

import io
import urllib.error

import cloudinary.uploader
import pytest
from fastapi import UploadFile
from starlette.datastructures import Headers

from app.core import uploads
from app.core.config import get_settings
from app.core.errors import ServiceUnavailableError

PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 50


class FakeCloud:
    """Kho giả: lưu theo public_id; urlopen đọc lại qua URL đã ký."""

    def __init__(self):
        self.files: dict[str, bytes] = {}
        self.upload_calls: list[dict] = []
        self.fail_upload = False

    def upload(self, data, **opts):
        if self.fail_upload:
            raise Exception("network down")
        self.upload_calls.append(opts)
        self.files[opts["public_id"]] = data
        return {"public_id": opts["public_id"]}

    def destroy(self, public_id, **opts):
        self.files.pop(public_id, None)
        return {"result": "ok"}

    def urlopen(self, url, timeout=None):
        assert "/raw/authenticated/s--" in url  # luôn là link đã ký, không phải link công khai
        public_id = url.split("/v1/", 1)[1]
        if public_id not in self.files:
            raise urllib.error.HTTPError(url, 404, "Not Found", None, None)
        return io.BytesIO(self.files[public_id])


@pytest.fixture
def cloud(monkeypatch, tmp_path):
    fake = FakeCloud()
    monkeypatch.setattr(get_settings(), "cloudinary_url", "cloudinary://key123:secret456@demo-cloud")
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    monkeypatch.setattr(cloudinary.uploader, "upload", fake.upload)
    monkeypatch.setattr(cloudinary.uploader, "destroy", fake.destroy)
    monkeypatch.setattr(uploads.urllib.request, "urlopen", fake.urlopen)
    return fake


def _upload(data=PNG):
    return uploads.read_upload(UploadFile(file=io.BytesIO(data), filename="a.png",
                                          headers=Headers({"content-type": "image/png"})))


def test_save_read_delete_on_cloudinary(cloud, tmp_path):
    stored = uploads.save_file("profiles", _upload())

    assert stored.startswith("cld:profiles/") and stored.endswith(".png")
    opts = cloud.upload_calls[0]
    assert opts["type"] == "authenticated" and opts["resource_type"] == "raw"
    assert opts["public_id"] == "charity-connect/" + stored.removeprefix("cld:")
    assert list(tmp_path.iterdir()) == []  # không ghi ổ đĩa

    assert uploads.read_file(stored) == PNG
    uploads.delete_file(stored)
    assert uploads.read_file(stored) is None


def test_local_files_still_readable_after_switching_to_cloud(monkeypatch, tmp_path):
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    monkeypatch.setattr(get_settings(), "cloudinary_url", "")
    local = uploads.save_file("campaigns", _upload())
    assert not local.startswith("cld:")

    monkeypatch.setattr(get_settings(), "cloudinary_url", "cloudinary://k:s@c")
    assert uploads.read_file(local) == PNG  # tên không có cld: → vẫn đọc từ đĩa


def test_upload_failure_is_503(cloud):
    cloud.fail_upload = True
    with pytest.raises(ServiceUnavailableError) as exc:
        uploads.save_file("profiles", _upload())
    assert exc.value.code == "storage_unavailable"


def test_read_network_error_is_503(cloud, monkeypatch):
    def down(url, timeout=None):
        raise urllib.error.URLError("timeout")

    monkeypatch.setattr(uploads.urllib.request, "urlopen", down)
    with pytest.raises(ServiceUnavailableError):
        uploads.read_file("cld:profiles/x.png")


def test_delete_error_does_not_raise(cloud, monkeypatch):
    def boom(*a, **k):
        raise Exception("api down")

    monkeypatch.setattr(cloudinary.uploader, "destroy", boom)
    uploads.delete_file("cld:profiles/x.png")  # chỉ ghi log


def test_invalid_cloudinary_url(monkeypatch):
    monkeypatch.setattr(get_settings(), "cloudinary_url", "https://wrong")
    with pytest.raises(RuntimeError, match="cloudinary://"):
        uploads.save_file("profiles", _upload())


def test_media_type_and_file_response():
    assert uploads.media_type("cld:in_kind/a.pdf") == "application/pdf"
    assert uploads.media_type("x/y.JPG") == "image/jpeg"
    r = uploads.file_response(b"x", "application/pdf", "Biên bản bàn giao.pdf")
    assert r.headers["content-disposition"] == "attachment; filename*=utf-8''Bi%C3%AAn%20b%E1%BA%A3n%20b%C3%A0n%20giao.pdf"
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["cache-control"] == "private, no-store"


@pytest.mark.db
def test_profile_document_roundtrip_via_api_on_cloudinary(client, cloud):
    """Luồng thật qua API: upload minh chứng → lưu Cloudinary → tải về qua API có kiểm tra quyền."""
    token = client.post("/api/v1/auth/register", json={
        "email": "u@example.com", "password": "matkhau123", "full_name": "U"}).json()["access_token"]
    h = {"Authorization": f"Bearer {token}"}
    pid = client.post("/api/v1/profiles", json={"full_name": "U"}, headers=h).json()["id"]
    doc = client.post(f"/api/v1/profiles/{pid}/documents", headers=h,
                      files={"file": ("giay to.png", PNG, "image/png")}).json()

    assert len(cloud.files) == 1
    r = client.get(f"/api/v1/profiles/{pid}/documents/{doc['id']}", headers=h)
    assert r.status_code == 200 and r.content == PNG
    assert r.headers["content-type"] == "image/png"
    assert "attachment" in r.headers["content-disposition"]

    other = client.post("/api/v1/auth/register", json={
        "email": "o@example.com", "password": "matkhau123", "full_name": "O"}).json()["access_token"]
    assert client.get(f"/api/v1/profiles/{pid}/documents/{doc['id']}",
                      headers={"Authorization": f"Bearer {other}"}).status_code == 404
