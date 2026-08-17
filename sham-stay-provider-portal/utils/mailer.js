const nodemailer = require('nodemailer');

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    return null; // إعدادات البريد غير مكتملة — سيتم تجاوز الإرسال بصمت مع تسجيل تحذير
  }
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 465),
    secure: String(process.env.SMTP_SECURE || 'true') === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
  return transporter;
}

async function sendMail({ to, subject, html }) {
  const t = getTransporter();
  if (!t) {
    console.warn(
      '[mailer] تحذير: إعدادات SMTP غير مكتملة في ملف .env — لم يتم إرسال البريد:',
      subject
    );
    return { skipped: true };
  }
  try {
    await t.sendMail({
      from: process.env.MAIL_FROM || 'Sham Stay <no-reply@shamstay.com>',
      to,
      subject,
      html,
    });
    return { skipped: false };
  } catch (err) {
    console.error('[mailer] فشل إرسال البريد:', err.message);
    return { skipped: true, error: err.message };
  }
}

// كل قيمة قادمة من المستخدم تمر عبر هذه الدالة قبل دمجها في قالب HTML —
// وإلا أمكن لاسم أو وصف يحتوي وسوم HTML أن يشوّه بريد الأدمن أو يزرع رابطاً
// مخادعاً داخله.
function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const SERVICE_TYPE_LABELS = {
  apartment: 'شقة مفروشة',
  hotel_room: 'غرفة فندقية',
  farm: 'مزرعة',
};

async function notifyAdminNewProvider(provider) {
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
  if (!adminEmail) {
    console.warn('[mailer] ADMIN_NOTIFICATION_EMAIL غير مضبوط — تم تجاوز إشعار الأدمن.');
    return;
  }
  const typeLabel = SERVICE_TYPE_LABELS[provider.serviceType] || provider.serviceType;
  const documentLine = provider.document
    ? `مرفقة (${escapeHtml(provider.document.originalName)})`
    : 'لم تُرفق';
  await sendMail({
    to: adminEmail,
    subject: `طلب تسجيل مزود خدمة جديد — ${provider.fullName}`,
    html: `
      <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; line-height: 1.8;">
        <h2>طلب تسجيل مزود خدمة جديد في Sham Stay</h2>
        <table style="border-collapse: collapse;">
          <tr><td style="padding:4px 10px;color:#666;">الاسم الكامل</td><td style="padding:4px 10px;"><b>${escapeHtml(provider.fullName)}</b></td></tr>
          <tr><td style="padding:4px 10px;color:#666;">الهاتف</td><td style="padding:4px 10px;">${escapeHtml(provider.phone)}</td></tr>
          <tr><td style="padding:4px 10px;color:#666;">البريد الإلكتروني</td><td style="padding:4px 10px;">${escapeHtml(provider.email)}</td></tr>
          <tr><td style="padding:4px 10px;color:#666;">المدينة</td><td style="padding:4px 10px;">${escapeHtml(provider.city)}</td></tr>
          <tr><td style="padding:4px 10px;color:#666;">نوع الخدمة</td><td style="padding:4px 10px;">${escapeHtml(typeLabel)}</td></tr>
          <tr><td style="padding:4px 10px;color:#666;">عدد الوحدات التقريبي</td><td style="padding:4px 10px;">${escapeHtml(provider.unitsCount) || '—'}</td></tr>
          <tr><td style="padding:4px 10px;color:#666;">وثيقة الإثبات</td><td style="padding:4px 10px;">${documentLine}</td></tr>
          <tr><td style="padding:4px 10px;color:#666;">وصف مختصر</td><td style="padding:4px 10px;">${escapeHtml(provider.description) || '—'}</td></tr>
        </table>
        <p>الرجاء مراجعة الطلب واعتماده أو رفضه من لوحة تحكم الأدمن.</p>
      </div>
    `,
  });
}

async function notifyProviderStatusChange(provider) {
  const statusLabels = {
    approved: 'تم قبول طلبك ✅',
    rejected: 'نعتذر، تم رفض طلبك',
    pending: 'طلبك قيد المراجعة',
  };
  const statusLabel = escapeHtml(statusLabels[provider.status] || provider.status);
  await sendMail({
    to: provider.email,
    subject: `تحديث حالة طلب التسجيل — Sham Stay`,
    html: `
      <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; line-height: 1.8;">
        <h2>${statusLabel}</h2>
        <p>مرحباً ${escapeHtml(provider.fullName)}،</p>
        <p>تم تحديث حالة طلب تسجيلك كمزود خدمة في Sham Stay إلى: <b>${statusLabel}</b></p>
        ${provider.adminNote ? `<p>ملاحظة من فريق المراجعة: ${escapeHtml(provider.adminNote)}</p>` : ''}
        <p>يمكنك تسجيل الدخول لمتابعة حالة طلبك في أي وقت.</p>
      </div>
    `,
  });
}

// ---------- استعادة كلمة المرور ----------

// resetUrl يُبنى في الخادم من APP_BASE_URL — لا يأتي أبداً من ترويسة Host
// في طلب المستخدم، وإلا أمكن حقن رابط استعادة يشير لموقع المهاجم.
async function sendPasswordResetEmail(provider, resetUrl, expiresInMinutes) {
  await sendMail({
    to: provider.email,
    subject: 'استعادة كلمة المرور — Sham Stay',
    html: `
      <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; line-height: 1.8;">
        <h2>استعادة كلمة المرور</h2>
        <p>مرحباً ${escapeHtml(provider.fullName)}،</p>
        <p>وصلنا طلب لإعادة تعيين كلمة مرور حسابك في Sham Stay. اضغط الزر التالي لتعيين كلمة مرور جديدة:</p>
        <p style="margin: 24px 0;">
          <a href="${escapeHtml(resetUrl)}"
             style="background:#A3673F;color:#ffffff;text-decoration:none;padding:12px 26px;border-radius:10px;display:inline-block;font-weight:bold;">
            تعيين كلمة مرور جديدة
          </a>
        </p>
        <p style="color:#666;font-size:13px;">
          هذا الرابط صالح لمدة ${escapeHtml(expiresInMinutes)} دقيقة، ويُستخدم مرة واحدة فقط.
        </p>
        <p style="color:#666;font-size:13px;">
          إن لم تطلب هذا بنفسك، تجاهل هذه الرسالة — كلمة مرورك الحالية تبقى كما هي.
        </p>
        <p style="color:#666;font-size:12px;word-break:break-all;">
          إن لم يعمل الزر، انسخ هذا الرابط والصقه في المتصفح:<br />${escapeHtml(resetUrl)}
        </p>
      </div>
    `,
  });
}

module.exports = {
  sendMail,
  escapeHtml,
  notifyAdminNewProvider,
  notifyProviderStatusChange,
  sendPasswordResetEmail,
};
