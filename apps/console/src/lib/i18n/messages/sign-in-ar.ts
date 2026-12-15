export const signInArabicMessages: Readonly<Record<string, string>> = {
  'Sign in': 'تسجيل الدخول',
  'Welcome back': 'مرحبًا بعودتك',
  'Login to your account': 'سجّل الدخول إلى حسابك',
  Email: 'البريد الإلكتروني',
  'Your email': 'بريدك الإلكتروني',
  Password: 'كلمة المرور',
  'Your password': 'كلمة المرور',
  'Show password': 'إظهار كلمة المرور',
  'Hide password': 'إخفاء كلمة المرور',
  'Forgot your password?': 'هل نسيت كلمة المرور؟',
  Login: 'تسجيل الدخول',
  "Don't have an account?": 'ليس لديك حساب؟',
  'Sign up': 'أنشئ حسابًا',
  'Please enter a valid email address': 'أدخل عنوان بريد إلكتروني صالحًا',
  'Password is required': 'أدخل كلمة المرور',
  'By clicking continue, you agree to our': 'بالمتابعة، فإنك توافق على',
  'Terms of Service': 'شروط الخدمة',
  and: 'و',
  'Privacy Policy': 'سياسة الخصوصية',
  'Last used': 'آخر طريقة مستخدمة',
  Or: 'أو',
  'Or continue with': 'أو تابع باستخدام',
  'Sign in with Google': 'تسجيل الدخول باستخدام Google',
  'Login with GitHub': 'تسجيل الدخول باستخدام GitHub',
  'Login with GitLab': 'تسجيل الدخول باستخدام GitLab',
  'Login with Bitbucket': 'تسجيل الدخول باستخدام Bitbucket',
  'Sign in with SSO': 'تسجيل الدخول الموحّد',
  SSO: 'الدخول الموحّد',
  'Sign in with a passkey': 'تسجيل الدخول باستخدام مفتاح مرور',
  Passkey: 'مفتاح المرور',
  'Failed to initiate Google login': 'تعذّر بدء تسجيل الدخول باستخدام Google',
  'Failed to initiate GitHub login': 'تعذّر بدء تسجيل الدخول باستخدام GitHub',
  'Failed to initiate GitLab login': 'تعذّر بدء تسجيل الدخول باستخدام GitLab',
  'Failed to initiate Bitbucket login':
    'تعذّر بدء تسجيل الدخول باستخدام Bitbucket',
  'Signed in but could not open the console':
    'تم تسجيل الدخول، لكن تعذّر فتح لوحة التحكم',
  'Could not open MFA verification': 'تعذّر فتح التحقّق متعدد العوامل',
  'Failed to sign in': 'تعذّر تسجيل الدخول. حاول مرة أخرى.',
  'Failed to sign in with a passkey': 'تعذّر تسجيل الدخول باستخدام مفتاح مرور',
  'The email or password is incorrect.':
    'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  'Too many attempts. Try again later.': 'محاولات كثيرة. حاول مرة أخرى لاحقًا.',
  'That passkey is not recognized. It may have been removed from your account.':
    'مفتاح المرور غير معروف. ربما أُزيل من حسابك.',
  'The passkey sign-in expired. Please try again.':
    'انتهت مهلة تسجيل الدخول بمفتاح المرور. حاول مرة أخرى.',
  'Passkey sign-in is not available right now.':
    'تسجيل الدخول بمفتاح مرور غير متاح حاليًا.',
  'This account has been blocked.': 'هذا الحساب محظور.',
  'Passkeys are not set up for this domain.':
    'مفاتيح المرور غير مفعّلة لهذا النطاق.',
  'Your browser could not use a passkey. Please try again.':
    'تعذّر على متصفحك استخدام مفتاح المرور. حاول مرة أخرى.',
  'Creating demo user': 'جارٍ إنشاء مستخدم تجريبي',
  'Failed to create demo user': 'تعذّر إنشاء المستخدم التجريبي',
}

export function translateSignInArabic(text: string): string {
  return Object.hasOwn(signInArabicMessages, text)
    ? signInArabicMessages[text]
    : text
}
