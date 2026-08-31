const checkingState = document.getElementById('checkingState');
const invalidState = document.getElementById('invalidState');
const formState = document.getElementById('formState');
const form = document.getElementById('resetForm');
const submitBtn = document.getElementById('submitBtn');
const formError = document.getElementById('formError');
const formSuccess = document.getElementById('formSuccess');

const MIN_PASSWORD_LENGTH = 6;
const token = new URLSearchParams(window.location.search).get('token') || '';

function show(element) {
  checkingState.style.display = 'none';
  invalidState.style.display = 'none';
  formState.style.display = 'none';
  element.style.display = 'block';
}

function setFieldError(name, message) {
  const field = document.querySelector(`[data-field="${name}"]`);
  if (!field) return;
  field.classList.add('error');
  field.querySelector('.error-msg').textContent = message;
}

function clearErrors() {
  document.querySelectorAll('.field').forEach((f) => {
    f.classList.remove('error');
    const msg = f.querySelector('.error-msg');
    if (msg) msg.textContent = '';
  });
  formError.classList.remove('show');
}

// نتحقق من الرمز قبل عرض النموذج، حتى لا يكتب المستخدم كلمة مرور جديدة
// في نموذج انتهت صلاحيته أصلاً ثم يُفاجأ بالرفض.
async function validateToken() {
  if (!token) {
    show(invalidState);
    return;
  }
  try {
    const res = await fetch(`/api/reset-password/validate?token=${encodeURIComponent(token)}`);
    const result = await res.json();
    show(res.ok && result.ok ? formState : invalidState);
  } catch (err) {
    show(invalidState);
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearErrors();

  const password = document.getElementById('password').value;
  const confirmPassword = document.getElementById('confirmPassword').value;

  if (password.length < MIN_PASSWORD_LENGTH) {
    setFieldError('password', 'كلمة المرور يجب ألا تقل عن 6 أحرف.');
    return;
  }
  if (password !== confirmPassword) {
    setFieldError('confirmPassword', 'كلمتا المرور غير متطابقتين.');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span class="spinner"></span> جارٍ الحفظ...';

  try {
    const res = await fetch('/api/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password }),
    });
    const result = await res.json();

    if (!res.ok || !result.ok) {
      if (result.errors && result.errors.password) {
        setFieldError('password', result.errors.password);
      } else {
        formError.textContent = result.message || 'تعذّر حفظ كلمة المرور. حاول مجدداً.';
        formError.classList.add('show');
      }
      return;
    }

    // الخادم يفتح جلسة جديدة مباشرة بعد النجاح — ننقل المستخدم للوحته
    formSuccess.textContent = 'تم حفظ كلمة المرور بنجاح! جارٍ تحويلك للوحة متابعة طلبك...';
    formSuccess.classList.add('show');
    form.style.display = 'none';
    setTimeout(() => {
      window.location.href = '/dashboard.html';
    }, 1200);
  } catch (err) {
    formError.textContent = 'تعذّر الاتصال بالخادم. حاول مجدداً.';
    formError.classList.add('show');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'حفظ كلمة المرور';
  }
});

validateToken();
