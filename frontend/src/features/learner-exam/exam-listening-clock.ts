/**
 * M4.6c Pha B (Q387): vị trí phát của phần Nghe = `serverNow − startedAt` của
 * lượt. Module thuần: không React, không Zod, đồng hồ được tiêm vào.
 */

export type ListeningClock = {
  /** Giây đã trôi từ lúc lượt thi bắt đầu; không bao giờ lùi. */
  elapsed: () => number;
  /** Đọc lại `serverNow` trước khi phát (đọc được rồi thì thôi); không reject. */
  ready: () => Promise<void>;
};

export function createListeningClock(input: {
  startedAt: string;
  serverNow: string;
  /** Trang có thể đến từ cache (nút Back): hỏi lại giờ server. */
  refresh: () => Promise<string | null>;
  mono?: () => number;
  wall?: () => number;
}): ListeningClock {
  const mono = input.mono ?? (() => performance.now());
  const wall = input.wall ?? (() => Date.now());
  const started = Date.parse(input.startedAt);
  const since = (serverNow: string) =>
    (Date.parse(serverNow) - started) / 1_000;
  let base = Math.max(0, since(input.serverNow) || 0);
  let monoAt = mono();
  let wallAt = wall();
  // Lấy delta lớn hơn: đồng hồ đơn điệu đứng khi máy ngủ, đồng hồ tường có thể
  // bị chỉnh lùi. Cả hai trường hợp đều không được phát lại đoạn đã qua.
  const elapsed = () =>
    base + Math.max(0, mono() - monoAt, wall() - wallAt) / 1_000;
  let pending: Promise<void> | null = null;

  return {
    elapsed,
    ready() {
      pending ??= input
        .refresh()
        .then((serverNow) => {
          const fresh = serverNow === null ? Number.NaN : since(serverNow);
          if (Number.isNaN(fresh)) pending = null;
          if (!(fresh > elapsed())) return;
          base = fresh;
          monoAt = mono();
          wallAt = wall();
        })
        // Chưa đọc được: lần kết nối sau (có mạng lại, "Thử lại") hỏi tiếp.
        .catch(() => {
          pending = null;
        });
      return pending;
    },
  };
}

export type ListeningPoint = {
  ended: boolean;
  position: number;
  remaining: number;
};

/** `duration` lấy từ metadata của phần tử media; chưa có thì trả null. */
export function listeningPoint(
  elapsed: number,
  duration: number,
): ListeningPoint | null {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  const position = Math.min(Math.max(0, elapsed), duration);
  return {
    ended: position >= duration,
    position,
    remaining: duration - position,
  };
}
