const form = document.getElementById('registerForm');
const submitBtn = document.getElementById('submitBtn');
const formError = document.getElementById('formError');
const formSuccess = document.getElementById('formSuccess');

const PHONE_REGEX = /^(\+?963|0)?9\d{8}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const documentField = initFileField({
  fieldSelector: '[data-field="document"]',
  inputId: 'document',
  dropId: 'fileDrop',
  titleId: 'fileDropTitle',
  hintId: 'fileDropHint',
  clearId: 'fileClear',
  defaultHint:
    'صورة الهوية أو ما يثبت ملكيتك للعقار — JPG أو PNG أو WEBP أو PDF، بحد أقصى 5 ميغابايت',
});

function clearErrors() {
  // .file-field يحمل حالة الخطأ نفسها لكنه ليس .field — نشملهما معاً
  document.querySelectorAll('.field, .file-field').forEach((f) => {
    f.classList.remove('error');
    const msg = f.querySelector('.error-msg');
    if (msg) msg.textContent = '';
  });
  formError.classList.remove('show');
  formSuccess.classList.remove('show');
}

function setFieldError(name, message) {
  const field = document.querySelector(`[data-field="${name}"]`);
  if (!field) return;
  field.classList.add('error');
  const msg = field.querySelector('.error-msg');
  if (msg) msg.textContent = message;
}

function validateClientSide(data) {
  const errors = {};
  if (!data.fullName || data.fullName.trim().length < 3)
    errors.fullName = 'الاسم الكامل مطلوب (3 أحرف على الأقل).';
  if (!data.phone || !PHONE_REGEX.test(data.phone.trim()))
    errors.phone = 'رقم هاتف سوري غير صالح (مثال: 0999123456).';
  if (!data.email || !EMAIL_REGEX.test(data.email.trim()))
    errors.email = 'بريد إلكتروني غير صالح.';
  if (!data.password || data.password.length < 6)
    errors.password = 'كلمة المرور يجب ألا تقل عن 6 أحرف.';
  if (!data.city || data.city.trim().length < 2) errors.city = 'المدينة مطلوبة.';
  if (!data.serviceType) errors.serviceType = 'الرجاء اختيار نوع الخدمة.';
  return errors;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearErrors();

  const data = {
    fullName: document.getElementById('fullName').value,
    phone: document.getElementById('phone').value,
    email: document.getElementById('email').value,
    password: document.getElementById('password').value,
    city: document.getElementById('city').value,
    serviceType: document.getElementById('serviceType').value,
    unitsCount: document.getElementById('unitsCount').value,
    description: document.getElementById('description').value,
  };

  const clientErrors = validateClientSide(data);
  const documentOk = documentField.validate();

  if (Object.keys(clientErrors).length > 0 || !documentOk) {
    Object.entries(clientErrors).forEach(([name, msg]) => setFieldError(name, msg));
    formError.textContent = 'الرجاء تصحيح الحقول المظللة أدناه.';
    formError.classList.add('show');
    return;
  }

  // نرسل دائماً كـ FormData حتى يمرّ الطلب بمسار واحد سواء أُرفقت وثيقة أم لا
  const body = new FormData();
  Object.entries(data).forEach(([key, value]) => body.append(key, value));
  const file = documentField.getFile();
  if (file) body.append('document', file);

  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span class="spinner"></span> جارٍ الإرسال...';

  try {
    // لا نضبط Content-Type يدوياً — المتصفح يضيفه مع حدّ الفصل (boundary)
    const res = await fetch('/api/register', { method: 'POST', body });
    const result = await res.json();

    if (!res.ok || !result.ok) {
      if (result.errors) {
        Object.entries(result.errors).forEach(([name, msg]) => setFieldError(name, msg));
      }
      formError.textContent = result.message || 'تعذّر إتمام التسجيل. راجع الحقول أدناه.';
      formError.classList.add('show');
      return;
    }

    formSuccess.textContent = 'تم إرسال طلبك بنجاح! جارٍ تحويلك لصفحة متابعة الحالة...';
    formSuccess.classList.add('show');
    setTimeout(() => {
      window.location.href = '/dashboard.html';
    }, 1200);
  } catch (err) {
    formError.textContent = 'تعذّر الاتصال بالخادم. تأكد من اتصالك بالإنترنت وحاول مجدداً.';
    formError.classList.add('show');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'إرسال طلب التسجيل';
  }
});
