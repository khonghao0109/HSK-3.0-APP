# Runbook bản demo (TN.1)

Bản demo cho hội đồng chạy bằng `ops/deploy/compose.demo.yml` trên một máy ARM64. Pha 1 (14–16/12/2026) đã dựng, nạp dữ liệu và đo trên
Mac. Pha 2 đưa lên VM Oracle và mở HTTPS qua Cloudflare Tunnel. Mọi mục ghi **(Pha 2, chưa chạy)** là quy trình soạn sẵn, chưa kiểm
trên VM thật.

## 1. Kiến trúc

```
trình duyệt ── HTTPS ── Cloudflare ── tunnel ── cloudflared (profile tunnel)
                                                    │ mạng edge
                                    127.0.0.1:3400 ─┤
                                                 frontend (Next.js, BFF)
                                                    │ mạng web (nội bộ)
            rag-api ── ai-postgres       api (NestJS)         worker (pg-boss)
              (mạng ai, tách riêng)         │                     │
                                            └── mạng core (nội bộ) ──┐
                                             postgres · minio · clamav · mail-bridge ── mailpit ── 127.0.0.1:8125
```

| Dịch vụ | Healthcheck | RAM / CPU tối đa | Cổng ra máy |
| --- | --- | --- | --- |
| `postgres` | `pg_isready` qua TCP | 2 GB / 1,0 | không |
| `ai-postgres` | `pg_isready` qua TCP | 256 MB / 0,1 | không |
| `minio` | `mc ready` qua TLS | 768 MB / 0,25 | không |
| `clamav` | `clamdcheck.sh` | 2 GB / 0,4 | không |
| `mailpit` | `/mailpit readyz` | 128 MB / 0,05 | `127.0.0.1:8125` |
| `mail-bridge` | `GET /health` | 128 MB / 0,05 | không |
| `api` | `GET /api/v1/health` (có truy vấn DB) | 1 GB / 1,0 | không |
| `worker` | dấu `pgboss.version.cron_on` mới hơn 3 phút | 512 MB / 0,2 | không |
| `frontend` | `GET /privacy` | 768 MB / 0,5 | `127.0.0.1:3400` |
| `rag-api` | `GET /health` | 384 MB / 0,1 | không |
| `cloudflared` | `cloudflared tunnel ready` | 128 MB / 0,1 | không |

Chạy một lần rồi thoát: `tls-init`, `minio-init`, `migrate`, `rag-migrate`. Chỉ lúc nạp dữ liệu: `loader-api`, `tools`.
Tổng giới hạn các dịch vụ thường trực: 8 GB RAM, 3,75 CPU; lúc nạp thêm `loader-api` 512 MB và `tools` 1,5 GB thành 10 GB (mục 9). `cpus` là trần của từng container nên tổng được phép lớn hơn số OCPU của
VM. Trước khi đo M4.4, xem lại trần `api` và `postgres`, và chạy máy phát tải ở ngoài VM.

### Vì sao làm như vậy

- **`mail-bridge`.** Backend từ chối `MAIL_PROVIDER=mailpit` khi `NODE_ENV=production`. Không nới guard đó: adapter SES của backend gửi
  tới `ops/deploy/ses-to-mailpit.mjs` (qua `AWS_ENDPOINT_URL_SESV2`), file này chuyển thư vào mailpit. Có nhà cung cấp email thật thì
  bỏ biến này và hai dịch vụ `mail-bridge`, `mailpit`.
- **MinIO có TLS.** Backend chỉ nhận `MEDIA_STORAGE_ENDPOINT` dạng `https`. `tls-init` sinh chứng chỉ tự ký, hạn 825 ngày. Muốn cấp lại:
  `compose.sh down` (không `-v`; đã bật tunnel thì `compose.sh --profile tunnel down`), `docker volume rm hanlo-demo-verify_minio-certs hanlo-demo-verify_minio-ca`, rồi `up` lại.
