const labels = {
  en: {
    title: 'How was your experience?',
    hint: 'Choose a rating from 1 to 5.',
    comment: 'Comment (optional)',
    privacy: 'Leave out private information.',
    send: 'Send feedback',
    sending: 'Sending…',
    thanks: 'Thank you for your feedback.',
    login: 'Please sign in first.',
    closed: 'Feedback is currently closed.',
    later: 'Too many requests. Please try again later.',
    failed: 'Could not send feedback. Try again.',
  },
  ar: {
    title: 'كيف كانت تجربتك؟',
    hint: 'اختر تقييمًا من ١ إلى ٥.',
    comment: 'تعليق اختياري',
    privacy: 'تجنّب كتابة معلومات خاصة.',
    send: 'إرسال الملاحظة',
    sending: 'جارٍ الإرسال…',
    thanks: 'شكرًا لمشاركتنا رأيك.',
    login: 'سجّل الدخول أولًا.',
    closed: 'استقبال الملاحظات متوقّف حاليًا.',
    later: 'تجاوزت الحد المسموح للمحاولات. حاول لاحقًا.',
    failed: 'تعذّر إرسال الملاحظة. حاول مجددًا.',
  },
}
export type WidgetLanguage = keyof typeof labels

function jsString(value: string) {
  return JSON.stringify(value).replaceAll('<', '\\u003c')
}

export function feedbackWidget(
  endpoint: string,
  projectId: string,
  language: WidgetLanguage,
  preview = false,
) {
  const copy = labels[language]
  const style = `<style>
.aw-feedback { color-scheme: light dark; color: CanvasText; background: Canvas; font: 15px/1.5 system-ui,sans-serif; padding: 16px; box-sizing: border-box; border: 1px solid #8886; border-radius: 14px; max-width: 430px; }
.aw-feedback fieldset { border: 0; min-width: 0; margin: 0; padding: 0; }
.aw-feedback legend { font-size: 1.1em; font-weight: 600; padding: 0; }
.aw-feedback small { display: block; margin-block: 4px 12px; }
.aw-feedback .ratings { display: flex; gap: 5px; margin-bottom: 14px; direction: ltr; }
.aw-feedback .ratings label { position: relative; flex: 1; cursor: pointer; }
.aw-feedback input { position: absolute; opacity: 0; }
.aw-feedback span { display: block; text-align: center; line-height: 42px; border: 1px solid #8888; border-radius: 8px; }
.aw-feedback input:checked + span, .aw-feedback button { color: white; background: #3155b7; }
.aw-feedback input:focus-visible + span { outline: 2px solid currentColor; outline-offset: 2px; }
.aw-feedback textarea, .aw-feedback button { display: block; font: inherit; padding: 8px; width: 100%; box-sizing: border-box; border-radius: 8px; }
.aw-feedback textarea { margin-top: 5px; border: 1px solid #8888; }
.aw-feedback button { border: 0; cursor: pointer; min-height: 44px; }
.aw-feedback button:disabled { cursor: wait; }
.aw-feedback [role=status]:not(:empty) { margin-top: 12px; }
</style>`
  const options = [1, 2, 3, 4, 5]
    .map(
      (rating) =>
        `<label><input type="radio" name="rating" value="${rating}" required><span>${rating} ★</span></label>`,
    )
    .join('\n      ')
  const form = `<form class="aw-feedback" lang="${language}" dir="${language === 'ar' ? 'rtl' : 'ltr'}">
  <fieldset>
    <legend>${copy.title}</legend>
    <small>${copy.hint}</small>
    <div class="ratings">
      ${options}
    </div>
    <label>${copy.comment}<textarea rows="2" dir="auto" maxlength="1000"></textarea></label>
    <small>${copy.privacy}</small>
    <button type="submit" disabled>${copy.send}</button>
  </fieldset>
  <div role="status"></div>
</form>`
  if (preview) return style + '\n' + form
  const url = new URL(endpoint.replace(/\/$/, '') + '/project-feedback')
  return (
    style +
    '\n' +
    form +
    `
<script>
(() => {
  const form = document.currentScript.previousElementSibling;
  const submit = form.querySelector('button');
  const status = form.querySelector('[role=status]');
  const fields = form.querySelector('fieldset');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled || !form.reportValidity()) return;
    const rating = Number(form.querySelector('input:checked').value);
    const comment = form.querySelector('textarea').value.trim();
    submit.disabled = true;
    status.textContent = ${jsString(copy.sending)};
    try {
      const response = await fetch(${jsString(url.href)}, {
        method: 'POST',
        credentials: 'include',
        headers: {'X-Appwrite-Project': ${jsString(projectId)}, 'Content-Type': 'application/json'},
        body: JSON.stringify({rating, comment})
      });
      if (response.status === 201) {
        fields.hidden = true;
        form.reset();
        status.textContent = ${jsString(copy.thanks)};
        return;
      }
      status.textContent = ({
        401: ${jsString(copy.login)}, 403: ${jsString(copy.closed)}, 429: ${jsString(copy.later)}
      })[response.status] || ${jsString(copy.failed)};
    } catch {
      status.textContent = ${jsString(copy.failed)};
    }
    submit.disabled = false;
  });
  submit.disabled = false;
})();
</script>`
  )
}
