const SERVICE_TYPE_LABELS = {
  apartment: 'شقة مفروشة',
  hotel_room: 'غرفة فندقية',
  farm: 'مزرعة',
};

const STATUS_LABELS = {
  pending: 'قيد المراجعة',
  approved: 'مقبول',
  rejected: 'مرفوض',
};

const STATUS_CLASSES = {
  pending: 'status-pending',
  approved: 'status-approved',
  rejected: 'status-rejected',
};

// الإجراءات المتاحة لكل حالة — مصدر واحد يخدم الجدول ونافذة التفاصيل معاً
const ACTIONS = [
  { status: 'approved', label: 'قبول', className: 'btn-success' },
  { status: 'rejected', label: 'رفض', className: 'btn-danger' },
  { status: 'pending', label: 'إعادة للمراجعة', className: 'btn-outline' },
];

let allProviders = [];
let pendingAction = null; // { id, status }
let lastFocusedElement = null;

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleDateString('ar-SY', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch (e) {
    return iso;
  }
}

function formatDateTime(iso) {
  try {
    return new Date(iso).toLocaleString('ar-SY', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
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

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

async function checkSession() {
  const res = await fetch('/api/admin/session');
  const result = await res.json();
  if (!result.ok || !result.isAdmin) {
    window.location.href = '/admin-login.html';
  }
}

async function loadProviders() {
  const status = document.getElementById('statusFilter').value;
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await fetch(`/api/admin/providers${qs}`);
  if (res.status === 401) {
    window.location.href = '/admin-login.html';
    return;
  }
  const result = await res.json();
  allProviders = result.providers || [];
  render();
}

// ---------- الجدول ----------

const DOC_ICON = `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
  <path d="M9.5 1.5h-5a1.5 1.5 0 0 0-1.5 1.5v10a1.5 1.5 0 0 0 1.5 1.5h7a1.5 1.5 0 0 0 1.5-1.5V5L9.5 1.5Z"
        stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
  <path d="M9.5 1.5V5H13" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
</svg>`;

function render() {
  const search = document.getElementById('searchBox').value.trim().toLowerCase();
  const body = document.getElementById('providersBody');
  const empty = document.getElementById('emptyState');
  body.innerHTML = '';

  const filtered = allProviders.filter((p) => {
    if (!search) return true;
    return (
      p.fullName.toLowerCase().includes(search) ||
      p.email.toLowerCase().includes(search) ||
      p.phone.toLowerCase().includes(search)
    );
  });

  if (filtered.length === 0) {
    empty.style.display = 'block';
    return;
  }
  empty.style.display = 'none';

  filtered.forEach((p) => {
    const tr = document.createElement('tr');
    const docCell = p.document
      ? `<span class="doc-chip">${DOC_ICON} مرفقة</span>`
      : `<span class="doc-chip missing">—</span>`;

    tr.innerHTML = `
      <td>${escapeHtml(p.fullName)}</td>
      <td>${escapeHtml(p.phone)}</td>
      <td>${escapeHtml(p.email)}</td>
      <td>${escapeHtml(p.city)}</td>
      <td>${escapeHtml(SERVICE_TYPE_LABELS[p.serviceType] || p.serviceType)}</td>
      <td>${escapeHtml(formatDate(p.createdAt))}</td>
      <td><span class="status-badge ${STATUS_CLASSES[p.status] || ''}">${escapeHtml(STATUS_LABELS[p.status] || p.status)}</span></td>
      <td>${docCell}</td>
      <td></td>
    `;
    const actionsCell = tr.querySelector('td:last-child');

    // "تفاصيل" أولاً: المراجعة تبدأ بقراءة الطلب لا بالحكم عليه
    const detailBtn = document.createElement('button');
    detailBtn.className = 'btn btn-ghost btn-sm';
    detailBtn.textContent = 'تفاصيل';
    detailBtn.style.marginInlineEnd = '6px';
    detailBtn.onclick = () => openDetail(p.id, detailBtn);
    actionsCell.appendChild(detailBtn);

    ACTIONS.filter((a) => a.status !== p.status).forEach((action) => {
      const btn = document.createElement('button');
      btn.className = `btn ${action.className} btn-sm`;
      btn.textContent = action.label;
      btn.style.marginInlineEnd = '6px';
      btn.onclick = () => openStatusModal(p.id, action.status, btn);
      actionsCell.appendChild(btn);
    });

    body.appendChild(tr);
  });
}

// ---------- نافذة التفاصيل ----------

const detailModal = document.getElementById('detailModal');

async function openDetail(id, trigger) {
  lastFocusedElement = trigger || null;
  try {
    // نجلب السجل من جديد بدل الاعتماد على نسخة الجدول — قد يكون أدمن آخر
    // قد غيّر الحالة منذ آخر تحميل
    const res = await fetch(`/api/admin/providers/${id}`);
    if (res.status === 401) {
      window.location.href = '/admin-login.html';
      return;
    }
    const result = await res.json();
    if (!result.ok) {
      alert(result.message || 'تعذّر تحميل تفاصيل الطلب.');
      return;
    }
    fillDetail(result.provider);
    detailModal.classList.add('show');
    document.getElementById('detailClose').focus();
  } catch (err) {
    alert('تعذّر الاتصال بالخادم.');
  }
}

function fillDetail(p) {
  const serviceLabel = SERVICE_TYPE_LABELS[p.serviceType] || p.serviceType;

  document.getElementById('detailName').textContent = p.fullName;
  document.getElementById('detailSubtitle').textContent = `${serviceLabel} · ${p.city}`;

  const phoneLink = document.getElementById('detailPhone');
  phoneLink.textContent = p.phone;
  phoneLink.href = `tel:${p.phone}`;

  const emailLink = document.getElementById('detailEmail');
  emailLink.textContent = p.email;
  emailLink.href = `mailto:${p.email}`;

  document.getElementById('detailCity').textContent = p.city;
  document.getElementById('detailServiceType').textContent = serviceLabel;
  document.getElementById('detailUnits').textContent = p.unitsCount || '—';
  document.getElementById('detailCreatedAt').textContent = formatDateTime(p.createdAt);
  document.getElementById('detailUpdatedAt').textContent = formatDateTime(p.updatedAt);

  const statusBadge = document.getElementById('detailStatus');
  statusBadge.textContent = STATUS_LABELS[p.status] || p.status;
  statusBadge.className = `status-badge ${STATUS_CLASSES[p.status] || ''}`;

  const description = document.getElementById('detailDescription');
  description.textContent = p.description || 'لم يكتب المزوّد وصفاً.';
  description.classList.toggle('empty', !p.description);
  description.classList.toggle('longtext', Boolean(p.description));

  renderDetailDocument(p);

  const noteWrap = document.getElementById('detailNoteWrap');
  if (p.adminNote) {
    noteWrap.style.display = 'block';
    document.getElementById('detailNote').textContent = p.adminNote;
  } else {
    noteWrap.style.display = 'none';
  }

  renderDetailActions(p);
}

function renderDetailDocument(p) {
  const card = document.getElementById('detailDocCard');
  const preview = document.getElementById('detailDocPreview');
  const emptyMsg = document.getElementById('detailDocEmpty');

  if (!p.document) {
    card.style.display = 'none';
    preview.style.display = 'none';
    preview.removeAttribute('src');
    emptyMsg.style.display = 'block';
    return;
  }

  emptyMsg.style.display = 'none';
  card.style.display = 'flex';
  document.getElementById('detailDocName').textContent = p.document.originalName;
  document.getElementById('detailDocMeta').textContent =
    `${formatSize(p.document.size)} · رُفعت في ${formatDate(p.document.uploadedAt)}`;

  const url = `/api/admin/providers/${p.id}/document`;
  document.getElementById('detailDocLink').href = url;

  // الصور تُعاين مباشرة داخل النافذة — ملفات PDF تُفتح بزر "فتح" فقط
  if (String(p.document.mimeType).startsWith('image/')) {
    preview.src = url;
    preview.style.display = 'block';
  } else {
    preview.style.display = 'none';
    preview.removeAttribute('src');
  }
}

function renderDetailActions(p) {
  const footer = document.getElementById('detailActions');
  footer.innerHTML = '';

  const closeBtn = document.createElement('button');
  closeBtn.className = 'btn btn-ghost btn-sm';
  closeBtn.textContent = 'إغلاق';
  closeBtn.onclick = closeDetail;
  footer.appendChild(closeBtn);

  ACTIONS.filter((a) => a.status !== p.status).forEach((action) => {
    const btn = document.createElement('button');
    btn.className = `btn ${action.className} btn-sm`;
    btn.textContent = action.label;
    btn.onclick = () => openStatusModal(p.id, action.status, btn);
    footer.appendChild(btn);
  });
}

function closeDetail() {
  detailModal.classList.remove('show');
  // نوقف تحميل الصورة ونفرّغها حتى لا تبقى وثيقة مزوّد في الذاكرة
  const preview = document.getElementById('detailDocPreview');
  preview.removeAttribute('src');
  preview.style.display = 'none';
  if (lastFocusedElement && document.contains(lastFocusedElement)) {
    lastFocusedElement.focus();
  }
  lastFocusedElement = null;
}

document.getElementById('detailClose').addEventListener('click', closeDetail);
detailModal.addEventListener('click', (e) => {
  if (e.target === detailModal) closeDetail();
});

// ---------- نافذة تأكيد تغيير الحالة ----------

const statusModal = document.getElementById('statusModal');

function openStatusModal(id, status, trigger) {
  pendingAction = { id, status };
  if (trigger) lastFocusedElement = trigger;
  document.getElementById('modalTitle').textContent =
    status === 'approved'
      ? 'تأكيد قبول الطلب'
      : status === 'rejected'
      ? 'تأكيد رفض الطلب'
      : 'إعادة الطلب لقيد المراجعة';
  document.getElementById('modalNote').value = '';
  statusModal.classList.add('show');
  document.getElementById('modalNote').focus();
}

function closeStatusModal() {
  pendingAction = null;
  statusModal.classList.remove('show');
}

document.getElementById('modalCancel').addEventListener('click', closeStatusModal);
statusModal.addEventListener('click', (e) => {
  if (e.target === statusModal) closeStatusModal();
});

// Escape يغلق النافذة العليا فقط (نافذة التأكيد تعلو نافذة التفاصيل)
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (statusModal.classList.contains('show')) closeStatusModal();
  else if (detailModal.classList.contains('show')) closeDetail();
});

document.getElementById('modalConfirm').addEventListener('click', async () => {
  if (!pendingAction) return;
  const note = document.getElementById('modalNote').value;
  const confirmBtn = document.getElementById('modalConfirm');
  const { id } = pendingAction;
  const wasDetailOpen = detailModal.classList.contains('show');
  confirmBtn.disabled = true;
  confirmBtn.innerHTML = '<span class="spinner"></span>';

  try {
    const res = await fetch(`/api/admin/providers/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: pendingAction.status, adminNote: note }),
    });
    if (res.status === 401) {
      window.location.href = '/admin-login.html';
      return;
    }
    const result = await res.json();
    if (result.ok) {
      closeStatusModal();
      // نافذة التفاصيل إن كانت مفتوحة تُحدَّث بالسجل الجديد بدل أن تُغلق،
      // فالمراجع قد يريد قراءة بقية البيانات بعد اتخاذ القرار
      if (wasDetailOpen) fillDetail(result.provider);
      loadProviders();
    } else {
      alert(result.message || 'تعذّر تحديث الحالة.');
    }
  } catch (err) {
    alert('تعذّر الاتصال بالخادم.');
  } finally {
    confirmBtn.disabled = false;
    confirmBtn.textContent = 'تأكيد';
  }
});

document.getElementById('statusFilter').addEventListener('change', loadProviders);
document.getElementById('searchBox').addEventListener('input', render);

document.getElementById('logoutLink').addEventListener('click', async (e) => {
  e.preventDefault();
  await fetch('/api/admin/logout', { method: 'POST' });
  window.location.href = '/admin-login.html';
});

checkSession().then(loadProviders);