- **Image ngoài.** `clamav/clamav` chỉ có amd64, nên dùng `clamav/clamav-debian` của cùng nhà phát hành. `minio/minio` không còn tải được
  từ Docker Hub và Quay (kiểm 14/12/2026), nên dùng `cgr.dev/chainguard/minio`. Cả hai được duyệt trong phiên TN.1 ngày 14/12/2026. Mọi image ngoài đều ghim digest.
- **`clamd` là PID 1.** Entrypoint gốc của image để `tail` làm PID 1: khi `clamd` bị giết vì hết RAM, container vẫn "Up" và không được
  khởi động lại. Đã gặp đúng lỗi này khi nạp dữ liệu trên Mac.

### Tính năng không bật ở bản demo

| Tính năng | Trạng thái |
| --- | --- |
| Chat AI (Q393) | `AI_CHAT_ENABLED=false`; `rag-api` chạy không có key Gemini, chỉ trả `/health`. Muốn bật: nối `api` vào mạng `ai`, đặt `AI_RAG_URL`, `AI_RAG_SHARED_SECRET` và hai hạn mức cho `api`, nối `rag-api` vào một mạng ra Internet, rồi theo [AI_CHAT_RUNBOOK](./AI_CHAT_RUNBOOK.md) |
| Chấm phát âm (Q500) | API có sẵn trong image backend từ M7.2 Pha 1a-2, web và app chưa có giao diện |
| Xếp trình độ | `PLACEMENT_ENABLED` để mặc định (tắt) |
| Đăng nhập Google, Facebook | không đặt client id nên tắt |

`ffmpeg` và model chấm phát âm nằm sẵn trong image backend ([CONTAINER_IMAGES](./CONTAINER_IMAGES.md)): không mount gì thêm, không đổi `compose.demo.yml`.
Image lớn thêm khoảng 78 MB; `api` đo được tối đa 324 MB RAM khi chấm hai bản ghi cùng lúc, trong giới hạn 1 GB.

## 2. Chạy trên máy local

Cần Docker có `compose` và `buildx`, Node không bắt buộc. Docker cần 12 GB RAM (mục 9).

```bash
docker build -t hanlo-backend:tn1 backend/
```

```bash
docker build --target tools -t hanlo-backend-tools:tn1 backend/
```

```bash
docker build -t hanlo-frontend:tn1 frontend/
```

```bash
docker build -t hanlo-rag-api:tn1 ai/services/rag-api/
```

```bash
bash ops/deploy/make-secrets.sh ~/hanlo-secrets/demo.vars
```

```bash
DEMO_VARS=~/hanlo-secrets/demo.vars bash ops/deploy/compose.sh up -d --wait
```

- File biến nằm ngoài repo, quyền 600. Không để trong `/tmp`: macOS tự xoá sau vài ngày, mà mất file là mất mật khẩu và media. Tên biến và ý nghĩa: `ops/deploy/demo-vars.template`. Script không ghi đè file có sẵn.
- `compose.sh` chặn lệnh `config` vì lệnh đó in mọi bí mật. Không `docker inspect` phần `Env`.
- Mở `http://127.0.0.1:3400`. Link trong email là `https://127.0.0.1:3400/…` (backend bắt buộc https): khi kiểm local thì đổi thành `http`.

## 3. Nạp dữ liệu

```bash
DEMO_VARS=<file biến> SEEDDATA_DIR=<seeddata> DEMO_IMAGES_DIR=<demo/images> bash ops/deploy/load-demo.sh
```

- **Các bước.** Từ điển, nét chữ → 1 admin, 2 học viên → `content:load:demo` mọi nhóm trừ audio ([content-pipeline §12](../process/content-pipeline.md)) →
  blueprint sinh đề → `content:archive:placeholders` (sáu cấp của Q503) → `content:check:release` → `content:load:demo` hai nhóm audio. Tới bước kiểm
  phát hành là bản demo đã dùng được, chỉ thiếu tiếng.
- **Cách chạy.** Các lệnh npm chạy trong container `tools`, là stage `tools` của `backend/Dockerfile`. Chọn cách này thay vì chạy Node ở máy ngoài vì các lệnh
  ghi thẳng vào DB, mà DB không được mở cổng; VM cũng không phải cài Node.
