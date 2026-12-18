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
DEMO_VARS=<file biến> SEEDDATA_DIR=<seeddata> DEMO_IMAGES_DIR=<demo/images> DEMO_AUDIO_DIR=<mp3 Kokoro> bash ops/deploy/load-demo.sh
```

- **Các bước.** Từ điển, nét chữ → 1 admin, 2 học viên → `content:load:demo` mọi nhóm trừ audio ([content-pipeline §12](../process/content-pipeline.md)) →
  blueprint sinh đề → `content:archive:placeholders` (sáu cấp của Q503) → `content:check:release` → audio từ vựng Kokoro → `content:load:demo` hai nhóm audio giáo trình. Tới bước kiểm
  phát hành là bản demo đã dùng được, phần thi thử đủ tiếng, bài học còn thiếu tiếng.
- **Cách chạy.** Các lệnh npm chạy trong container `tools`, là stage `tools` của `backend/Dockerfile`. Chọn cách này thay vì chạy Node ở máy ngoài vì các lệnh
  ghi thẳng vào DB, mà DB không được mở cổng; VM cũng không phải cài Node.
- **API tạm `loader-api`.** API production chỉ cho 120 request mỗi phút mỗi route mỗi tài khoản (Q539), nên lượt nạp dùng một API riêng: cùng image, cùng DB, MinIO và ClamAV,
  nhưng `NODE_ENV=test` và token 24 giờ. Nó không mở cổng, chỉ ở mạng nội bộ, và bị xoá khi script kết thúc. Giới hạn 5 file media mỗi phút mỗi admin
  vẫn giữ nguyên (duyệt trong phiên TN.1, 14/12/2026).
- **Chạy lại được.** Đứt giữa chừng thì chạy lại đúng lệnh đó. Sổ và log nằm ở volume `loader-state`. Không chạy trên DB khôi phục từ bản sao lưu (mục 6).
- **Một bước báo `incomplete`** (ví dụ bài còn từ ở trạng thái nháp) cũng dừng lượt nạp trước các bước sau. Chạy lại không tự hết nếu dữ liệu vẫn thiếu:
  xem lý do trong log, sửa dữ liệu rồi mới chạy lại.
- **Báo `ledger_invalid` ở một sổ audio** (máy tắt đúng lúc đang ghi sổ): xoá đúng file `/state/content/audio-gN.json` của cấp đó rồi chạy lại; file media đã có
  được nhận ra theo sha256 nên không bị nhân đôi. **Không xoá `exam-ledger.json`**: mất sổ đó thì lượt nạp sau tạo câu hỏi trùng.
- **Đề thi.** Bản demo có:

  | Nội dung | Số lượng | Phần Nghe |
  | --- | --- | --- |
  | Đề mẫu HSK 3.0 cấp 1 | 6 đề, 240 câu | 6 mp3, 66 phút |
  | Đề mẫu HSK 3.0 cấp 2 | 6 đề, 360 câu | 6 mp3, 99 phút |
  | Đề mẫu HSK 3.0 cấp 3 | 6 đề, 390 câu | 6 mp3, 131 phút |
  | `mock-01` tự soạn: đề đủ 40 câu và đề chỉ phần Đọc | 2 đề, 40 câu | 20 mp3 Kokoro, 4 phút |
  | Ngân hàng Đọc HSK1 tự soạn | 109 câu lẻ | không có phần Nghe |

- **Audio Kokoro (Q536).** `DEMO_AUDIO_DIR` là thư mục có `kokoro-hsk1-words/` (172 file) và `kokoro-mock-01-listening/` (20 file), tổng 3 MB. VM và image
  `tools` không chạy Kokoro: sinh và chấm trên Mac ([content-pipeline §13](../process/content-pipeline.md)), rồi chép thư mục như `demo/images`. Bản đã chấm ngày 17/12/2026 (thêm 11 từ ngày 18/12/2026) nằm ở
  `~/hsk-evidence/demo-listening/kokoro/` trên máy dev; phải dùng đúng bản này vì lệnh nạp so sha256. Nạp hết khoảng 40 phút. từ HSK1 中 chưa có audio
  ([danh sách](../content/tts-provider-comparison.md)).
- **Nguồn của 18 đề mẫu.** Lấy từ `seeddata/` (Baolingo số hoá, ảnh còn watermark), là nội dung bên thứ ba chưa có giấy phép phát hành. PO chấp nhận
  đưa lên trang demo công khai ngày 17/12/2026 (Q536), thay quyết định 04/12/2026. **Quyết định này chỉ cho bản demo:** bản phát hành thật phải dùng đề có giấy phép,
  nạp bằng `content:load:demo --no-sample-exams`. `content:check:release` không kiểm nguồn đề, nên phải tự kiểm việc này.
- **Thời gian nạp đề mẫu.** 132 ảnh và 18 mp3, 5 file mỗi phút nên thêm ít nhất 30 phút, nằm trước bước kiểm phát hành (chưa đo trên stack). Stack đã nạp từ trước thì cập
  nhật `TOOLS_IMAGE` rồi chạy lại `load-demo.sh`: chỉ các bước mới chạy. Image `tools` bản cũ vẽ nhãn A/B/C trên ảnh đề thành ô vuông, đừng dùng để nạp đề mẫu.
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

### Chạy TN.4 (Playwright trọn vòng, thay M2.E)

Bộ `frontend/e2e-demo/` chạy trên bất kỳ bản deploy nào chỉ bằng URL: không dựng server, không đụng DB, không chạy trong gate hay CI.
Gồm `smoke.spec.ts` (TN.1), `learner-loop.spec.ts` (người học trọn vòng, quên mật khẩu) và `admin-loop.spec.ts` (xuất bản bài 25, bài nói).
Mỗi spec chạy ở hai khổ 1440 và 390, tuần tự (`workers: 1`).

| Biến | Ý nghĩa |
| --- | --- |
| `DEMO_BASE_URL` | Địa chỉ trình duyệt mở, phải trùng `APP_ORIGIN` (403 nếu khác, xem trên) |
| `DEMO_MAIL_URL` | Mailpit, để lấy link xác minh email và đặt lại mật khẩu. Trên VM qua `ssh -L 8125:127.0.0.1:8125 <vm>` |
| `DEMO_ADMIN_EMAIL`, `DEMO_ADMIN_PASSWORD` | Tài khoản admin trong file biến. Đặt trong shell, không ghi vào repo, không in |
| `DEMO_OUTPUT_DIR` | Nơi ghi ảnh và báo cáo HTML, mặc định `/tmp/hsk-e2e-demo`; đặt thư mục riêng cho mỗi lượt để giữ bằng chứng |

```bash
DEMO_BASE_URL=… DEMO_MAIL_URL=… DEMO_ADMIN_EMAIL=… DEMO_ADMIN_PASSWORD=… npm run test:e2e:demo
```

- **Dữ liệu cần có:** từ điển, khoá chủ đề HSK1 (`hsk1-topic`), đề `mock-01` 40 câu kèm audio Kokoro (`kokoro-audio`), đề mẫu HSK 3.0 cấp 1 kèm mp3
  (`exams`) và audio từ vựng giáo trình cấp 1 (`textbook-audio:g1`, khoảng 35 phút) cho nút nghe ở từ điển. Không cần audio bài khoá và các cấp sau:
  dừng `load-demo.sh` khi log in `[2/11] key-text-audio:g1` là đủ cho bộ này.
- **Trạng thái để lại:** mỗi lượt tạo học viên mới `tn4-…@example.test` (cả lượt hỏng) và một lượt thi `mock-01`. Bài 25 được xuất bản ở lượt đầu và giữ
  xuất bản: CMS chỉ có "Lưu trữ", không hoàn tác được, nên lượt sau bỏ qua bước xuất bản và vẫn kiểm phía học viên. Muốn diễn lại kịch bản xuất bản bài 25
  thì phải dùng DB mới nạp. Test bài nói tạo bài nháp riêng "TN.4 bài nói tn4-…" ở cấp cuối danh sách (bài đầu của cấp nên không bị khoá), xuất bản rồi
  "Lưu trữ" ở cuối test, kể cả khi test hỏng giữa chừng.
- **Giới hạn tần suất (Q539):** mỗi route cho người đã đăng nhập 120 yêu cầu/phút, khách 60/phút theo IP (trước 18/12/2026 là 20); test vẫn giữ vòng thử lại 429.
  Bản deploy cũ hơn, hoặc route có giới hạn riêng, vẫn có thể trả 429 khi test bấm nhanh (màn "Chưa lưu được…", "Không tải được…").
  Các bước bị ảnh hưởng chờ 10 giây rồi làm lại, tối đa 90 giây; 429 không tính là lỗi, 5xx thì có.
- **Đọc kết quả:** dòng tổng kết của `list` reporter (`N passed`). Test hỏng in tên chặng (`test.step`) và thông báo kiểm; ảnh từng chặng và trace nằm trong
  báo cáo HTML ở `$DEMO_OUTPUT_DIR/report` (`npx playwright show-report <thư mục>`). Bản deploy không trả lời thì mọi test dừng ngay ở bước kiểm đầu với
  thông báo "Bản deploy … không sẵn sàng", không chờ hết thời gian.
- **Thời gian:** trên Mac (bảng dưới) cả bộ 12 test mất 4–5 phút; riêng người học trọn vòng 1,7–1,8 phút mỗi khổ.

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
| TN.4 (18/12/2026, stack `hanlo-tn4-verify`): 12 test ở 1440 và 390, hai lượt liên tiếp trên code cuối | 249 giây và 252 giây, cả hai xanh (các cặp trước khi sửa sau review: 309/251 và 252/250 giây) |
| TN.4 khi dừng `api` | đỏ sau 75 giây, 8 test hỏng ngay ở bước kiểm đầu, 4 test không chạy |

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
- **Sao lưu trước khi cập nhật:** chạy `backup.sh` (mục 10). Bản sao đó có sẵn image ID của cả bốn image trong `MANIFEST`.

## 8. Cần PO

- **[CẦN PO] Cỡ máy.** Oracle hiện chỉ miễn phí 2 OCPU và 12 GB, không phải 4 và 24. Chọn: chạy trên 2 và 12 (compose đã vừa RAM), hoặc trả tiền
  phần vượt. Q506 (đo M4.4) phải ghi đúng cỡ máy đã chọn.
- **[CẦN PO]** Tài khoản Oracle và home region (region không đổi được sau khi tạo; chọn nơi còn máy ARM trống).
- **[CẦN PO]** Tên miền.
- **[CẦN PO]** Token Cloudflare Tunnel.
- **[CẦN PO] Đích sao lưu ngoài VM** (mục 10). Ví dụ Oracle Object Storage hoặc máy PO. Trước khi có, mất VM là mất cả bản sao lưu.
- **[CẦN PO] Tài khoản UptimeRobot hoặc Healthchecks.io** và nơi nhận cảnh báo (mục 11). Trước khi có, VM chết thì không ai được báo.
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
export DEMO_VARS=<file biến> SEEDDATA_DIR=<seeddata> DEMO_IMAGES_DIR=<demo/images> DEMO_AUDIO_DIR=<mp3 Kokoro>
bash ops/deploy/compose.sh up -d --wait postgres
bash ops/deploy/compose.sh up migrate
bash ops/deploy/compose.sh --profile load run --rm --no-deps tools bash -c 'cd /repo/backend && npm run seed:dictionary'
bash ops/deploy/load-demo.sh
bash ops/deploy/compose.sh up -d --wait
```

