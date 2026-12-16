// Việc mà các lệnh npm của backend chưa có, cho load-steps.sh (TN.1). Chạy trong image tools.
const { PrismaClient } = require('/repo/backend/node_modules/@prisma/client');

const api = process.env.API_BASE_URL;
const prisma = new PrismaClient();
// Khác mã 1 của lỗi lạ (mất kết nối, chưa migrate): load-steps.sh chỉ seed khi gặp đúng mã này.
const DICTIONARY_INCOMPLETE = 3;
const ACCOUNTS = [
  [process.env.DEMO_ADMIN_EMAIL, process.env.DEMO_ADMIN_PASSWORD, 'Quản trị demo', 'admin'],
  ['learner1@hanlo.demo', process.env.DEMO_LEARNER_PASSWORD, 'Học viên demo 1', 'user'],
  ['learner2@hanlo.demo', process.env.DEMO_LEARNER_PASSWORD, 'Học viên demo 2', 'user'],
];

async function post(route, body, token) {
  const res = await fetch(api + route, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  // Chỉ mã lỗi: thân trả lời của route auth có thể lặp lại dữ liệu gửi lên.
  if (!res.ok) throw new Error(`POST ${route} -> ${res.status} ${/"code":"([A-Z_]+)"/.exec(text)?.[1] ?? ''}`);
  return text ? JSON.parse(text).data : null;
}

const commands = {
  async 'assert-dictionary'() {
    const words = await prisma.word.count();
    const meanings = await prisma.wordMeaning.count();
    // Bước cuối của seed, ghi theo lô 1000 (tổng 10942): chỉ lô cuối mới vượt 10 000, nên vượt là cả seed đã xong.
    const wordLevels = await prisma.wordLevel.count();
    console.log(`từ: ${words}, nghĩa: ${meanings}, từ theo cấp: ${wordLevels}`);
    if (words < 120_000 || meanings < words || wordLevels <= 10_000) {
      console.error('Từ điển chưa đủ');
      process.exitCode = DICTIONARY_INCOMPLETE;
    }
  },

  async accounts() {
    for (const [email, password, name, role] of ACCOUNTS) {
      if (!(await prisma.user.findUnique({ where: { email }, select: { id: true } }))) {
        await post('/auth/register', { email, password, name });
      }
      await prisma.user.updateMany({ where: { email, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
      await prisma.user.updateMany({ where: { email, role: { not: role } }, data: { role } });
      console.log(`${role}: ${email}`);
    }
  },

  async token() {
    const [email, password] = ACCOUNTS[0];
    process.stdout.write((await post('/auth/login', { email, password })).accessToken);
  },

  logout: () => post('/auth/logout', {}, process.env.ADMIN_TOKEN),
};

commands[process.argv[2]]()
  .catch((error) => {
    console.error(`${process.argv[2]}: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
