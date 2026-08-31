const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../db');
const {
  notifyAdminNewProvider,
  sendPasswordResetEmail,
} = require('../utils/mailer');
const { rateLimit } = require('../utils/rate-limit');
const { handleDocumentUpload, removeFile, ALLOWED_LABEL } = require('../utils/upload');
const { serveDocument, publicDocument } = require('../utils/serve-document');

const router = express.Router();

const PHONE_REGEX = /^(\+?963|0)?9\d{8}$/; // أرقام هاتف سورية بصيغ شائعة
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_SERVICE_TYPES = Object.values(db.SERVICE_TYPES);

const MIN_PASSWORD_LENGTH = 6;
const RESET_TOKEN_TTL_MINUTES = 60;

// ---------- حدود المعدّل ----------

const loginLimiter = rateLimit({
  scope: 'login',
  windowMs: 15 * 60 * 1000,
  max: 10,
  countOnlyFailures: true, // الدخول الناجح لا يستهلك من الرصيد
  message: 'محاولات دخول كثيرة. الرجاء الانتظار 15 دقيقة ثم المحاولة مجدداً.',
});

const registerLimiter = rateLimit({
  scope: 'register',
  windowMs: 60 * 60 * 1000,
  max: 15,
  message: 'عدد كبير من طلبات التسجيل من هذا الاتصال. حاول لاحقاً.',
});

const forgotPasswordLimiter = rateLimit({
  scope: 'forgot-password',
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: 'طلبات استعادة كثيرة. الرجاء الانتظار ساعة ثم المحاولة مجدداً.',
});

const resetPasswordLimiter = rateLimit({
  scope: 'reset-password',
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: 'محاولات كثيرة. الرجاء الانتظار ثم المحاولة مجدداً.',
});

const uploadLimiter = rateLimit({
  scope: 'upload',
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: 'عدد كبير من عمليات الرفع. حاول لاحقاً.',
});

// ---------- أدوات مشتركة ----------

function publicProvider(p) {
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

function requireProvider(req, res, next) {
  if (!req.session.providerId) {
    return res.status(401).json({ ok: false, message: 'غير مسجّل الدخول.' });
  }
  const provider = db.findById(req.session.providerId);
  if (!provider) {
    return res.status(401).json({ ok: false, message: 'الحساب غير موجود.' });
  }
  req.provider = provider;
  next();
}

// تجديد معرّف الجلسة عند تسجيل الدخول يمنع تثبيت الجلسة (session fixation):
// معرّف كان بيد المهاجم قبل الدخول لا يصبح جلسة مسجّلة بعده.
function startSession(req, providerId) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.providerId = providerId;
      req.session.save((saveErr) => (saveErr ? reject(saveErr) : resolve()));
    });
  });
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

// يُبنى من إعداد الخادم فقط — لا من ترويسة Host القادمة مع الطلب
function appBaseUrl() {
  return (process.env.APP_BASE_URL || `http://localhost:${process.env.PORT || 3000}`).replace(
    /\/+$/,
    ''
  );
}