- **API tạm `loader-api`.** API production chỉ cho 20 request mỗi phút mỗi tài khoản, nên lượt nạp dùng một API riêng: cùng image, cùng DB, MinIO và ClamAV,
  nhưng `NODE_ENV=test` và token 24 giờ. Nó không mở cổng, chỉ ở mạng nội bộ, và bị xoá khi script kết thúc. Giới hạn 5 file media mỗi phút mỗi admin
  vẫn giữ nguyên (duyệt trong phiên TN.1, 14/12/2026).
- **Chạy lại được.** Đứt giữa chừng thì chạy lại đúng lệnh đó. Sổ và log nằm ở volume `loader-state`. Không chạy trên DB khôi phục từ bản sao lưu (mục 6).
- **Một bước báo `incomplete`** (ví dụ bài còn từ ở trạng thái nháp) cũng dừng lượt nạp trước các bước sau. Chạy lại không tự hết nếu dữ liệu vẫn thiếu:
  xem lý do trong log, sửa dữ liệu rồi mới chạy lại.
- **Báo `ledger_invalid` ở một sổ audio** (máy tắt đúng lúc đang ghi sổ): xoá đúng file `/state/content/audio-gN.json` của cấp đó rồi chạy lại; file media đã có
  được nhận ra theo sha256 nên không bị nhân đôi. **Không xoá `exam-ledger.json`**: mất sổ đó thì lượt nạp sau tạo câu hỏi trùng.
- **Đề thi.** Luôn có `--no-sample-exams`: đề lấy từ `seeddata/` chỉ cho dev và test (PO 04/12/2026). Bản demo có đề Đọc `mock-01` và ngân hàng Đọc HSK1;
  không cấp nào có đề đủ phần Nghe.
- **Truyện tạm.** `seed:learning` (nguồn của 14 truyện tạm) chỉ chạy ở dev và test nên DB demo không có truyện nào. Nếu nạp vào DB có sẵn chúng thì lưu trữ ở
  màn Truyện của CMS trước, không thì `content:check:release` chặn lượt nạp.
- **Không để máy ngủ.** Trên Mac phải cắm sạc và mở nắp: gập nắp khi chạy pin thì máy ngủ dù có `caffeinate`, lượt nạp đứng yên rồi chạy tiếp khi máy thức.

Tài khoản: admin và mật khẩu ở `DEMO_ADMIN_EMAIL`, `DEMO_ADMIN_PASSWORD`; `learner1@hanlo.demo` và `learner2@hanlo.demo` dùng chung
`DEMO_LEARNER_PASSWORD`. Cả ba ở trong file biến.

## 4. Kiểm và số đo

```bash
DEMO_VARS=<file biến> bash ops/deploy/smoke.sh
```

Smoke trình duyệt, tách khỏi bộ e2e của CI, đặt `DEMO_ADMIN_EMAIL` và `DEMO_ADMIN_PASSWORD` trong môi trường rồi chạy trong `frontend/`:

```bash
npx playwright test -c playwright.demo.config.ts
```

Mỗi lượt để lại một học viên `smoke-…@example.test`.

**Chạy Playwright trên VM.** BFF từ chối (403) mọi request ghi có `Origin` khác `APP_ORIGIN`. Không nới kiểm này; chọn một trong hai cách:

- **Đã bật tunnel:** mở đúng địa chỉ công khai, đặt `DEMO_BASE_URL` bằng `PUBLIC_ORIGIN` đã dùng khi sinh file biến (trùng `APP_ORIGIN`):

  ```bash
  DEMO_BASE_URL=https://<tên miền> npx playwright test -c playwright.demo.config.ts
  ```

- **Chưa bật tunnel:** trình duyệt mở `http://127.0.0.1:3400` thì `Origin` cũng là địa chỉ đó, nên phải cho `frontend` chạy tạm với đúng giá trị này.
  Biến của shell thắng file biến:

  ```bash
  APP_ORIGIN=http://127.0.0.1:3400 DEMO_VARS=<file biến> bash ops/deploy/compose.sh up -d --wait --no-deps frontend
  ```

  Mở `ssh -L 3400:127.0.0.1:3400 <vm>` rồi chạy Playwright ở máy mình, không đặt `DEMO_BASE_URL`. **Xong phải trả lại** bằng cùng lệnh `up` nhưng không có
  `APP_ORIGIN=…`, trước khi bật tunnel; nếu quên thì không ai đăng nhập được qua tên miền.

