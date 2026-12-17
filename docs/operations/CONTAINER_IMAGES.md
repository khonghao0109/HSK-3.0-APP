# Container Images (M1.8, ADR-008 §11)

Ba image production build từ `backend/Dockerfile`, `frontend/Dockerfile` và
`ai/services/rag-api/Dockerfile` (TN.1):
multi-stage, cùng base `node:24-bookworm-slim` pin theo digest (`@sha256:`,
xem dòng `FROM` trong từng Dockerfile), chạy bằng user `node` (uid 1000,
không phải root), cài dependencies bằng `npm ci --ignore-scripts` từ lockfile.
Không có `.env*` trong build context hay image (`.dockerignore` chặn, kể cả
`.env.example`). Migrate **không** tự chạy khi container start.

## Build

```bash
docker build -t hsk-backend:<tag> backend/
docker build -t hsk-frontend:<tag> frontend/
docker build -t hsk-rag-api:<tag> ai/services/rag-api/
# Chỉ để nạp dữ liệu demo: giữ devDeps, scripts/ và content/ (không phục vụ request)
docker build --target tools -t hsk-backend-tools:<tag> backend/
```

`.dockerignore` loại test khỏi cả ba image, nên `backend/` trong image không có
`dist/scripts/test`.

CI (job `images` trong `.github/workflows/ci.yml`) build backend và frontend
(chưa có rag-api) trên linux/amd64, kiểm `id -u` ≠ 0 và ghi image ID vào job summary.

## Backend — một image, ba lệnh

```bash
# API (CMD mặc định)
docker run -d --name hsk-api <env...> hsk-backend:<tag>
# tương đương: node dist/src/main.js

# Worker (pg-boss)
docker run -d --name hsk-worker <env...> hsk-backend:<tag> node dist/src/worker.js

# Migrate — chạy riêng một lần, không phải lúc start API/worker
docker run --rm <env...> hsk-backend:<tag> node dist/scripts/operations/bounded-prisma-migrate-deploy.js
```

`<env...>` truyền qua orchestrator (Secrets Manager qua task role theo
ADR-008 §8), không qua file `.env` trong image.

### Chấm phát âm: `ffmpeg` và model (M7.2, Q500)

Stage `pronunciation` của `backend/Dockerfile` tải năm file ghim sha256 (mã nguồn ffmpeg 5.1.9, model `zh-aishell3-pinyin` và ba file LICENSE),
biên dịch ffmpeg và kiểm ngay trong build: đọc được WAV mẫu, từ chối playlist giả, `http:` và `file:`. Image nhận:

- `/usr/local/bin/ffmpeg` (1,8 MB, LGPL 2.1+): không `--enable-gpl`, không `--enable-nonfree`. Cờ: `--disable-everything --disable-network
  --disable-autodetect --disable-doc --disable-programs --disable-debug --disable-x86asm --enable-small --enable-ffmpeg`; protocol `pipe`; demuxer
  `aac,matroska,mov,ogg,wav`; decoder `aac,opus,pcm_s16le,vorbis`; parser `aac,opus,vorbis`; encoder và muxer `pcm_s16le`; filter `aformat,anull,aresample,atrim`;
- `/opt/hanlo/models/zh-aishell3-pinyin` (36 MB; đổi chỗ bằng `PRONUNCIATION_MODEL_DIR` khi chạy ngoài image).

Giấy phép bên thứ ba nằm ở `/usr/share/licenses/hanlo/`; build fail khi thiếu file nào:

| Thành phần | Giấy phép | File | Nguồn của file |
| --- | --- | --- | --- |
| ffmpeg 5.1.9 | LGPL 2.1+ | `ffmpeg.LGPL-2.1.txt` | `COPYING.LGPLv2.1` trong mã nguồn ffmpeg |
| model `zh-aishell3-pinyin` | MIT | `zh-aishell3-pinyin.MIT.txt` | `lars76/forced-alignment-chinese`, ghim commit |
| `sherpa-onnx` 2.0.4 (gói `sherpa-onnx-node`, `sherpa-onnx-linux-*`) | Apache-2.0 | `sherpa-onnx.Apache-2.0.txt` | `k2-fsa/sherpa-onnx`, commit của tag `v2.0.4` |
| `onnxruntime` 1.28.2 (`libonnxruntime.so` trong `sherpa-onnx-linux-*`) | MIT | `onnxruntime.MIT.txt` | `microsoft/onnxruntime`, commit của tag `v1.28.2` |