// ---------- تسجيل مزود خدمة جديد ----------
// يقبل JSON، أو multipart/form-data عند إرفاق وثيقة إثبات.
router.post('/register', registerLimiter, handleDocumentUpload, async (req, res) => {
  // أي خروج مبكر بعد رفع ملف يجب أن ينظّف الملف اليتيم من القرص
  const cleanupUpload = () => {
    if (req.documentMeta) removeFile(req.documentMeta.fileName);
  };

  try {
    const {
      fullName,
      phone,
      email,
      password,
      city,
      serviceType,
      unitsCount,
      description,
    } = req.body || {};

    const errors = {};
    if (!fullName || String(fullName).trim().length < 3)
      errors.fullName = 'الاسم الكامل مطلوب (3 أحرف على الأقل).';
    if (!phone || !PHONE_REGEX.test(String(phone).trim()))
      errors.phone = 'رقم هاتف سوري غير صالح (مثال: 0999123456).';
    if (!email || !EMAIL_REGEX.test(String(email).trim()))
      errors.email = 'بريد إلكتروني غير صالح.';
    if (!password || String(password).length < MIN_PASSWORD_LENGTH)
      errors.password = 'كلمة المرور يجب ألا تقل عن 6 أحرف.';
    if (!city || String(city).trim().length < 2)
      errors.city = 'المدينة مطلوبة.';
    if (!serviceType || !VALID_SERVICE_TYPES.includes(serviceType))
      errors.serviceType = 'الرجاء اختيار نوع الخدمة.';

    if (Object.keys(errors).length > 0) {
      cleanupUpload();
      return res.status(400).json({ ok: false, errors });
    }

    const existing = db.findByEmail(email);
    if (existing) {
      cleanupUpload();
      return res
        .status(409)
        .json({ ok: false, errors: { email: 'هذا البريد الإلكتروني مسجّل مسبقاً.' } });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);

    const provider = await db.createProvider({
      fullName: String(fullName).trim(),
      phone: String(phone).trim(),
      email: String(email).trim().toLowerCase(),
      passwordHash,
      city: String(city).trim(),
      serviceType,
      unitsCount: unitsCount ? Number(unitsCount) : null,
      description: description ? String(description).trim() : '',
      document: req.documentMeta || null,
    });

    // إشعار الأدمن بالبريد الإلكتروني (لا يعطّل الاستجابة إن فشل الإرسال)
    notifyAdminNewProvider(provider).catch((e) =>
      console.error('notifyAdminNewProvider error:', e.message)
    );

    await startSession(req, provider.id);

    return res.status(201).json({ ok: true, provider: publicProvider(provider) });
  } catch (err) {
    cleanupUpload();
    if (err.message === 'EMAIL_EXISTS') {
      return res
        .status(409)
        .json({ ok: false, errors: { email: 'هذا البريد الإلكتروني مسجّل مسبقاً.' } });
    }
    console.error('register error:', err);
    return res.status(500).json({ ok: false, message: 'حدث خطأ غير متوقع، حاول مجدداً.' });
  }
});

// ---------- تسجيل الدخول ----------
router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res
        .status(400)
        .json({ ok: false, message: 'الرجاء إدخال البريد الإلكتروني وكلمة المرور.' });
    }
    const provider = db.findByEmail(String(email).trim());
    if (!provider) {
      return res.status(401).json({ ok: false, message: 'بيانات الدخول غير صحيحة.' });
    }
    const match = await bcrypt.compare(String(password), provider.passwordHash);
    if (!match) {
      return res.status(401).json({ ok: false, message: 'بيانات الدخول غير صحيحة.' });
    }
    await startSession(req, provider.id);
    return res.json({ ok: true, provider: publicProvider(provider) });
  } catch (err) {
    console.error('login error:', err);
    return res.status(500).json({ ok: false, message: 'حدث خطأ غير متوقع، حاول مجدداً.' });
  }
});

// ---------- الحصول على بيانات المزود الحالي ----------
router.get('/me', requireProvider, (req, res) => {
  return res.json({ ok: true, provider: publicProvider(req.provider) });
});

// ---------- تسجيل الخروج ----------
router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('shamstay.sid');
    res.json({ ok: true });
  });
});

// ---------- وثيقة الإثبات: رفع / استبدال من لوحة المزود ----------
router.post(
  '/me/document',
  uploadLimiter,
  requireProvider,
  handleDocumentUpload,
  async (req, res) => {
    if (!req.documentMeta) {
      return res
        .status(400)
        .json({ ok: false, errors: { document: `الرجاء اختيار ملف (${ALLOWED_LABEL}).` } });
    }
    try {
      const result = await db.setDocument(req.provider.id, req.documentMeta);
      if (!result) {
        removeFile(req.documentMeta.fileName);
        return res.status(404).json({ ok: false, message: 'الحساب غير موجود.' });
      }
      // الوثيقة القديمة لم تعد مرجَّعة من أي سجل — نحذفها من القرص
      if (result.previous) removeFile(result.previous.fileName);
      return res.json({ ok: true, document: publicDocument(result.provider.document) });
    } catch (err) {
      removeFile(req.documentMeta.fileName);
      console.error('document upload error:', err);
      return res.status(500).json({ ok: false, message: 'تعذّر حفظ الوثيقة، حاول مجدداً.' });
    }
  }
);