`smoke.sh` không vướng việc này: nó tự gửi header `Origin` bằng `APP_ORIGIN` trong file biến, nên đừng chạy nó trong lúc `frontend` đang dùng giá trị tạm.

### Số đo trên Mac, 16/12/2026

Docker chạy trong máy ảo Lima 4 CPU, 12 GB RAM. DB đã nạp đủ bằng `load-demo.sh`: 121.946 từ, 170 bài đã phát hành, 4.901 file media,
4.599 từ có audio.

| Phép đo | Kết quả |
| --- | --- |
| Khởi động lạnh từ volume có sẵn tới khi mọi dịch vụ healthy | 57 giây |
| Dung lượng volume | `minio-data` 443 MB; `postgres-data` 395 MB; `clamav-data` 176 MB; `ai-postgres-data` 48 MB; `loader-state` 3 MB |
| Nạp mọi nhóm trừ audio, đã có từ điển (đo ngày 15/12 trên máy ảo 4 GB) | khoảng 17 phút |
| Nạp audio (5 file mỗi phút) | 16 giờ 35 phút |
| Chạy lại `load-demo.sh` khi đã nạp đủ | 25 giây, số đếm không đổi |
| RAM của cả máy ảo trong lúc nạp | cao nhất 3,1 GB, swap 0 |

| RAM | Lúc nghỉ | Ngay sau smoke |
| --- | --- | --- |
| `clamav` | 965 MB | 965 MB |
| `minio` | 179 MB | 180 MB |
| `api` | 108 MB | 92 MB |
| `postgres` | 85 MB | 153 MB |
| `frontend` | 72 MB | 124 MB |
| `worker` | 64 MB | 65 MB |
| `rag-api` | 29 MB | 28 MB |
| `ai-postgres`, `mail-bridge`, `mailpit` | 20, 16, 7 MB | 20, 31, 8 MB |
| **Tổng** | **khoảng 1,5 GB** | **khoảng 1,7 GB** |

### Thử khôi phục

- `down` (giữ volume) rồi `up`: số đếm mọi bảng không đổi, smoke đạt.
- `restart api worker` giữa lúc smoke chạy: dữ liệu còn nguyên, smoke đang chạy và smoke sau đó đều đạt.
- `pg_dump` và tar MinIO, khôi phục sang một project trống (mục 6): số đếm trùng, đăng nhập và phát audio được, smoke đạt. Trên project đó, đề sinh
  từ blueprint `hsk1-reading` đủ 20 câu, phát hành và mở làm bài được.
- Khôi phục riêng DB (khối lệnh ở mục 7): 22 giây, số đếm trùng, media giữ nguyên, smoke đạt.
- `BACKEND_IMAGE=sha256:<ID>` và `MINIO_IMAGE` nạp lại từ `docker save`: stack lên, smoke đạt.

## 5. Đưa lên VM Oracle (Pha 2, chưa chạy)

1. **Tạo VM.** Ubuntu 24.04 aarch64, shape `VM.Standard.A1.Flex`, boot volume 100 GB. Mức miễn phí theo
   [trang Always Free của Oracle](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm), đọc ngày 14/12/2026: **2 OCPU và 12 GB
   RAM**, 200 GB đĩa (TL xác minh lại ngày 15/12/2026). Quyết định 04/12 giả định 4 OCPU và 24 GB: xem mục 8. Tổng giới hạn RAM của compose đã đặt cho vừa máy 12 GB (mục 9).
2. **Máy rảnh có thể bị thu hồi.** Theo cùng trang, VM bị coi là rảnh khi suốt 7 ngày CPU (bách phân vị 95), mạng và RAM đều dưới 20%. Giữ bản
   sao dữ liệu ở máy PO và kiểm VM hằng ngày trong tuần bảo vệ.
