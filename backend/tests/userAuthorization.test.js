/** PUT /users/:id yetki kuralları — veritabanı taklit edilir. */
jest.mock('../src/config/database', () => ({ query: jest.fn() }));

const { query } = require('../src/config/database');
const { update } = require('../src/controllers/userController');

const run = async (actor, targetId, body, target = { role: 'Technician', channelId: 1, isActive: true }) => {
  query.mockReset();
  query.mockImplementation(async (sql) =>
    sql.trim().startsWith('SELECT') ? { recordset: [target] } : { recordset: [{ userId: targetId }] });
  const res = { json: jest.fn() };
  const next = jest.fn();
  await update({ user: actor, params: { id: String(targetId) }, body }, res, next);
  return next.mock.calls[0]?.[0]?.statusCode ?? 200;
};

const viewer = { userId: 5, role: 'Viewer', channelId: 1 };
const manager = { userId: 3, role: 'Manager', channelId: 1 };
const admin = { userId: 1, role: 'Admin', channelId: null };

describe('kullanıcı güncelleme yetkisi', () => {
  test('viewer başkasını düzenleyemez', async () => {
    expect(await run(viewer, 1, { email: 'x@y.z' })).toBe(403);
    expect(await run(viewer, 1, { isActive: false })).toBe(403);
  });
  test('viewer kendi iletişim bilgisini düzenler', async () => {
    expect(await run(viewer, 5, { phone: '1', channelId: 1, isActive: true })).toBe(200);
  });
  test('viewer kendi kanalını ya da durumunu değiştiremez', async () => {
    expect(await run(viewer, 5, { channelId: 2 })).toBe(403);
    expect(await run(viewer, 5, { isActive: false })).toBe(403);
  });
  test('kimse Admin olmadan rol veremez', async () => {
    expect(await run(viewer, 5, { role: 'Admin' })).toBe(403);
    expect(await run(manager, 7, { role: 'Admin' })).toBe(403);
  });
  test('manager kendi kanalındakini düzenler, kanalını değiştiremez', async () => {
    expect(await run(manager, 7, { department: 'x' })).toBe(200);
    expect(await run(manager, 7, { channelId: 2 })).toBe(403);
    expect(await run(manager, 1, { email: 'x@y.z' }, { role: 'Admin', channelId: null })).toBe(403);
  });
  test('admin her alanı değiştirir', async () => {
    expect(await run(admin, 7, { role: 'Manager', channelId: 2, isActive: false })).toBe(200);
  });
});
