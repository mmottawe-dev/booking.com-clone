const form = document.getElementById('loginForm');
const submitBtn = document.getElementById('submitBtn');
const formError = document.getElementById('formError');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  formError.classList.remove('show');
  document.querySelectorAll('.field').forEach((f) => f.classList.remove('error'));

  const email = document.getElementById('email').value;
  const password = document.getElementById('password').value;

  if (!email || !password) {
    formError.textContent = 'الرجاء إدخال البريد الإلكتروني وكلمة المرور.';
    formError.classList.add('show');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span class="spinner"></span> جارٍ الدخول...';

  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const result = await res.json();

    if (!res.ok || !result.ok) {
      formError.textContent = result.message || 'بيانات الدخول غير صحيحة.';
      formError.classList.add('show');
      return;
    }

    window.location.href = '/dashboard.html';
  } catch (err) {
    formError.textContent = 'تعذّر الاتصال بالخادم. حاول مجدداً.';
    formError.classList.add('show');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'تسجيل الدخول';
  }
});