`load-demo.sh` tự bật `minio`, `clamav`, `mail-bridge` và `loader-api`.

**Khắc phục.** `dockerd` bị giết thì tiến trình trong container cũ có thể còn sống dù Docker báo `Exited`. Bật lại `postgres` lúc đó là hai máy chủ ghi cùng một thư mục
dữ liệu. Khởi động lại cả máy ảo hoặc VM trước, rồi `compose.sh up -d --wait`, rồi chạy lại đúng lệnh nạp: sổ ở volume `loader-state` cho đi tiếp. Không `down -v`.

## 10. Sao lưu và khôi phục (TN.2)

Đã chạy trên Mac ngày 17/12/2026. **Phần VM chưa chạy.**

```bash
DEMO_VARS=<file biến> bash ops/deploy/backup.sh
```

Script chạy khối sao lưu của mục 6: dừng `frontend`, `api`, `worker` → `pg_dump` → dừng `minio` → tar volume → bật lại phía ghi, kể cả khi một bước lỗi
hoặc script bị dừng bằng tín hiệu. Người dùng không vào được web trong lúc đó.

- **Kết quả** là thư mục `~/hanlo-backup-auto/YYYYMMDD-HHMM` gồm `hanlo.dump`, `minio-data.tar`, `ai.dump` (chỉ khi chat AI đã có dữ liệu) và `MANIFEST`: sha256
  từng file, số dòng mọi bảng `public` của DB chính (không đếm `pgboss` và `ai-postgres`), image ID của bốn image. Bước sao lưu nào hỏng thì không có
  thư mục mới và bản cũ còn nguyên. Sao lưu xong mà phía ghi không bật lại được thì script thoát khác 0 nhưng vẫn giữ bản mới.