3. **Chặn cổng vào.** Security List của VCN chỉ giữ TCP 22, nguồn là IP của PO. Không mở 80 hay 443: cloudflared chỉ nối ra ngoài, tới
   [cổng 7844 TCP và UDP](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/tunnel-with-firewall/).
   Tắt đăng nhập SSH bằng mật khẩu.
4. **Cài Docker** Engine, `docker-compose-plugin` và `docker-buildx-plugin` từ kho apt của Docker (`docs.docker.com/engine/install/ubuntu`).
   PO chạy `sudo usermod -aG docker "$USER"`, đăng nhập SSH lại, rồi kiểm bằng `docker info`. Nhóm `docker` có quyền ngang root: chỉ thêm đúng tài khoản này.
   Đừng chạy `sudo bash compose.sh`: sudo bỏ mất `DEMO_VARS`.
5. **Chép mã nguồn và image** (bảng dưới).
6. **File biến.** `PUBLIC_ORIGIN=https://<tên miền> DEMO_DB=hanlo_demo DEMO_AI_DB=hanlo_rag bash ops/deploy/make-secrets.sh ~/hanlo-secrets/demo.vars`.
   Nếu chép dữ liệu đã nạp từ Mac thì **không** sinh file mới mà chép file của Mac (`scp`, giữ quyền 600), vì hai biến gắn với dữ liệu:
   `AUTH_PASSWORD_PEPPER` (mật khẩu) và `MINIO_KMS_SECRET_KEY` (media đã mã hoá). Sau đó sửa `PUBLIC_HTTPS_ORIGIN` và `APP_ORIGIN` thành tên miền thật, và đổi `POSTGRES_DB=hanlo_demo`, `AI_POSTGRES_DB=hanlo_rag`
   **trước lần `up` đầu tiên** trên VM: tên mặc định của Mac (`hsk_deploy_verify`, `hsk_rag_verify`) có đuôi `verify` mà guard DB disposable
   (`assert-disposable-test-database.ts`) chấp nhận, nên dữ liệu demo thật không được mang tên đó. `pg_restore` ở mục 6 ghi vào `$POSTGRES_DB` mới.
