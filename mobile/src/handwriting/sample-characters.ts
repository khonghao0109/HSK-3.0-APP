/**
 * The characters of the handwriting samples (Q512; development variant only): 150 of HSK 3.0 levels 1-2 (GF0025, the
 * repository's lists), look-alikes first (人入八, 日目白自, 请情晴睛清…), then characters of many strokes and common
 * ones. Everyone writes them in the same mixed order.
 */
import { seeded } from './synthetic';

const SEED = 20261214;

const LIST =
  '人 rén 入 rù 八 bā 天 tiān 大 dà 太 tài 日 rì 目 mù 白 bái 自 zì 百 bǎi 午 wǔ 牛 niú 千 qiān 干 gān ' +
  '己 jǐ 已 yǐ 本 běn 休 xiū 体 tǐ 问 wèn 间 jiān 门 mén 们 men 找 zhǎo 我 wǒ 买 mǎi 卖 mài 头 tóu 他 tā ' +
  '她 tā 也 yě 地 dì 见 jiàn 觉 jué 学 xué 了 le 子 zǐ 字 zì 两 liǎng 雨 yǔ 方 fāng 万 wàn 几 jǐ 九 jiǔ ' +
  '儿 ér 左 zuǒ 右 yòu 有 yǒu 喝 hē 渴 kě 哪 nǎ 那 nà 上 shàng 下 xià 东 dōng 车 chē 乐 lè 老 lǎo 考 kǎo ' +
  '语 yǔ 话 huà 说 shuō 请 qǐng 情 qíng 晴 qíng 睛 jīng 清 qīng 院 yuàn 完 wán 住 zhù 往 wǎng 主 zhǔ 没 méi 爸 bà ' +
  '玩 wán 元 yuán 再 zài 在 zài 还 hái 过 guò 近 jìn 这 zhè 快 kuài 块 kuài 四 sì 西 xī 半 bàn 米 mǐ 来 lái ' +
  '今 jīn 会 huì 错 cuò 等 děng 歌 gē 跟 gēn 就 jiù 楼 lóu 路 lù 慢 màn 跑 pǎo 睡 shuì 想 xiǎng 新 xīn 最 zuì ' +
  '懂 dǒng 短 duǎn 黑 hēi 蓝 lán 算 suàn 题 tí 腿 tuǐ 碗 wǎn 像 xiàng 鞋 xié 嘴 zuǐ 满 mǎn 爱 ài 不 bù 吃 chī ' +
  '出 chū 打 dǎ 读 dú 对 duì 饿 è 二 èr 饭 fàn 飞 fēi 国 guó 好 hǎo 家 jiā 看 kàn 你 nǐ 年 nián 钱 qián ' +
  '水 shuǐ 书 shū 五 wǔ 小 xiǎo 写 xiě 要 yào 一 yī 中 zhōng 走 zǒu 坐 zuò 点 diǎn 热 rè 电 diàn 外 wài 高 gāo';

function mixed(list: string): { hanzi: string; pinyin: string }[] {
  const items = (list.match(/\S+ \S+/g) ?? []).map((item) => {
    const [hanzi, pinyin] = item.split(' ');
    return { hanzi, pinyin };
  });
  const { next } = seeded(SEED);
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export const SAMPLE_CHARACTERS = mixed(LIST);
