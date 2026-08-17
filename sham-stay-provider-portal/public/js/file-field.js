// سلوك حقل رفع الوثيقة — مشترك بين نموذج التسجيل ولوحة المزود.
// يتحقق من الحجم والصيغة في المتصفح لإعطاء ردّ فوري؛ الخادم يعيد الفحص
// نفسه (ويفحص توقيع الملف الحقيقي) لأن فحص المتصفح لا يُوثق به.

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const ALLOWED_LABEL = 'JPG أو PNG أو WEBP أو PDF، بحجم أقصاه 5 ميغابايت';

function formatFileSize(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return `${bytes} بايت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} كيلوبايت`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} ميغابايت`;
}

/**
 * يربط حقل ملف بلوح الإفلات الخاص به.
 *
 * @returns {{ getFile: () => File|null, reset: () => void, validate: () => boolean }}
 */
function initFileField({
  fieldSelector,
  inputId,
  dropId,
  titleId,
  hintId,
  clearId,
  defaultTitle = 'اختر ملفاً أو اسحبه إلى هنا',
  defaultHint = `${ALLOWED_LABEL}`,
}) {
  const field = document.querySelector(fieldSelector);
  const input = document.getElementById(inputId);
  const drop = document.getElementById(dropId);
  const title = document.getElementById(titleId);
  const hint = document.getElementById(hintId);
  const clearBtn = document.getElementById(clearId);
  const errorMsg = field ? field.querySelector('.error-msg') : null;

  if (!field || !input || !drop) return { getFile: () => null, reset: () => {}, validate: () => true };

  function setError(message) {
    field.classList.add('error');
    if (errorMsg) errorMsg.textContent = message;
  }

  function clearError() {
    field.classList.remove('error');
    if (errorMsg) errorMsg.textContent = '';
  }

  function reset() {
    input.value = '';
    title.textContent = defaultTitle;
    title.classList.remove('has-file');
    hint.textContent = defaultHint;
    clearBtn.hidden = true;
    clearError();
  }

  // يفحص الملف المختار ويحدّث نص اللوح. يعيد false إن رُفض الملف.
  function validate() {
    const file = input.files && input.files[0];
    if (!file) {
      clearError();
      return true; // الحقل اختياري
    }
    if (!ALLOWED_MIME.includes(file.type)) {
      setError(`صيغة الملف غير مدعومة. المسموح: ${ALLOWED_LABEL}.`);
      return false;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError('حجم الملف كبير جداً. الحد الأقصى 5 ميغابايت.');
      return false;
    }
    clearError();
    return true;
  }

  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    if (!file) {
      reset();
      return;
    }
    title.textContent = file.name;
    title.classList.add('has-file');
    hint.textContent = formatFileSize(file.size);
    clearBtn.hidden = false;
    validate();
  });

  clearBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    reset();
  });

  // السحب والإفلات — الملف يُسند لحقل الإدخال نفسه حتى يبقى مصدر الحقيقة واحداً
  ['dragenter', 'dragover'].forEach((type) => {
    drop.addEventListener(type, (e) => {
      e.preventDefault();
      drop.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach((type) => {
    drop.addEventListener(type, (e) => {
      e.preventDefault();
      drop.classList.remove('dragover');
    });
  });
  drop.addEventListener('drop', (e) => {
    const dropped = e.dataTransfer && e.dataTransfer.files;
    if (dropped && dropped.length > 0) {
      input.files = dropped;
      input.dispatchEvent(new Event('change'));
    }
  });

  return {
    getFile: () => (input.files && input.files[0]) || null,
    reset,
    validate,
    setError,
  };
}
