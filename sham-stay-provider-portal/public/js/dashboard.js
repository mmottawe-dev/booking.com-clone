const SERVICE_TYPE_LABELS = {
  apartment: 'شقة مفروشة',
  hotel_room: 'غرفة فندقية',
  farm: 'مزرعة',
};

const STATUS_CONFIG = {
  pending: {
    iconId: 'iconPending',
    nicheClass: 'pending',
    title: 'طلبك قيد المراجعة',
    subtitle: 'فريق Sham Stay يراجع بياناتك حالياً، سيصلك إشعار فور اتخاذ القرار.',
    badgeClass: 'status-pending',
    badgeText: 'قيد المراجعة',
  },
  approved: {
    iconId: 'iconApproved',
    nicheClass: 'approved',
    title: 'تم قبول طلبك!',
    subtitle: 'مرحباً بك ضمن شبكة مزودي خدمة Sham Stay. سيتواصل معك فريقنا للخطوات التالية.',
    badgeClass: 'status-approved',
    badgeText: 'مقبول',
  },
  rejected: {
    iconId: 'iconRejected',
    nicheClass: 'rejected',
    title: 'نعتذر، تم رفض طلبك',
    subtitle: 'يمكنك مراجعة الملاحظة أدناه أو التواصل مع فريق الدعم لمزيد من التفاصيل.',
    badgeClass: 'status-rejected',
    badgeText: 'مرفوض',
  },
};

function setStatusIcon(iconId) {
  ['iconPending', 'iconApproved', 'iconRejected'].forEach((id) => {
    document.getElementById(id).hidden = id !== iconId;
  });
}

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleDateString('ar-SY', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  } catch (e) {
    return iso;
  }
}

function formatSize(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return `${bytes} بايت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} كيلوبايت`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} ميغابايت`;
}

// ---------- وثيقة الإثبات ----------

const docCard = document.getElementById('docCard');
const docEmpty = document.getElementById('docEmpty');
const docForm = document.getElementById('docForm');
const docSubmit = document.getElementById('docSubmit');
const docError = document.getElementById('docError');
const docSuccess = document.getElementById('docSuccess');

const documentField = initFileField({
  fieldSelector: '[data-field="document"]',
  inputId: 'document',
  dropId: 'fileDrop',
  titleId: 'fileDropTitle',
  hintId: 'fileDropHint',
  clearId: 'fileClear',
  defaultHint: 'JPG أو PNG أو WEBP أو PDF، بحد أقصى 5 ميغابايت',
});

// الزر يبقى معطّلاً حتى يُختار ملف صالح — لا فائدة من إتاحة الضغط على ملف
// نعرف مسبقاً أنه سيُرفض
function syncSubmitState() {
  docSubmit.disabled = !documentField.getFile() || !documentField.validate();
}

document.getElementById('document').addEventListener('change', syncSubmitState);

function renderDocument(doc) {
  if (doc) {
    docCard.style.display = 'flex';
    docEmpty.style.display = 'none';
    document.getElementById('docName').textContent = doc.originalName;
    document.getElementById('docMeta').textContent =
      `${formatSize(doc.size)} · رُفعت في ${formatDate(doc.uploadedAt)}`;
    docSubmit.textContent = 'استبدال الوثيقة';
  } else {
    docCard.style.display = 'none';
    docEmpty.style.display = 'block';
    docSubmit.textContent = 'رفع الوثيقة';
  }
}

docForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  docError.classList.remove('show');
  docSuccess.classList.remove('show');

  const file = documentField.getFile();
  if (!file || !documentField.validate()) return;

  const body = new FormData();
  body.append('document', file);

  const label = docSubmit.textContent;
  docSubmit.disabled = true;
  docSubmit.innerHTML = '<span class="spinner"></span> جارٍ الرفع...';

  try {
    const res = await fetch('/api/me/document', { method: 'POST', body });
    if (res.status === 401) {
      window.location.href = '/login.html';
      return;
    }
    const result = await res.json();

    if (!res.ok || !result.ok) {
      const message =
        (result.errors && result.errors.document) || result.message || 'تعذّر رفع الوثيقة.';
      docError.textContent = message;
      docError.classList.add('show');
      docSubmit.textContent = label;
      return;
    }

    documentField.reset();
    renderDocument(result.document);
    // رابط العرض يشير لنفس المسار دائماً — نضيف طابعاً زمنياً حتى لا يعرض
    // المتصفح نسخة مخزّنة من الوثيقة القديمة
    document.getElementById('docViewLink').href = `/api/me/document?v=${Date.now()}`;
    docSuccess.textContent = 'تم رفع الوثيقة بنجاح.';
    docSuccess.classList.add('show');
  } catch (err) {
    docError.textContent = 'تعذّر الاتصال بالخادم. حاول مجدداً.';
    docError.classList.add('show');
    docSubmit.textContent = label;
  } finally {
    syncSubmitState();
  }
});

async function loadStatus() {
  try {
    const res = await fetch('/api/me');
    if (res.status === 401) {
      window.location.href = '/login.html';
      return;
    }
    const result = await res.json();
    if (!result.ok) {
      window.location.href = '/login.html';
      return;
    }

    const p = result.provider;
    const cfg = STATUS_CONFIG[p.status] || STATUS_CONFIG.pending;

    document.getElementById('statusNiche').className = `status-niche ${cfg.nicheClass}`;
    setStatusIcon(cfg.iconId);
    document.getElementById('statusTitle').textContent = cfg.title;
    document.getElementById('statusSubtitle').textContent = cfg.subtitle;
    const badge = document.getElementById('statusBadge');
    badge.textContent = cfg.badgeText;
    badge.className = `status-badge ${cfg.badgeClass}`;

    document.getElementById('sFullName').textContent = p.fullName;
    document.getElementById('sPhone').textContent = p.phone;
    document.getElementById('sEmail').textContent = p.email;
    document.getElementById('sCity').textContent = p.city;
    document.getElementById('sServiceType').textContent =
      SERVICE_TYPE_LABELS[p.serviceType] || p.serviceType;
    document.getElementById('sUnitsCount').textContent = p.unitsCount || '—';
    document.getElementById('sCreatedAt').textContent = formatDate(p.createdAt);

    if (p.adminNote) {
      document.getElementById('adminNoteWrap').style.display = 'block';
      document.getElementById('sAdminNote').textContent = p.adminNote;
    }

    renderDocument(p.document);

    document.getElementById('loadingState').style.display = 'none';
    document.getElementById('content').style.display = 'block';
  } catch (err) {
    console.error(err);
  }
}

document.getElementById('logoutLink').addEventListener('click', async (e) => {
  e.preventDefault();
  await fetch('/api/logout', { method: 'POST' });
  window.location.href = '/login.html';
});

loadStatus();
