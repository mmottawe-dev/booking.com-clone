const db = require('../db');

/**
 * يخدم وثيقة إثبات مزوّد من مجلد data/uploads (خارج public) بعد أن يكون
 * المستدعي قد تحقق من الصلاحية — الأدمن، أو صاحب الحساب نفسه.
 *
 * الصور تُعرض داخل الصفحة (inline)، أما ملفات PDF فتُنزَّل كمرفق بدل فتحها
 * في نفس الأصل (origin) — احتياطاً من ملف PDF يحمل سكربتاً.
 */
function serveDocument(res, provider) {
  const document = provider.document;
  if (!document) {
    return res.status(404).json({ ok: false, message: 'لا توجد وثيقة مرفقة.' });
  }
  const filePath = db.documentPath(document.fileName);
  const isImage = String(document.mimeType).startsWith('image/');

  res.setHeader('Content-Type', document.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader(
    'Content-Disposition',
    `${isImage ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(
      document.originalName
    )}`
  );

  res.sendFile(filePath, (err) => {
    if (err && !res.headersSent) {
      res.status(404).json({ ok: false, message: 'تعذّر العثور على الملف.' });
    }
  });
}

// تُستخدم في الواجهتين (لوحة المزود ولوحة الأدمن) — اسم الملف على القرص
// تفصيل داخلي لا يخرج للواجهة أبداً.
function publicDocument(document) {
  if (!document) return null;
  return {
    originalName: document.originalName,
    mimeType: document.mimeType,
    size: document.size,
    uploadedAt: document.uploadedAt,
  };
}

module.exports = { serveDocument, publicDocument };