- **Giữ 7 bản mới nhất.** Bản cũ chỉ bị xoá khi bản mới đã xong. Đổi bằng `BACKUP_KEEP`, đổi chỗ lưu bằng `BACKUP_DIR`.
- **Đẩy ra ngoài VM:** đặt `BACKUP_PUSH_CMD`, script thêm đường dẫn thư mục vào cuối lệnh. Ví dụ lệnh là một script nhỏ gọi `rsync` hay `oci`. Chưa đặt thì bản sao
  chỉ nằm trên VM và script in cảnh báo. Đẩy lỗi thì script thoát khác 0, bản tại chỗ vẫn giữ. Bản sao có email, hash mật khẩu và media: đích phải riêng tư.
- **File biến không nằm trong bản sao.** Chép tay một lần, cất riêng khỏi bản sao (ví dụ trình quản lý mật khẩu của PO), chép lại mỗi khi đổi. Thiếu
  `MINIO_KMS_SECRET_KEY` thì bản sao media không đọc được; thiếu `AUTH_PASSWORD_PEPPER` thì không ai đăng nhập được bằng mật khẩu.
- Script từ chối chạy (mã 75) khi `load-demo.sh` đang chạy, và ngược lại.
- **Cố ý dừng stack lâu thì tắt cron trước:** `backup.sh` luôn bật phía ghi lên khi kết thúc.
- **VM mất điện giữa lúc sao lưu:** Docker không tự bật lại container đã bị dừng bằng lệnh. Chạy `compose.sh up -d --wait`. Lượt sao lưu sau tự dọn phần dở.