Các gói npm `sherpa-onnx-*` không kèm file LICENSE nên hai file cuối phải tải riêng. Khi nâng `sherpa-onnx-node`, đổi luôn commit và sha256 của hai
file này; số bản onnxruntime xem bằng `strings libonnxruntime.so | grep VERS_`.

Image backend lớn thêm khoảng 78 MB trên đĩa (489 → 567 MB, gồm 42 MB của `sherpa-onnx-node`). Riêng stage này build 71 giây không cache, 25 giây có cache
(arm64, Lima, builder cũ của Docker vẫn tải lại file để so). Model nạp ở bản ghi đầu tiên, mất khoảng 1,3 giây.

**Cập nhật bản vá ffmpeg.** Theo dõi [DSA của Debian cho gói `ffmpeg` bookworm](https://security-tracker.debian.org/tracker/source-package/ffmpeg).
Có lỗi ở demuxer, decoder hay parser trong danh sách trên thì đổi số bản và sha256 trong Dockerfile (lấy ở <https://ffmpeg.org/releases/>, đối chiếu chữ ký
`.asc`), build lại rồi thử `ffmpeg` **của image** với một bản WebM/Opus và một bản M4A (tạo bằng `-movflags +faststart`); mỗi bản phải ra số byte ≈ 32.000 × số
giây. Test e2e dùng `ffmpeg` giả nên không thay được bước này. Lỗi ở phần đã tắt không ảnh hưởng.

```bash
docker run --rm -i --entrypoint ffmpeg hsk-backend:<tag> -v error -i pipe:0 -ac 1 -ar 16000 -f s16le pipe:1 < clip.webm | wc -c
```

#### Cập nhật model chấm phát âm

Model tải từ release tag `fa-models` của `k2-fsa/sherpa-onnx`. Tag này không cố định: tác giả có thể tải lên lại file cùng tên. Khi đó build dừng ở
`sha256sum -c` với `model.tar.bz2: FAILED`. Đó là hành vi đúng: **không** chép sha256 mới vào Dockerfile chỉ để build qua. Làm theo thứ tự:

1. Chạy lại build một lần để loại lỗi tải dở. `model.LICENSE: FAILED` là chuyện khác: URL đó ghim theo commit nên nội dung không được đổi.
2. Tải bản mới, tính sha256 rồi so với bản cũ lấy từ một image đang có (`final.alimdl`, `tree`, `lda.mat`, `lexicon.txt` hay `phones.txt`
   khác nghĩa là model đổi thật; `diff` không báo gì ngoài `zh.wav` thì chỉ vỏ nén đổi):

   ```bash
   mkdir -p /tmp/hsk-model/new /tmp/hsk-model/old && cd /tmp/hsk-model
   curl -fLO https://github.com/k2-fsa/sherpa-onnx/releases/download/fa-models/zh-aishell3-pinyin.tar.bz2
   shasum -a 256 zh-aishell3-pinyin.tar.bz2
   tar -xjf zh-aishell3-pinyin.tar.bz2 -C new
   docker create --name hsk-model-old hsk-backend:<tag-cu>
   docker cp hsk-model-old:/opt/hanlo/models/zh-aishell3-pinyin old/ && docker rm hsk-model-old
   diff -rq old new   # zh.wav chỉ có ở bản mới: build đã chuyển nó ra khỏi model
   ```

3. Model đổi thật thì đọc ghi chú release và kiểm giấy phép vẫn là MIT (Q500: không dùng model chưa rõ giấy phép). Không rõ lý do đổi thì dừng, hỏi Tech Lead.
4. Sửa sha256 trong `backend/Dockerfile`, chạy `npx jest src/modules/pronunciation` trong `backend/`, rồi build image một lượt. Spec và e2e dùng bộ căn
   chỉnh giả nên không chứng minh được model mới chấm đúng.
5. Chấm lại vài bản ghi mẫu bằng image mới và so với kết quả cũ, nếu đã có bộ đo (Q505: bộ ghi âm người thật chưa có). Lệch thì không đưa lên.
6. Ghi vào `docs/PLAN.md`: lý do đổi, sha256 cũ và mới, kết quả đo.

Không đưa model vào repo, kể cả bản nén: secret scan chặn file lớn hơn 2 MiB nhưng bỏ qua đuôi `.bz2` nên không chặn giúp. Khi cần dựng lại mà tag đã đổi, image đã build vẫn giữ nguyên model cũ.

Backend chạy `ffmpeg` với trần 256 MB bộ nhớ ảo (`ulimit -v`) và 5 giây, vì một file M4A 4 KB cố ý làm hỏng có thể khiến nó xin vài GB.

## Frontend

```bash
docker run -d --name hsk-web -p 3000:3000 \
  -e BACKEND_API_URL=http://<api-container>:3000 \
  -e APP_ORIGIN=https://<origin-cong-khai> \
  hsk-frontend:<tag>
```

Image dùng Next `output: 'standalone'`: process là `node server.js`, đã gồm
`.next/static` và `public`. Lắng nghe `0.0.0.0:3000` (ENV `HOSTNAME`, `PORT`
cố định trong Dockerfile). Lưu ý: `next start` ngoài container in cảnh báo
khuyên dùng `node .next/standalone/server.js` nhưng vẫn serve bình thường
(Next 16.3.0 chỉ warn, không throw); Playwright e2e vẫn chạy qua `next start`.

## rag-api

```bash
# Migrate — chạy riêng một lần, chỉ cần AI_DATABASE_URL
docker run --rm -e AI_DATABASE_URL hsk-rag-api:<tag> node dist/scripts/migrate.js
# Service: đặt AI_RAG_HOST=0.0.0.0 (mặc định 127.0.0.1 nên container khác không gọi được)
docker run -d --name hsk-rag <env...> hsk-rag-api:<tag>
```

Biến cấu hình: [AI_CHAT_RUNBOOK](./AI_CHAT_RUNBOOK.md) mục 1. Chỉ backend gọi service này.

## Env bắt buộc (chỉ tên biến; giá trị do môi trường chạy cấp)

Backend (định nghĩa ở `backend/src/config/env.validation.ts`; production bắt
buộc provider thật — `memory`/`test` chỉ hợp lệ khi `NODE_ENV=test`):

- `DATABASE_URL`, `JWT_SECRETS`, `JWT_ACTIVE_KID`, `AUTH_PASSWORD_PEPPER`
- `ALLOWED_ORIGINS`, `APP_PUBLIC_URL`
- `MAIL_PROVIDER` + `MAIL_FROM` (+ `MAIL_SES_REGION` khi `ses`)
- `MEDIA_STORAGE_PROVIDER` (+ `MEDIA_STORAGE_BUCKET`, `MEDIA_STORAGE_REGION` khi `s3`)
- `MEDIA_SCANNER_PROVIDER` (+ `MEDIA_SCANNER_HOST` khi `clamav`)
- `MEDIA_SIGNING_SECRET`, `MEDIA_METRICS_BEARER_TOKEN`, `MEDIA_METRICS_HOST`, `MEDIA_METRICS_PORT`
- `PORT` (mặc định 3000), `NODE_ENV=production` (đặt sẵn trong image)

Frontend (định nghĩa ở `frontend/src/lib/config/env-schema.ts`):

- `BACKEND_API_URL`, `APP_ORIGIN`
- Tuỳ chọn: `BFF_REQUEST_TIMEOUT_MS`, `SESSION_COOKIE_NAME`, `LEARNER_SESSION_COOKIE_NAME`

## Non-root

Cả ba image kết thúc bằng `USER node`. Kiểm chứng:

```bash
docker run --rm --entrypoint id hsk-backend:<tag> -u   # 1000
docker run --rm --entrypoint id hsk-frontend:<tag> -u  # 1000
docker run --rm --entrypoint id hsk-rag-api:<tag> -u   # 1000
```

## Image ID (immutable reference)

```bash
docker image inspect --format '{{.Id}}' hsk-backend:<tag>
docker image inspect --format '{{.Id}}' hsk-frontend:<tag>
```

CI job `images` ghi hai giá trị này vào `$GITHUB_STEP_SUMMARY` mỗi lần build.

## Giới hạn (chưa làm ở M1.8)

- Không push registry, không ký cosign, không SBOM/attestation — đó là M6.2
  (build-once/promote-many theo digest, ADR-008 §8).
- Không có `HEALTHCHECK`, không init (tini): đo hiện tại cả API, worker và
  frontend đều bắt SIGTERM và thoát sạch < 15s; xem lại nếu đo lại khác.
- Không thêm service app vào `docker-compose.yml` — đó là M6.1. Bản demo chạy đủ dịch vụ bằng
  `ops/deploy/compose.demo.yml`: [DEMO_DEPLOY_RUNBOOK](./DEMO_DEPLOY_RUNBOOK.md).
