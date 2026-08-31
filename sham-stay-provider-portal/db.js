// طبقة تخزين بسيطة قائمة على ملف JSON — لا تحتاج قاعدة بيانات خارجية
// مناسبة لحجم بيانات مزودي الخدمة في هذه المرحلة. يمكن استبدالها لاحقاً
// بقاعدة بيانات حقيقية (PostgreSQL/MySQL) دون تغيير واجهة الدوال أدناه.

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'providers.json');

const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify({ providers: [], nextId: 1 }, null, 2));
  }
}

function readAll() {
  ensureStore();
  const raw = fs.readFileSync(DB_FILE, 'utf-8');
  try {
    return JSON.parse(raw);
  } catch (e) {
    return { providers: [], nextId: 1 };
  }
}

// كتابة ذرّية: نكتب لملف مؤقت ثم نستبدل الأصلي، حتى لا يتلف الملف
// إن انقطع التيار أو توقف الخادم في منتصف الكتابة
function writeAll(data) {
  ensureStore();
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

// كتابة متسلسلة بسيطة لمنع تضارب الكتابة المتزامنة (كافٍ لحجم استخدام هذا التطبيق)
let queue = Promise.resolve();
function serialize(fn) {
  const result = queue.then(fn);
  queue = result.catch(() => {});
  return result;
}

const STATUS = {
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
};

const SERVICE_TYPES = {
  APARTMENT: 'apartment',
  HOTEL_ROOM: 'hotel_room',
  FARM: 'farm',
};

function createProvider(fields) {
  return serialize(() => {
    const data = readAll();
    const emailExists = data.providers.some(
      (p) => p.email.toLowerCase() === fields.email.toLowerCase()
    );
    if (emailExists) {
      const err = new Error('EMAIL_EXISTS');
      throw err;
    }
    const provider = {
      id: data.nextId,
      fullName: fields.fullName,
      phone: fields.phone,
      email: fields.email,
      passwordHash: fields.passwordHash,
      city: fields.city,
      serviceType: fields.serviceType, // apartment | hotel_room | farm
      unitsCount: fields.unitsCount || null,
      description: fields.description || '',
      status: STATUS.PENDING,
      adminNote: '',
      // وثيقة الهوية/الملكية — { fileName, originalName, mimeType, size, uploadedAt }
      document: fields.document || null,
      // استعادة كلمة المرور — نخزّن بصمة الرمز فقط، لا الرمز نفسه
      resetTokenHash: null,
      resetTokenExpiresAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    data.providers.push(provider);
    data.nextId += 1;
    writeAll(data);
    return provider;
  });
}

function findByEmail(email) {
  const data = readAll();
  return data.providers.find(
    (p) => p.email.toLowerCase() === String(email).toLowerCase()
  );
}

function findById(id) {
  const data = readAll();
  return data.providers.find((p) => p.id === Number(id));
}

function listAll({ status } = {}) {
  const data = readAll();
  let list = data.providers;
  if (status) list = list.filter((p) => p.status === status);
  return list.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function updateStatus(id, status, adminNote) {
  return serialize(() => {
    const data = readAll();
    const provider = data.providers.find((p) => p.id === Number(id));
    if (!provider) return null;
    provider.status = status;
    if (typeof adminNote === 'string') provider.adminNote = adminNote;
    provider.updatedAt = new Date().toISOString();
    writeAll(data);
    return provider;
  });
}

// ---------- وثيقة الهوية / إثبات الملكية ----------

// يربط ملفاً مرفوعاً بحساب المزود، ويعيد بيانات الوثيقة السابقة (إن وجدت)
// حتى يتمكن المستدعي من حذف الملف القديم من القرص.
function setDocument(id, document) {
  return serialize(() => {
    const data = readAll();
    const provider = data.providers.find((p) => p.id === Number(id));
    if (!provider) return null;
    const previous = provider.document || null;
    provider.document = document;
    provider.updatedAt = new Date().toISOString();
    writeAll(data);
    return { provider, previous };
  });
}

function documentPath(fileName) {
  // اسم الملف يُولَّد داخلياً (عشوائي) — نمنع أي محاولة خروج من المجلد احتياطاً
  const safe = path.basename(String(fileName));
  return path.join(UPLOADS_DIR, safe);
}

// ---------- استعادة كلمة المرور ----------

function setResetToken(id, tokenHash, expiresAt) {
  return serialize(() => {
    const data = readAll();
    const provider = data.providers.find((p) => p.id === Number(id));
    if (!provider) return null;
    provider.resetTokenHash = tokenHash;
    provider.resetTokenExpiresAt = expiresAt;
    writeAll(data);
    return provider;
  });
}

function findByResetTokenHash(tokenHash) {
  if (!tokenHash) return undefined;
  const data = readAll();
  return data.providers.find((p) => p.resetTokenHash === tokenHash);
}

// يضبط كلمة مرور جديدة ويُبطل رمز الاستعادة في نفس العملية
function setPassword(id, passwordHash) {
  return serialize(() => {
    const data = readAll();
    const provider = data.providers.find((p) => p.id === Number(id));
    if (!provider) return null;
    provider.passwordHash = passwordHash;
    provider.resetTokenHash = null;
    provider.resetTokenExpiresAt = null;
    provider.updatedAt = new Date().toISOString();
    writeAll(data);
    return provider;
  });
}

module.exports = {
  STATUS,
  SERVICE_TYPES,
  UPLOADS_DIR,
  createProvider,
  findByEmail,
  findById,
  listAll,
  updateStatus,
  setDocument,
  documentPath,
  setResetToken,
  findByResetTokenHash,
  setPassword,
};
