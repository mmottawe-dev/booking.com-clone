// رفع وثيقة الهوية / إثبات الملكية (SRS FR-1.6)
//
// قرارات أمنية مقصودة:
// 1. اسم الملف المخزَّن يُولَّد عشوائياً — لا نثق أبداً باسم الملف القادم من
//    المتصفح (قد يحتوي على ../ أو محارف تكسر نظام الملفات).
// 2. الملفات تُخزَّن خارج مجلد public — لا يمكن الوصول إليها إلا عبر مسار
//    محمي يتحقق من الصلاحية (الأدمن، أو صاحب الحساب نفسه).
// 3. نتحقق من نوع الملف الفعلي عبر توقيعه (magic bytes) وليس من الامتداد
//    أو من ترويسة Content-Type التي يرسلها المتصفح — كلاهما يمكن تزويره.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const db = require('../db');

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 ميغابايت

const ALLOWED = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

const ALLOWED_LABEL = 'JPG أو PNG أو WEBP أو PDF، بحجم أقصاه 5 ميغابايت';

const storage = multer.diskStorage({
  destination(req, file, cb) {
    fs.mkdirSync(db.UPLOADS_DIR, { recursive: true });
    cb(null, db.UPLOADS_DIR);
  },
  filename(req, file, cb) {
    const ext = ALLOWED[file.mimetype] || '';
    cb(null, `${crypto.randomBytes(16).toString('hex')}${ext}`);
  },
});

// فلترة أولية سريعة بحسب ما يصرّح به المتصفح — الفحص الحاسم يأتي لاحقاً
// في verifyFileSignature بعد أن يُكتب الملف فعلياً على القرص.
function fileFilter(req, file, cb) {
  if (!ALLOWED[file.mimetype]) {
    const err = new Error('UNSUPPORTED_FILE_TYPE');
    err.code = 'UNSUPPORTED_FILE_TYPE';
    return cb(err);
  }
  cb(null, true);
}

const uploadDocument = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_FILE_BYTES, files: 1 },
}).single('document');

// توقيعات بداية الملف لكل نوع مسموح
const SIGNATURES = [
  { mime: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  { mime: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: 'application/pdf', bytes: [0x25, 0x50, 0x44, 0x46] }, // %PDF
];

function matches(buffer, bytes) {
  return bytes.every((b, i) => buffer[i] === b);
}

// WEBP: "RIFF" ثم أربعة بايتات للحجم ثم "WEBP"
function isWebp(buffer) {
  return (
    buffer.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buffer.subarray(8, 12).toString('latin1') === 'WEBP'
  );
}

// يقرأ أول بايتات الملف المكتوب ويعيد نوعه الحقيقي، أو null إن لم يطابق أياً
// من الأنواع المسموحة (ملف مزوّر الامتداد مثلاً).
function detectMimeType(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const buffer = Buffer.alloc(12);
    fs.readSync(fd, buffer, 0, 12, 0);
    if (isWebp(buffer)) return 'image/webp';
    const hit = SIGNATURES.find((sig) => matches(buffer, sig.bytes));
    return hit ? hit.mime : null;
  } catch (e) {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

// المتصفحات ترسل اسم الملف بترميز UTF-8، لكن multer يفكّه كـ latin1 —
// فيصل اسم مثل "وثيقة-الملكية.png" مشوّهاً. نعيد ترميزه هنا.
// إن لم يكن الاسم UTF-8 صالحاً نُبقيه كما هو بدل أن نفسده أكثر.
function decodeOriginalName(name) {
  const raw = String(name ?? '');
  try {
    const decoded = Buffer.from(raw, 'latin1').toString('utf8');
    // محرف الاستبدال يعني أن البايتات لم تكن UTF-8 — نتراجع عن التحويل
    if (decoded.includes('�')) return raw;
    return decoded;
  } catch (e) {
    return raw;
  }
}

function removeFile(fileName) {
  if (!fileName) return;
  try {
    fs.unlinkSync(db.documentPath(fileName));
  } catch (e) {
    if (e.code !== 'ENOENT') console.error('[upload] تعذّر حذف الملف:', e.message);
  }
}

/**
 * يغلّف multer ليحوّل أخطاءه إلى استجابات JSON عربية متسقة مع بقية الـ API،
 * ويتحقق من توقيع الملف الفعلي بعد كتابته. عند نجاح الطلب يكون
 * `req.documentMeta` جاهزاً للتخزين (أو null إن لم يرفع المستخدم ملفاً).
 */
function handleDocumentUpload(req, res, next) {
  uploadDocument(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          ok: false,
          errors: { document: `حجم الملف كبير جداً. الحد الأقصى 5 ميغابايت.` },
        });
      }
      if (err.code === 'UNSUPPORTED_FILE_TYPE') {
        return res.status(400).json({
          ok: false,
          errors: { document: `صيغة الملف غير مدعومة. المسموح: ${ALLOWED_LABEL}.` },
        });
      }
      console.error('upload error:', err);
      return res.status(400).json({ ok: false, errors: { document: 'تعذّر رفع الملف.' } });
    }

    if (!req.file) {
      req.documentMeta = null;
      return next();
    }

    const actualMime = detectMimeType(req.file.path);
    if (!actualMime || !ALLOWED[actualMime]) {
      removeFile(req.file.filename);
      return res.status(400).json({
        ok: false,
        errors: { document: `محتوى الملف لا يطابق صيغة مدعومة. المسموح: ${ALLOWED_LABEL}.` },
      });
    }

    req.documentMeta = {
      fileName: req.file.filename,
      // الاسم الأصلي للعرض فقط — يُنظَّف قبل التخزين ولا يُستخدم كمسار أبداً
      originalName: path.basename(decodeOriginalName(req.file.originalname)).slice(0, 120),
      mimeType: actualMime,
      size: req.file.size,
      uploadedAt: new Date().toISOString(),
    };
    next();
  });
}

module.exports = {
  handleDocumentUpload,
  decodeOriginalName,
  removeFile,
  detectMimeType,
  MAX_FILE_BYTES,
  ALLOWED_LABEL,
  ALLOWED,
};
