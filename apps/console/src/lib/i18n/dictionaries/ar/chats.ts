export const chatStrings: Record<string, string> = {
  'Chat API': 'واجهة برمجة المحادثات',
  Chats: 'المحادثات',
  'Add direct and group conversations to your own app. Your app controls the interface and Appwrite stores the messages.':
    'أضف المحادثات الفردية والجماعية إلى تطبيقك. صمّم واجهة المحادثة في تطبيقك واترك تخزين الرسائل لـ Appwrite.',
  'Chat API enabled': 'خدمة المحادثات مفعّلة',
  'Chat API paused': 'خدمة المحادثات متوقفة',
  'Enable Chat API': 'تفعيل خدمة المحادثات',
  'Pause Chat API': 'إيقاف خدمة المحادثات',
  'Only signed-in project users can participate. Pausing stops access and preserves existing messages.':
    'تقتصر المشاركة على مستخدمي المشروع المسجّلين. يوقف التعطيل الوصول إلى المحادثات مع الاحتفاظ بالرسائل.',
  'Connect your application': 'ربط تطبيقك',
  'WebSocket endpoint': 'رابط الاتصال اللحظي WebSocket',
  'Use WebSocket for live events and REST to send messages and fetch history. Omit roomId to follow all your conversations. Call stop() on sign-out.':
    'استقبل الأحداث فورًا عبر WebSocket، واستخدم REST لإرسال الرسائل وجلب السجل. لمتابعة جميع محادثاتك احذف roomId من خيارات الاشتراك. عند تسجيل الخروج استدعِ stop().',
  'Chat endpoint': 'رابط واجهة المحادثات',
  'Integration example': 'مثال على الربط',
  'Download OpenAPI': 'تنزيل OpenAPI',
  'Download JavaScript client': 'تنزيل ملف الربط JavaScript',
  'Browser session': 'جلسة المتصفح',
  'Save the client next to your script. Sign in with Appwrite Auth, then replace OTHER_USER_ID with another user ID in this project.':
    'ضع ملف الربط بجانب ملف الكود في تطبيقك. سجّل الدخول عبر Appwrite Auth ثم استبدل OTHER_USER_ID بمعرّف مستخدم آخر في المشروع.',
  'Register your web app as a platform and allow session cookies. For cross-site requests with blocked cookies, use JWT.':
    'أضف موقعك إلى منصات المشروع واسمح بملفات تعريف ارتباط الجلسة. إذا حظر المتصفح إرسالها بين المواقع فاستخدم JWT.',
  'Use the signed-in Appwrite Account instance as account. Provide a fresh user JWT when the token expires.':
    'يشير account إلى كائن Appwrite Account للمستخدم المسجّل. جدّد رمز JWT عند انتهاء صلاحيته.',
  'Set USER_JWT to a temporary token from the signed-in app user. This example lists their conversations.':
    'ضع في USER_JWT رمزًا مؤقتًا للمستخدم المسجّل في تطبيقك. يعرض هذا المثال قائمة محادثاته.',
  'Never embed a project API key in your app. Only participants can read their conversations.':
    'لا تضع مفتاح المشروع السري في تطبيقك. تقتصر قراءة المحادثة على المشاركين فيها.',
  'Copy example': 'نسخ المثال',
  'API documentation': 'توثيق الواجهة البرمجية',
}
