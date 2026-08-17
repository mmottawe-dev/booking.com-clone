// يكشف الأقسام تدريجياً عند التمرير — حركة واحدة موثّقة، لا تأثيرات متناثرة.
(function () {
  var targets = document.querySelectorAll('.reveal, .reveal-stagger');
  if (!('IntersectionObserver' in window) || targets.length === 0) {
    targets.forEach(function (t) { t.classList.add('in-view'); });
    return;
  }
  var observer = new IntersectionObserver(
    function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15, rootMargin: '0px 0px -8% 0px' }
  );
  targets.forEach(function (t) { observer.observe(t); });

  // شبكة أمان: أي قسم لم يُكشف خلال ثوانٍ قليلة (تمرير سريع، قفز مباشر عبر
  // رابط، أو فشل المراقب) يظهر تلقائياً — المحتوى لا يبقى مخفياً أبداً.
  window.setTimeout(function () {
    targets.forEach(function (t) { t.classList.add('in-view'); });
  }, 2500);
})();