### Lịch chạy trên VM

Cron dùng giờ của máy. VM Oracle để UTC: PO đổi một lần bằng `sudo timedatectl set-timezone Asia/Ho_Chi_Minh && sudo systemctl restart cron`. Tạo thư mục log và cấu
hình xoay vòng (`logrotate` có sẵn trên Ubuntu, chạy bằng user thường):

```bash
mkdir -p ~/hanlo-watch && cat > ~/hanlo-watch/logrotate.conf <<CONF
$HOME/hanlo-watch/*.log {
  size 1M
  rotate 5
  compress
  missingok
  notifempty
}
CONF
```

Thêm vào `crontab -e`. Cron không hiểu `~` hay biến `$HOME` ở các dòng gán, nên ghi đường dẫn đầy đủ:

```
DEMO_VARS=/home/ubuntu/hanlo-secrets/demo.vars
# BACKUP_PUSH_CMD=<lệnh đẩy>
# PUBLIC_URL=https://<tên miền>
# ALERT_CMD=<lệnh báo>
30 3 * * *  bash /home/ubuntu/hanlo/ops/deploy/backup.sh >> /home/ubuntu/hanlo-watch/backup.log 2>&1
*/5 * * * * timeout 240 bash /home/ubuntu/hanlo/ops/deploy/watch.sh
0 4 * * *   /usr/sbin/logrotate --state /home/ubuntu/hanlo-watch/logrotate.state /home/ubuntu/hanlo-watch/logrotate.conf
```

`/home/ubuntu/hanlo` là nơi đặt mã nguồn. Chạy tay `backup.sh` một lần trước khi bật dòng `watch.sh`, nếu không lượt kiểm đầu tiên báo thiếu bản sao lưu.

### Khôi phục

```bash
DEMO_VARS=<file biến của lúc sao lưu> bash ops/deploy/restore.sh <thư mục bản sao> <project đích>
```