7. **Dựng stack.** Khôi phục dữ liệu theo mục 6 **trước**, rồi mới `up -d --wait` cả stack. Chạy `smoke.sh` **trước khi** bật tunnel.
8. **Cloudflare.** Đưa tên miền vào Cloudflare (đổi nameserver). Zero Trust → Networks → Tunnels: tạo tunnel loại `cloudflared`, thêm public hostname
   trỏ tới `http://frontend:3000`; Cloudflare tự tạo bản ghi DNS. Ghi token vào `TUNNEL_TOKEN` của file biến, rồi:

   ```bash
   DEMO_VARS=<file biến> bash ops/deploy/compose.sh --profile tunnel up -d --wait
   ```

   Cloudflare [nối IP của client vào cuối `X-Forwarded-For`](https://developers.cloudflare.com/fundamentals/reference/http-headers/), nên
   `TRUST_PROXY_HOPS=1` là đúng. Sau khi bật, kiểm lại bằng hai mạng khác nhau rằng giới hạn đăng nhập tính riêng từng IP.
9. **Hộp thư thử.** Không đưa mailpit ra tunnel: nó hiện mọi link đặt lại mật khẩu. Xem qua `ssh -L 8125:127.0.0.1:8125 <vm>`.

| Cách đưa image lên | Ưu | Nhược |
| --- | --- | --- |
| **Build trên Mac, `docker save` rồi `docker load`** (đề xuất) | đúng image đã kiểm ở Pha 1, cùng ID; VM không tốn CPU | chép file nén |
| Build trên VM | không chép image | chậm hơn trên 2 OCPU, image khác với bản đã kiểm, cần mã nguồn đầy đủ |

Đã cập nhật trên Mac (mục 7) thì lưu đúng các tag đang đặt ở bốn biến image của file biến, thay cho `tn1` dưới đây; file biến chép sang VM trỏ vào các tag đó.

```bash
docker save hanlo-backend:tn1 hanlo-backend-tools:tn1 hanlo-frontend:tn1 hanlo-rag-api:tn1 | gzip > hanlo-images.tar.gz
```

Lưu kèm image MinIO: bản miễn phí của Chainguard chỉ giữ tag `latest`, digest cũ có thể biến mất. Phải gắn tag trước khi lưu, vì `docker save` theo digest
tạo file không có tên image:

```bash
docker tag cgr.dev/chainguard/minio@sha256:a5d54a78afeaed84a5e8b58e68bb19257945156cecf1ed3bf463e9301a514ac4 hanlo-minio:tn1
```

```bash
docker save hanlo-minio:tn1 | gzip > hanlo-minio.tar.gz
```

Trên VM nạp từng file bằng `gunzip -c <file> | docker load`. Nếu digest MinIO không còn tải được, đặt `MINIO_IMAGE=hanlo-minio:tn1` trong file biến.

## 6. Chép dữ liệu lên VM

**Nạp đủ một lần trên Mac rồi chép, không nạp lại trên VM.** Media bị giới hạn 5 file mỗi phút, nên riêng audio mất hơn 16 giờ. Chỉ chép hai thứ: bản
`pg_dump` và tar volume MinIO. `ai-postgres` không có dữ liệu khi chat tắt. Không chép `loader-state`: sổ nạp gắn với đúng DB đã nạp, sang DB mới
lệnh nạp sẽ từ chối.

**Không chạy `load-demo.sh` trên DB đã khôi phục.** Ở đó `loader-state` trống nên không có gì để từ chối, và lượt nạp tạo bản thứ hai của câu hỏi thi. Cần thêm
nội dung thì nạp trên Mac rồi chép lại.

Các bước dưới đã chạy thử trên Mac ngày 16/12/2026 với dữ liệu nạp đủ, từ project này sang một project trống: `pg_dump` 21 MB trong 3 giây, tar MinIO
451 MB trong 10 giây, `pg_restore` 8 giây, bật cả stack 54 giây. **Phần chép sang VM chưa chạy.**

**Trên Mac.** Chỉ bắt đầu khi `load-demo.sh` đã in `Xong` và lệnh sau không in gì (không còn lượt nạp nào đang ghi):

```bash
DEMO_VARS=<file biến> bash ops/deploy/compose.sh --profile load ps -aq --status running loader-api tools
```

Dừng phía ghi trước để DB và media khớp nhau. `umask 077` vì bản sao có email, hash mật khẩu và toàn bộ media:

```bash
umask 077
mkdir -p ~/hanlo-backup
export DEMO_VARS=<file biến>
bash ops/deploy/compose.sh stop frontend api worker
bash ops/deploy/compose.sh exec -T postgres sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > ~/hanlo-backup/hanlo.dump
bash ops/deploy/compose.sh stop minio
docker run --rm -v hanlo-demo-verify_minio-data:/v:ro postgres:16-alpine@sha256:38fc304aa5b136f221507ef048367b45c83eb46f171b72bb944de128966a79d6 tar -C /v -cf - . > ~/hanlo-backup/minio-data.tar
(cd ~/hanlo-backup && shasum -a 256 hanlo.dump minio-data.tar > SHA256SUMS)
rsync -avP --partial ~/hanlo-backup/ <vm>:hanlo-backup/
```

Sau lệnh `docker run` và `pg_dump`, kiểm mã thoát bằng 0. Chạy lại stack trên Mac bằng `compose.sh up -d --wait`.

**Trên VM**, với stack chưa từng `up` và file biến chép từ Mac:

```bash
umask 077
chmod 700 ~/hanlo-backup
export DEMO_VARS=<file biến>
(cd ~/hanlo-backup && sha256sum -c SHA256SUMS)
bash ops/deploy/compose.sh up -d --wait postgres
bash ops/deploy/compose.sh exec -T postgres sh -c 'pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < ~/hanlo-backup/hanlo.dump
bash ops/deploy/compose.sh create minio
docker run --rm -i -v hanlo-demo-verify_minio-data:/v postgres:16-alpine@sha256:38fc304aa5b136f221507ef048367b45c83eb46f171b72bb944de128966a79d6 tar -C /v -xpf - < ~/hanlo-backup/minio-data.tar
bash ops/deploy/compose.sh up -d --wait
bash ops/deploy/smoke.sh
```

- Đúng thứ tự: `pg_restore` cần DB trống, nên chạy trước khi `migrate` tạo bảng. `up` ở cuối phải báo `No pending migrations to apply.` ở log của `migrate`
  nếu image hai máy giống nhau.
- Làm hỏng giữa chừng thì `compose.sh down -v` **trên VM** rồi làm lại từ đầu. Không chạy lệnh này trên Mac.
- Xong và smoke đạt thì xoá `~/hanlo-backup` trên VM. Bản trên Mac giữ ở nơi có mã hoá đĩa tới sau buổi bảo vệ.

## 7. Cập nhật và rollback

- **Cập nhật.** Ghi image ID đang chạy của cả bốn image (`docker image inspect --format '{{.Id}}' <image>`), sao lưu DB, nạp image mới với tag mới, đặt
  **cả bốn biến** `BACKEND_IMAGE`, `TOOLS_IMAGE`, `FRONTEND_IMAGE`, `RAG_IMAGE` trong file biến, rồi `compose.sh up -d --wait`. `migrate` tự chạy trước
  `api`; migrate lỗi thì `api` mới không lên. Đã chạy thử trên Mac ngày 16/12/2026 với DB nạp đủ, từ image `tn1` sang bản build của `macdev` `75a29814`:
  một migration, 33 giây tới khi mọi dịch vụ healthy, không bảng nào mất dòng, smoke đạt.
- **`up` chỉ đổi code và schema, không đổi nội dung.** Bản mới có sửa file trong `backend/content/` (ví dụ câu hướng dẫn của blueprint) thì chạy lại
  `load-demo.sh` trên máy đã nạp dữ liệu (23 giây nếu không có audio mới). VM dùng DB khôi phục nên không chạy được lệnh này: chạy trên Mac rồi chép lại theo mục 6.
- **Rollback.** Đặt lại **cả bốn biến** thành `sha256:<ID cũ>` rồi `up -d --wait`. Migration không tự lùi: nếu bản mới đã đổi schema theo cách bản cũ không
  đọc được thì khôi phục DB từ bản sao lưu. Đặt bốn ID cũ xong, chạy khối dưới thay cho `up -d --wait`. **Không dùng `down -v`**: lệnh đó xoá cả media.

  ```bash
  export DEMO_VARS=<file biến>
  bash ops/deploy/compose.sh stop frontend api worker
  bash ops/deploy/compose.sh exec -T postgres sh -c 'dropdb --force --maintenance-db=postgres -U "$POSTGRES_USER" "$POSTGRES_DB" && createdb --maintenance-db=postgres -U "$POSTGRES_USER" "$POSTGRES_DB"'
  bash ops/deploy/compose.sh exec -T postgres sh -c 'pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < <bản sao lưu>.dump
  bash ops/deploy/compose.sh up -d --wait
  ```

- **`TOOLS_IMAGE` phải cùng phiên bản với `BACKEND_IMAGE`.** `up` không dùng tới nó nên quên đặt sẽ không báo lỗi gì, nhưng lượt nạp sau ghi DB bằng
  schema và nội dung của bản khác.
- **Không xoá image cũ** cho tới khi smoke bản mới đạt.
- **Dừng:** `compose.sh stop`. `compose.sh down` giữ volume; **`down -v` xoá toàn bộ dữ liệu**, trừ volume `loader-state`: muốn nạp lại từ đầu thì dùng
  `--profile load down -v`, nếu không sổ cũ còn đó. Đã bật tunnel thì thêm `--profile tunnel` vào trước `stop`, `down`
  và `up`, nếu không `cloudflared` vẫn chạy.
- **TN.2 (backup) cắm ở đây:** một cron trên VM chạy cả khối sao lưu của mục 6, gồm bước dừng phía ghi và bật lại. Ghi ra tên tạm, mã thoát đều bằng 0 mới đổi sang tên có ngày
  và đẩy ra ngoài VM, để lượt hỏng không đè bản tốt. Kèm file biến. Thiếu `MINIO_KMS_SECRET_KEY` thì bản sao media không đọc được.

## 8. Cần PO

- **[CẦN PO] Cỡ máy.** Oracle hiện chỉ miễn phí 2 OCPU và 12 GB, không phải 4 và 24. Chọn: chạy trên 2 và 12 (compose đã vừa RAM), hoặc trả tiền
  phần vượt. Q506 (đo M4.4) phải ghi đúng cỡ máy đã chọn.
- **[CẦN PO]** Tài khoản Oracle và home region (region không đổi được sau khi tạo; chọn nơi còn máy ARM trống).
- **[CẦN PO]** Tên miền.
- **[CẦN PO]** Token Cloudflare Tunnel.
- **[CẦN PO]** Nhà cung cấp email. Trước khi có, học viên thật không nhận được email xác thực hay đặt lại mật khẩu.

## 9. Sự cố hết RAM

Đã xảy ra trên Mac lúc 11:08 ngày 15/12/2026: máy ảo Docker có 4 GB, cả stack đang chạy thì nạp thêm từ điển. Kernel giết `clamd`, rồi giết `dockerd`.
Lượt nạp hỏng và mọi container trên máy dừng theo, kể cả container không thuộc bản demo.

**Nhận ra.** Không lệnh nào dưới đây cần sudo:

- Lệnh `docker` đang chạy đứt giữa chừng với `EOF` hoặc `error waiting for container`.
- `docker ps -a`: nhiều container cùng `Exited (128)` hoặc `Exited (255)` ở một thời điểm.
- `free -m` (trong máy ảo, hoặc trên VM): cột `available` còn vài trăm MB.
- Chỉ một container hết phần RAM của nó thì khác: `docker inspect --format '{{.State.OOMKilled}}' <container>` trả `true`, các container khác vẫn chạy.

Log của kernel (`dmesg`) trên VM Oracle cần sudo: việc của PO, dev và agent không chạy.

**Giới hạn phải giữ.** Tổng `mem_limit` của mọi thứ chạy cùng lúc, cộng **1,5 GB** cho `dockerd` và hệ điều hành, phải nhỏ hơn RAM mà `docker info` báo:

| Lúc | Tổng `mem_limit` | Cộng 1,5 GB |
| --- | --- | --- |
| Chạy thường trực (có `cloudflared`) | 8 GB | 9,5 GB |
| Nạp dữ liệu (thêm `loader-api` 512 MB, `tools` 1,5 GB) | 10 GB | 11,5 GB |

Nâng `mem_limit` của một dịch vụ thì tính lại bảng này. Container khác trên cùng máy cũng phải cộng vào. Không build image khi stack đang chạy: build không nằm trong
giới hạn nào ở trên.

**Thứ tự bật khi nạp.** Đủ 12 GB thì bật cả stack rồi chạy `load-demo.sh` như mục 3. Máy ít RAM hơn thì chỉ bật thứ việc nạp cần, và nạp từ điển trước khi có ClamAV:

```bash
export DEMO_VARS=<file biến> SEEDDATA_DIR=<seeddata> DEMO_IMAGES_DIR=<demo/images>
bash ops/deploy/compose.sh up -d --wait postgres
bash ops/deploy/compose.sh up migrate
bash ops/deploy/compose.sh --profile load run --rm --no-deps tools bash -c 'cd /repo/backend && npm run seed:dictionary'
bash ops/deploy/load-demo.sh
bash ops/deploy/compose.sh up -d --wait
```

`load-demo.sh` tự bật `minio`, `clamav`, `mail-bridge` và `loader-api`.

**Khắc phục.** `dockerd` bị giết thì tiến trình trong container cũ có thể còn sống dù Docker báo `Exited`. Bật lại `postgres` lúc đó là hai máy chủ ghi cùng một thư mục
dữ liệu. Khởi động lại cả máy ảo hoặc VM trước, rồi `compose.sh up -d --wait`, rồi chạy lại đúng lệnh nạp: sổ ở volume `loader-state` cho đi tiếp. Không `down -v`.
