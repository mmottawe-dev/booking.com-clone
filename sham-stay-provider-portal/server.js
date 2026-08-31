require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const session = require('express-session');
const FileStore = require('session-file-store')(session);

const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// ---------- فحص الإعدادات قبل الإقلاع ----------
// في الإنتاج نرفض العمل بإعدادات افتراضية غير آمنة بدل أن نعمل بصمت
// بمفتاح جلسات معروف للجميع.
const SESSION_SECRET = process.env.SESSION_SECRET;
if (IS_PRODUCTION) {
  const missing = [];
  if (!SESSION_SECRET || SESSION_SECRET.length < 16) missing.push('SESSION_SECRET (32 محرفاً أو أكثر)');
  if (!process.env.ADMIN_PASSWORD) missing.push('ADMIN_PASSWORD');
  if (missing.length > 0) {
    console.error('❌ إعدادات ناقصة أو غير آمنة للإنتاج:', missing.join('، '));
    console.error('   اضبطها في ملف .env أو في متغيرات البيئة ثم أعد التشغيل.');
    process.exit(1);
  }
} else if (!SESSION_SECRET) {
  console.warn('⚠️  SESSION_SECRET غير مضبوط — يُستخدم مفتاح تطوير مؤقت (غير صالح للإنتاج).');
}

// ---------- خلف reverse proxy (Nginx / منصات PaaS) ----------
// ضروري ليقرأ Express عنوان IP الحقيقي (لمحدِّد المعدّل) ويعرف أن الاتصال HTTPS
// (للكوكيز الآمنة). فعّله فقط خلف بروكسي موثوق — راجع TRUST_PROXY في .env.example
if (process.env.TRUST_PROXY) {
  const value = process.env.TRUST_PROXY;
  app.set('trust proxy', /^\d+$/.test(value) ? Number(value) : value);
}

// حد لحجم الطلب — يمنع إغراق الخادم بجسم JSON ضخم
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// ---------- ترويسات أمان أساسية ----------
app.use((req, res, next) => {
  // يمنع المتصفح من تخمين نوع المحتوى — مهم بشكل خاص لوثائق الهوية المرفوعة
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// ---------- الجلسات ----------
// مخزن جلسات على القرص بدل ذاكرة العملية: إعادة تشغيل الخادم لم تعد تُخرج
// كل المستخدمين المسجَّلين دخولهم (كان هذا قيداً معروفاً في الإصدار السابق).
const SESSIONS_DIR = path.join(__dirname, 'data', 'sessions');
fs.mkdirSync(SESSIONS_DIR, { recursive: true });

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // أسبوع

app.use(
  session({
    name: 'shamstay.sid',
    store: new FileStore({
      path: SESSIONS_DIR,
      ttl: SESSION_TTL_SECONDS,
      retries: 1,
      reapInterval: 60 * 60, // تنظيف الجلسات المنتهية كل ساعة
      logFn: () => {}, // مخزن الجلسات ثرثار افتراضياً — نكتم سجلّه الروتيني
    }),
    secret: SESSION_SECRET || 'dev-only-secret-not-for-production',
    resave: false,
    saveUninitialized: false,
    rolling: true, // كل طلب يجدّد عمر الجلسة النشطة
    cookie: {
      httpOnly: true,
      sameSite: 'lax', // يحدّ من طلبات CSRF القادمة من مواقع أخرى
      maxAge: SESSION_TTL_SECONDS * 1000,
      // تُفعَّل تلقائياً في الإنتاج، أو يدوياً عبر SECURE_COOKIES=true.
      // تتطلب HTTPS فعلياً — إن فعّلتها بدون HTTPS لن يعمل تسجيل الدخول.
      secure: IS_PRODUCTION || process.env.SECURE_COOKIES === 'true',
    },
  })
);

// ---------- واجهات برمجية (API) ----------
app.use('/api', authRoutes);
app.use('/api/admin', adminRoutes);

// ---------- الملفات الثابتة (الواجهة) ----------
// ملاحظة: مجلد data/ (قاعدة البيانات، الجلسات، وثائق الهوية المرفوعة) يقع
// خارج public/ عمداً — لا يُخدَم كملف ثابت أبداً.
app.use(express.static(path.join(__dirname, 'public')));

// أي مسار غير معروف من نوع صفحات -> نعيد توجيهه للصفحة الرئيسية
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use((req, res) => {
  res.status(404).json({ ok: false, message: 'المسار غير موجود.' });
});

// معالج أخطاء أخير — يمنع تسريب تفاصيل الخطأ للمستخدم مع تسجيلها في السجل
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('unhandled error:', err);
  if (res.headersSent) return;

  // أخطاء تحليل الجسم تحمل حالتها الصحيحة (413 لتجاوز الحجم، 400 لـ JSON
  // معطوب) — نحترمها بدل تحويل كل شيء إلى 500 مضلِّل
  const status = err.status || err.statusCode;
  if (status === 413) {
    return res.status(413).json({ ok: false, message: 'حجم الطلب كبير جداً.' });
  }
  if (status === 400) {
    return res.status(400).json({ ok: false, message: 'صيغة الطلب غير صالحة.' });
  }

  res.status(500).json({ ok: false, message: 'حدث خطأ غير متوقع، حاول مجدداً.' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`✅ Sham Stay Provider Portal يعمل على المنفذ ${PORT}`);
    console.log(`   افتح المتصفح على: http://localhost:${PORT}`);
  });
}

module.exports = app;
