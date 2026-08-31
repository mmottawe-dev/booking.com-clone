const form = document.getElementById('forgotForm');
const submitBtn = document.getElementById('submitBtn');
const formError = document.getElementById('formError');
const formSuccess = document.getElementById('formSuccess');
const emailField = document.querySelector('[data-field="email"]');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  formError.classList.remove('show');
  formSuccess.classList.remove('show');
  emailField.classList.remove('error');

  const email = document.getElementById('email').value.trim();

  if (!EMAIL_REGEX.test(email)) {
    emailField.classList.add('error');
    emailField.querySelector('.error-msg').textContent = 'بريد إلكتروني غير صالح.';
    return;
  }

  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span class="spinner"></span> جارٍ الإرسال...';

  try {
    const res = await fetch('/api/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const result = await res.json();

    if (!res.ok || !result.ok) {
      formError.textContent = result.message || 'تعذّر إرسال الرابط. حاول مجدداً.';
      formError.classList.add('show');
      return;
    }

    // الخادم يعيد الرسالة نفسها سواء كان البريد مسجّلاً أم لا — حتى لا يتحول
    // النموذج إلى وسيلة لمعرفة من هو مسجّل في المنصة.
    formSuccess.textContent = result.message;
    formSuccess.classList.add('show');
    form.querySelector('.field').style.display = 'none';
    submitBtn.style.display = 'none';
  } catch (err) {
    formError.textContent = 'تعذّر الاتصال بالخادم. تأكد من اتصالك بالإنترنت وحاول مجدداً.';
    formError.classList.add('show');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'إرسال رابط الاستعادة';
  }
});