// ---------- وثيقة الإثبات: تنزيل نسخة صاحب الحساب ----------
router.get('/me/document', requireProvider, (req, res) => {
  serveDocument(res, req.provider);
});

// ---------- استعادة كلمة المرور: طلب رابط ----------
router.post('/forgot-password', forgotPasswordLimiter, async (req, res) => {
  // الاستجابة واحدة دائماً بغض النظر عن وجود البريد — حتى لا تتحول هذه
  // الواجهة إلى أداة لكشف البُرد المسجَّلة في المنصة.
  const genericResponse = {
    ok: true,
    message: 'إن كان هذا البريد مسجّلاً لدينا، فسيصلك رابط لإعادة تعيين كلمة المرور خلال دقائق.',
  };

  try {
    const { email } = req.body || {};
    if (!email || !EMAIL_REGEX.test(String(email).trim())) {
      return res.json(genericResponse);
    }

    const provider = db.findByEmail(String(email).trim());
    if (!provider) return res.json(genericResponse);

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000).toISOString();
    // نخزّن البصمة فقط: تسرُّب ملف البيانات لا يمنح أحداً رمزاً صالحاً
    await db.setResetToken(provider.id, sha256(token), expiresAt);

    const resetUrl = `${appBaseUrl()}/reset-password.html?token=${token}`;
    sendPasswordResetEmail(provider, resetUrl, RESET_TOKEN_TTL_MINUTES).catch((e) =>
      console.error('sendPasswordResetEmail error:', e.message)
    );

    return res.json(genericResponse);
  } catch (err) {
    console.error('forgot-password error:', err);
    return res.json(genericResponse);
  }
});

// ---------- استعادة كلمة المرور: التحقق من صلاحية الرمز ----------
// تستخدمه صفحة إعادة التعيين لتعرض رسالة واضحة قبل أن يكتب المستخدم كلمة
// مرور جديدة في نموذج منتهي الصلاحية أصلاً.
router.get('/reset-password/validate', resetPasswordLimiter, (req, res) => {
  const provider = findProviderByValidToken(req.query.token);
  if (!provider) {
    return res
      .status(400)
      .json({ ok: false, message: 'هذا الرابط غير صالح أو انتهت صلاحيته.' });
  }
  return res.json({ ok: true });
});

function findProviderByValidToken(token) {
  if (!token || typeof token !== 'string') return null;
  const provider = db.findByResetTokenHash(sha256(token));
  if (!provider || !provider.resetTokenExpiresAt) return null;
  if (new Date(provider.resetTokenExpiresAt).getTime() <= Date.now()) return null;
  return provider;
}

// ---------- استعادة كلمة المرور: تعيين كلمة جديدة ----------
router.post('/reset-password', resetPasswordLimiter, async (req, res) => {
  try {
    const { token, password } = req.body || {};

    if (!password || String(password).length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        ok: false,
        errors: { password: 'كلمة المرور يجب ألا تقل عن 6 أحرف.' },
      });
    }

    const provider = findProviderByValidToken(token);
    if (!provider) {
      return res
        .status(400)
        .json({ ok: false, message: 'هذا الرابط غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً.' });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    // setPassword يُبطل الرمز في نفس العملية — الرابط يُستخدم مرة واحدة فقط
    await db.setPassword(provider.id, passwordHash);

    // ندخل المستخدم مباشرة بجلسة جديدة نظيفة
    await startSession(req, provider.id);

    return res.json({ ok: true });
  } catch (err) {
    console.error('reset-password error:', err);
    return res.status(500).json({ ok: false, message: 'حدث خطأ غير متوقع، حاول مجدداً.' });
  }
});

module.exports = router;
