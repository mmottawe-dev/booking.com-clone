const form = document.getElementById('adminLoginForm');
const submitBtn = document.getElementById('submitBtn');
const formError = document.getElementById('formError');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  formError.classList.remove('show');

  const username = document.getElementById('username').value;
  const password = document.getElementById('password').value;

  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span class="spinner"></span> جارٍ الدخول...';

  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const result = await res.json();

    if (!res.ok || !result.ok) {
      formError.textContent = result.message || 'بيانات الدخول غير صحيحة.';
      formError.classList.add('show');
      return;
    }

    window.location.href = '/admin-dashboard.html';
  } catch (err) {
    formError.textContent = 'تعذّر الاتصال بالخادم. حاول مجدداً.';
    formError.classList.add('show');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'دخول';
  }
});