Thứ tự: kiểm sha256 → `pg_restore` → so số dòng từng bảng với `MANIFEST` → giải nén media → bật cả stack. Lệch ở bước nào thì dừng ở bước đó.

- **Project đích phải trống.** Đã có container hay volume thì script từ chối, nên không thể ghi đè bản đang chạy. Lượt khôi phục hỏng thì xoá project đích
  (`COMPOSE_PROJECT_NAME=<project đích> compose.sh down -v`) rồi làm lại.
- **Diễn tập** trên máy chỉ đủ RAM cho một stack: tắt hai dòng cron của mục này, `compose.sh down` bản đang chạy (giữ volume, **không `-v`**; đã bật tunnel thì thêm
  `--profile tunnel` vào trước `down` và `up`), khôi phục sang project tên khác, smoke, `down -v` project đó, rồi
  `up -d --wait` bản cũ và bật lại cron. Chạy được hai stack cùng lúc thì đặt `DEMO_FRONTEND_PORT` và `DEMO_MAILPIT_PORT` cho project đích.
- **VM mới sau sự cố:** làm mục 5 tới hết bước file biến, rồi khôi phục vào project `hanlo-demo-verify` (tên mặc định của compose).
- Lệnh cho project khác tên mặc định phải có `COMPOSE_PROJECT_NAME=<project>` ở trước, kể cả `smoke.sh`.
- Chỉ cần lùi DB, media còn nguyên: dùng khối lệnh ở mục 7 với `hanlo.dump`.

### Số đo trên Mac, 17/12/2026

Dữ liệu chỉ nạp một phần (121.865 từ, giáo trình cấp 1, khoá chủ đề HSK1, đề `mock-01`, 27 file media), nên dùng để kiểm quy trình. Với dữ liệu đủ, phần
DB và media lâu hơn: xem số của khối lệnh mục 6 (`hanlo.dump` 21 MB, `minio-data.tar` 451 MB).

| Phép đo | Kết quả |
| --- | --- |
| Kích thước một bản sao | 31 MB: `hanlo.dump` 13,7 MB, `minio-data.tar` 18,3 MB, `ai.dump` 5 KB |
| Thời gian dừng phía ghi, bốn lượt đạt | 36, 39, 40, 40 giây; riêng bật lại và chờ healthy khoảng 31 giây |
| Khôi phục sang project trống tới khi mọi dịch vụ healthy (RTO), hai lượt | 123 và 124 giây. Lượt đầu: DB và so số đếm 18, `ai-postgres` 39, media 1, bật stack 65 |
| Sau khôi phục | 96 bảng trùng số đếm, `No pending migrations to apply.`, smoke đạt (có đăng nhập và phát audio) |
| Lượt hỏng: `postgres` dừng trước `pg_dump` | mã 1, không có thư mục mới, bản cũ trùng sha256, phía ghi và `postgres` healthy lại sau 24 giây |
| Lượt bị `SIGTERM`, lượt bị đóng nơi nhận log (như đứt SSH) | thoát khác 0, không có thư mục mới, phía ghi healthy lại |

RTO trên chưa gồm thời gian dựng VM, chép image và chép bản sao lên VM. `bash ops/deploy/selfcheck.sh` kiểm logic của cả ba script bằng `docker` giả, không cần stack.

## 11. Giám sát (TN.3)

Không có dịch vụ giám sát nào chạy thêm (ADR-008). `watch.sh` chạy từ cron mỗi 5 phút (mục 10), ghi một dòng vào `~/hanlo-watch/watch.log`:

| Kiểm | Báo lỗi khi |
| --- | --- |
| `compose ps` | một trong 10 dịch vụ thường trực không `healthy`; thêm `cloudflared` khi đã bật tunnel |
| Web | `http://127.0.0.1:3400/privacy` không trả lời trong 10 giây |
| Web gọi API, API gọi DB | `GET /api/v1/health` gọi từ trong container `frontend` không trả 200 |
| Đường công khai | đặt `PUBLIC_URL` mà `<PUBLIC_URL>/privacy` không trả lời |
| Đĩa | còn dưới 15% (`MIN_DISK_PCT`) |
| RAM | còn dưới 1.024 MB (`MIN_RAM_MB`), xem mục 9 |
| Sao lưu | không có bản nào trong 26 giờ (`MAX_BACKUP_HOURS`) |

