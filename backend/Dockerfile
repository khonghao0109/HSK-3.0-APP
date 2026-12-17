# syntax=docker/dockerfile:1
# =============================================================================
# HSK 3.0 APP — backend (NestJS 11 + Prisma 5 + PostgreSQL)
# Multi-stage build; mọi stage dùng cùng base image pin theo digest
# (manifest list có linux/amd64 + linux/arm64, Node 24.22.0).
# Context build: thư mục backend/ (xem backend/.dockerignore).
# =============================================================================

# -----------------------------------------------------------------------------
# Stage 1: build — cài full deps, generate Prisma client, compile
# -----------------------------------------------------------------------------
FROM node:24-bookworm-slim@sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5 AS build

# Không dùng /app: `content:load:demo` coi thư mục cha của backend là gốc repo và đòi --work-dir
# nằm ngoài gốc đó; cha của /app là / nên mọi đường dẫn đều bị từ chối.
WORKDIR /repo/backend

# Prisma CLI cần openssl để detect engine (debian-openssl-3.0.x) khi generate.
RUN apt-get update \
    && apt-get install --no-install-recommends -y openssl \
    && rm -rf /var/lib/apt/lists/*

# Cài dependencies trước để tận dụng Docker layer cache.
# --ignore-scripts: giống CI; argon2 dùng prebuilds kèm sẵn, sharp qua optional
# deps (@img/*) nên không cần install script.
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

# Prisma schema trước, generate client (nest build cần @prisma/client đã generate).
COPY prisma ./prisma
RUN npx prisma generate

COPY . .
RUN npm run build

# -----------------------------------------------------------------------------
# Stage `tools` (TN.1): nạp dữ liệu demo bằng các lệnh npm `content:*`,
# `dictionary:*`. Cần ts-node, scripts/ và content/ nên giữ devDeps; chỉ chạy một
# lần, không phục vụ request. Build: docker build --target tools backend/
# -----------------------------------------------------------------------------
FROM build AS tools
# Volume gắn vào /state nhận quyền của thư mục này (sổ nạp, ledger).
RUN install -d -o node -g node /state
USER node
CMD ["node", "--version"]

# -----------------------------------------------------------------------------
# Stage `prod-deps`: prune về production deps.
# prisma + @prisma/client nằm trong dependencies nên vẫn còn sau prune
# (script bounded-prisma-migrate-deploy cần package prisma lúc runtime).
# -----------------------------------------------------------------------------
FROM build AS prod-deps
RUN npm prune --omit=dev
# Gói native chỉ nạp khi chấm bản ghi đầu tiên, nên thiếu nó thì app vẫn lên: kiểm ngay lúc build.
RUN node -e "require('sherpa-onnx-node')"

# -----------------------------------------------------------------------------
# Stage `pronunciation` (M7.2, Q500): ffmpeg tối giản và model căn chỉnh để chấm thanh điệu.
# Mọi file tải về đều ghim sha256. Cách cập nhật: docs/operations/CONTAINER_IMAGES.md.
# -----------------------------------------------------------------------------
FROM node:24-bookworm-slim@sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5 AS pronunciation

RUN apt-get update \
    && apt-get install --no-install-recommends -y bzip2 gcc libc6-dev make xz-utils \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
ADD https://ffmpeg.org/releases/ffmpeg-5.1.9.tar.xz ffmpeg.tar.xz
RUN echo "d9b593bb2ba93d4b50f74177e0cdcd41747e708596367deed0c30348a71dd176  ffmpeg.tar.xz" | sha256sum -c - \
    && tar -xJf ffmpeg.tar.xz --strip-components=1

# Chỉ đọc webm, ogg, m4a/mp4, aac, wav; không mạng, không GPL, không nonfree (giữ LGPL 2.1+).
RUN ./configure --disable-everything --disable-network --disable-autodetect --disable-doc --disable-programs \
        --disable-debug --disable-x86asm --enable-small --enable-ffmpeg --enable-protocol=pipe \
        --enable-demuxer=aac,matroska,mov,ogg,wav --enable-decoder=aac,opus,pcm_s16le,vorbis \
        --enable-parser=aac,opus,vorbis --enable-encoder=pcm_s16le --enable-muxer=pcm_s16le \
        --enable-filter=aformat,anull,aresample,atrim \
    && make -j"$(nproc)" ffmpeg \
    && install -s ffmpeg /usr/local/bin/ffmpeg

ADD https://github.com/k2-fsa/sherpa-onnx/releases/download/fa-models/zh-aishell3-pinyin.tar.bz2 model.tar.bz2
ADD https://raw.githubusercontent.com/lars76/forced-alignment-chinese/b5e13cd520206f3216f592c33be9ecb1dee46d91/LICENSE model.LICENSE
# Gói npm sherpa-onnx-* không kèm LICENSE: lấy ở commit của tag v2.0.4, và v1.28.2 của onnxruntime đi trong gói đó.
ADD https://raw.githubusercontent.com/k2-fsa/sherpa-onnx/4d40f91e0ddedf4bc7937aee5a2ca5862785a745/LICENSE sherpa-onnx.LICENSE
ADD https://raw.githubusercontent.com/microsoft/onnxruntime/33ca9628233dc8f002435e868d4c2e9f82766ca1/LICENSE onnxruntime.LICENSE
RUN printf '%s  %s\n' ed74fc6ab0bd051c24765dd79f5b28e83b95684e98940a3c42c86713c699d333 model.tar.bz2 \
        dd00d9eb32fd4b8c1823b596f32d6ff3367f4bc809690f8dddea81595a66ee26 model.LICENSE \
        cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30 sherpa-onnx.LICENSE \
        2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c onnxruntime.LICENSE | sha256sum -c - \
    && mkdir -p /opt/hanlo/models /usr/share/licenses/hanlo \
    && tar -xjf model.tar.bz2 -C /opt/hanlo/models --no-same-owner \
    && mv /opt/hanlo/models/zh-aishell3-pinyin/zh.wav /src/ \
    && chmod -R a+rX /opt/hanlo \
    && install -m 644 COPYING.LGPLv2.1 /usr/share/licenses/hanlo/ffmpeg.LGPL-2.1.txt \
    && install -m 644 model.LICENSE /usr/share/licenses/hanlo/zh-aishell3-pinyin.MIT.txt \
    && install -m 644 sherpa-onnx.LICENSE /usr/share/licenses/hanlo/sherpa-onnx.Apache-2.0.txt \
    && install -m 644 onnxruntime.LICENSE /usr/share/licenses/hanlo/onnxruntime.MIT.txt

# Đọc được WAV mẫu; từ chối playlist giả và mọi URL, kể cả khi không có -protocol_whitelist.
RUN test "$(ffmpeg -v error -i pipe:0 -ar 16000 -f s16le pipe:1 < zh.wav | wc -c)" -gt 100000 \
    && printf '#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\nfile:///src/zh.wav\n#EXT-X-ENDLIST\n' > fake.m3u8 \
    && for input in "-i pipe:0" "-i http://127.0.0.1/a.wav" "-i file:/src/zh.wav"; do \
         if ffmpeg -v error $input -f s16le pipe:1 < fake.m3u8 > /dev/null 2>&1; then echo "accepted: $input"; exit 1; fi; \
       done

# -----------------------------------------------------------------------------
# Stage cuối: runtime — chỉ prod deps + dist + prisma, chạy bằng user node (1000)
# -----------------------------------------------------------------------------
FROM node:24-bookworm-slim@sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5 AS runtime

WORKDIR /app

# Prisma query/schema engine (debian-openssl-3.0.x) cần libssl/openssl lúc chạy.
RUN apt-get update \
    && apt-get install --no-install-recommends -y openssl \
    && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production

COPY --from=pronunciation /usr/local/bin/ffmpeg /usr/local/bin/ffmpeg
COPY --from=pronunciation /opt/hanlo/models /opt/hanlo/models
COPY --from=pronunciation /usr/share/licenses/hanlo /usr/share/licenses/hanlo
RUN test -s /usr/share/licenses/hanlo/ffmpeg.LGPL-2.1.txt
RUN test -s /usr/share/licenses/hanlo/zh-aishell3-pinyin.MIT.txt
RUN test -s /usr/share/licenses/hanlo/sherpa-onnx.Apache-2.0.txt
RUN test -s /usr/share/licenses/hanlo/onnxruntime.MIT.txt
COPY --from=prod-deps --chown=node:node /repo/backend/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/backend/dist ./dist
COPY --from=build --chown=node:node /repo/backend/prisma ./prisma
COPY --from=build --chown=node:node /repo/backend/package.json ./package.json

USER node

EXPOSE 3000

# Migrate KHÔNG chạy tự động khi start. Chạy riêng một lần bằng:
#   docker run --rm <img> node dist/scripts/operations/bounded-prisma-migrate-deploy.js
# Worker chạy bằng: node dist/src/worker.js
CMD ["node", "dist/src/main.js"]
