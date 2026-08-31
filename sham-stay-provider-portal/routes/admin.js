const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { notifyProviderStatusChange } = require('../utils/mailer');
const { rateLimit } = require('../utils/rate-limit');
const { serveDocument, publicDocument } = require('../utils/serve-document');

const router = express.Router();

const adminLoginLimiter = rateLimit({
  scope: 'admin-login',
  windowMs: 15 * 60 * 1000,
  max: 8,
  countOnlyFailures: true,
  message: 'محاولات دخول كثيرة. الرجاء الانتظار 15 دقيقة ثم المحاولة مجدداً.',
});

function requireAdmin(req, res, next) {
  if (!req.session.isAdmin) {
    return res.status(401).json({ ok: false, message: 'الرجاء تسجيل الدخول كأدمن.' });
  }
  next();
}

// مقارنة ثابتة الزمن — المقارنة العادية (===) تعود أسرع كلما بكّر أول حرف
// مختلف، وهو فارق يمكن قياسه لاستنتاج كلمة المرور حرفاً حرفاً.
function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) {
    // نقارن مع نفسها لنستهلك زمناً مماثلاً قبل الرفض
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function adminView(p) {
  return {
    id: p.id,
    fullName: p.fullName,
    phone: p.phone,
    email: p.email,
    city: p.city,
    serviceType: p.serviceType,
    unitsCount: p.unitsCount,
    description: p.description,
    status: p.status,
    adminNote: p.adminNote,
    document: publicDocument(p.document),
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

// ---------- دخول الأدمن ----------
router.post('/login', adminLoginLimiter, (req, res) => {
  const { username, password } = req.body || {};
  const validUser = process.env.ADMIN_USERNAME || 'admin';
  const validPass = process.env.ADMIN_PASSWORD || '';

  if (!validPass) {
    return res.status(500).json({
      ok: false,
      message: 'لم يتم ضبط كلمة مرور الأدمن في إعدادات الخادم (ADMIN_PASSWORD في ملف .env).',
    });
  }

  const userOk = safeEqual(username ?? '', validUser);
  const passOk = safeEqual(password ?? '', validPass);

  if (userOk && passOk) {
    // تجديد الجلسة عند رفع الصلاحية يمنع تثبيت الجلسة (session fixation)
    return req.session.regenerate((err) => {
      if (err) {
        console.error('admin session regenerate error:', err);
        return res.status(500).json({ ok: false, message: 'حدث خطأ غير متوقع، حاول مجدداً.' });
      }
      req.session.isAdmin = true;
      req.session.save((saveErr) => {
        if (saveErr) {
          console.error('admin session save error:', saveErr);
          return res.status(500).json({ ok: false, message: 'حدث خطأ غير متوقع، حاول مجدداً.' });
        }
        res.json({ ok: true });
      });
    });
  }
  return res.status(401).json({ ok: false, message: 'بيانات دخول غير صحيحة.' });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('shamstay.sid');
    res.json({ ok: true });
  });
});

router.get('/session', (req, res) => {
  res.json({ ok: true, isAdmin: Boolean(req.session.isAdmin) });
});

// ---------- عرض كل طلبات مزودي الخدمة ----------
router.get('/providers', requireAdmin, (req, res) => {
  const { status } = req.query;
  // فلتر غير معروف كان يعيد قائمة فارغة بصمت — نرفضه صراحةً
  if (status && !Object.values(db.STATUS).includes(status)) {
    return res.status(400).json({ ok: false, message: 'حالة غير صالحة.' });
  }
  const providers = db.listAll({ status }).map(adminView);
  res.json({ ok: true, providers });
});

// ---------- تفاصيل طلب واحد ----------
router.get('/providers/:id', requireAdmin, (req, res) => {
  const provider = db.findById(req.params.id);
  if (!provider) {
    return res.status(404).json({ ok: false, message: 'الطلب غير موجود.' });
  }
  res.json({ ok: true, provider: adminView(provider) });
});

// ---------- عرض وثيقة الإثبات المرفقة بالطلب ----------
router.get('/providers/:id/document', requireAdmin, (req, res) => {
  const provider = db.findById(req.params.id);
  if (!provider) {
    return res.status(404).json({ ok: false, message: 'الطلب غير موجود.' });
  }
  serveDocument(res, provider);
});

// ---------- تحديث حالة طلب (قبول/رفض/إعادة للمراجعة) ----------
router.patch('/providers/:id/status', requireAdmin, async (req, res) => {
  const { status, adminNote } = req.body || {};
  const validStatuses = Object.values(db.STATUS);
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ ok: false, message: 'حالة غير صالحة.' });
  }
  if (adminNote !== undefined && typeof adminNote !== 'string') {
    return res.status(400).json({ ok: false, message: 'صيغة الملاحظة غير صالحة.' });
  }
  const note = typeof adminNote === 'string' ? adminNote.trim().slice(0, 1000) : undefined;

  const updated = await db.updateStatus(req.params.id, status, note);
  if (!updated) {
    return res.status(404).json({ ok: false, message: 'الطلب غير موجود.' });
  }

  notifyProviderStatusChange(updated).catch((e) =>
    console.error('notifyProviderStatusChange error:', e.message)
  );

  res.json({ ok: true, provider: adminView(updated) });
});

module.exports = router;
