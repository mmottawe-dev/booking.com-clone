// محدِّد معدّل الطلبات — حماية بسيطة ضد تخمين كلمات المرور والإغراق.
// يعمل بذاكرة العملية (process memory): كافٍ لتشغيل بعملية واحدة (PM2 fork mode).
// إن شغّلتم التطبيق بعدة عمليات متوازية (cluster) فسيصبح لكل عملية عدّادها
// الخاص — عندها انقلوا العدّ إلى مخزن مشترك (Redis) أو ضعوا الحدّ في Nginx.

const buckets = new Map(); // key -> { count, resetAt }

// تنظيف دوري للمفاتيح المنتهية حتى لا تتضخم الذاكرة
const CLEANUP_INTERVAL_MS = 10 * 60 * 1000;
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}, CLEANUP_INTERVAL_MS);
cleanupTimer.unref(); // لا يمنع إغلاق العملية

function clientKey(req) {
  // req.ip يحترم إعداد trust proxy في server.js
  return req.ip || req.connection?.remoteAddress || 'unknown';
}

/**
 * ينشئ middleware يحدّ عدد الطلبات لكل عنوان IP ضمن نافذة زمنية.
 *
 * @param {object}  options
 * @param {number}  options.windowMs   طول النافذة الزمنية بالمللي ثانية
 * @param {number}  options.max        أقصى عدد طلبات مسموح ضمن النافذة
 * @param {string}  options.message    رسالة الرفض (بالعربية، تُعرض للمستخدم)
 * @param {string}  options.scope      اسم مميّز يفصل عدّاد مسار عن آخر
 * @param {boolean} options.countOnlyFailures
 *        عند true لا يُحتسب إلا الطلب الذي انتهى بحالة 4xx/5xx — أي أن
 *        تسجيل الدخول الناجح لا يستهلك من رصيد المستخدم.
 */
function rateLimit({
  windowMs,
  max,
  message = 'عدد كبير من المحاولات. الرجاء الانتظار قليلاً ثم المحاولة مجدداً.',
  scope = 'default',
  countOnlyFailures = false,
} = {}) {
  return function rateLimitMiddleware(req, res, next) {
    const key = `${scope}:${clientKey(req)}`;
    const now = Date.now();
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    if (bucket.count >= max) {
      const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({ ok: false, message });
    }

    if (countOnlyFailures) {
      // نحتسب المحاولة عند انتهاء الاستجابة، وفقط إن كانت فاشلة
      res.on('finish', () => {
        if (res.statusCode >= 400) bucket.count += 1;
      });
    } else {
      bucket.count += 1;
    }

    next();
  };
}

// تُستخدم في الاختبارات لتصفير الحالة بين الحالات
function _resetAll() {
  buckets.clear();
}

module.exports = { rateLimit, _resetAll };