**`/api/v1/health` không mở ra ngoài.** Frontend không chuyển tiếp đường này (trả 404, đo 17/12/2026), nên `PUBLIC_URL/api/v1/health` không dùng để theo dõi được.
`/privacy` chỉ chứng minh tunnel và frontend còn sống; API và DB do `watch.sh` kiểm từ bên trong.

**Cảnh báo.** `ALERT_CMD` được gọi đúng một lần khi đổi từ OK sang LỖI và một lần khi hồi phục, với nội dung ở cuối lệnh. Lệnh báo lỗi thì lượt sau gửi lại. Lỗi thứ hai
xuất hiện khi lỗi đầu chưa hết thì chỉ có trong log. Trong lúc `backup.sh` dừng phía ghi, `watch.sh` ghi `BỎ QUA`; sao lưu treo quá 30 phút thì kiểm bình thường trở lại.

| Nhận được | Làm gì trước |
| --- | --- |
| `<dịch vụ> exited` hoặc `unhealthy` | `compose.sh logs --since 30m <dịch vụ>`, rồi `compose.sh up -d --wait` |
| `docker không trả lời`, `RAM còn …` | mục 9 |
| `đĩa còn …` | `docker system df`; xoá image của bản cũ sau khi smoke bản mới đạt |
| `không có bản sao lưu nào` | `tail ~/hanlo-watch/backup.log`, chạy tay `backup.sh` |
| `địa chỉ công khai không trả lời` | `compose.sh --profile tunnel logs --since 30m cloudflared`, trang trạng thái Cloudflare |

### Đọc log

Mọi container ghi log `json-file`, tối đa 3 file 10 MB mỗi container (kiểm bằng `docker inspect`, 17/12/2026). Container bị tạo lại thì log cũ mất theo.

```bash
DEMO_VARS=<file biến> bash ops/deploy/compose.sh logs --since 1h --timestamps api worker
```

Tìm một lỗi theo `requestId` (cờ `-F` để tìm đúng chuỗi):

```bash
DEMO_VARS=<file biến> bash ops/deploy/compose.sh logs --since 24h --timestamps --no-color api | grep -F 'requestId=<id>'
```

- `api` chỉ ghi `requestId` cho lỗi 500 không lường trước: `Unhandled <tên lỗi> (requestId=…)`. Lỗi 4xx không có trong log.
- `requestId` nằm ở `meta.requestId` và header `X-Request-ID` của API. Web không hiện mã này cho người dùng, nên với lỗi trên web hãy
  tìm theo giờ: `… logs --since 30m --timestamps --no-color api | grep Unhandled`.
- Giờ trong log của container là UTC.

### Báo từ ngoài VM

VM chết thì `watch.sh` chết theo, nên cần một dịch vụ ở ngoài. Tạo tài khoản là việc của PO (mục 8). Chọn một, hoặc dùng cả hai:

- **Healthchecks.io** báo khi VM **ngừng ping**; bắt được cả lỗi API, DB và sao lưu. Tạo hai check: "watch" chu kỳ 5 phút, trễ cho phép 15 phút; "backup" chu kỳ 1 ngày, trễ cho
  phép 2 giờ. Mỗi check có địa chỉ ping riêng: ở crontab, chèn `HEARTBEAT_URL=<địa chỉ của check>` vào ngay trước `timeout` (dòng `watch.sh`) và trước `bash` (dòng `backup.sh`).
  `watch.sh` chỉ ping khi OK. `backup.sh` ping khi mọi bước xong, gồm bước đẩy nếu có đặt `BACKUP_PUSH_CMD`; chưa đặt thì vẫn ping dù chưa có bản ngoài VM. Địa chỉ ping là bí mật: ai có nó thì ping giả được.
- **UptimeRobot** gọi vào từ Internet; bắt được lỗi tunnel, tên miền và chứng chỉ. Tạo monitor loại HTTP(s), địa chỉ `<PUBLIC_URL>/privacy`, chu kỳ 5 phút. Không dùng `/api/v1/health`
  (404 như trên).
