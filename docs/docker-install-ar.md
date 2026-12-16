# تثبيت نسخة Appwrite المعدّلة باستخدام Docker

يبني هذا الدليل الخادم ولوحة التحكم من مستودع `H07739/appwrite` حتى تظهر تعديلات هذه النسخة. تشمل الإضافات دعم العربية واتجاه الكتابة من اليمين إلى اليسار في واجهات لوحة التحكم، وإرسال البريد من حساب Gmail شخصي، وإرسال الرسائل النصية عبر جلسة واتساب ويب مرتبطة.

## 1. تجهيز الخادم

استخدم خادم Linux ثبّت عليه Git وOpenSSL وDocker Engine وملحقي Buildx وCompose. تحتاج الأمثلة إلى Docker Compose 2.24.4 أو أحدث، وإلى صلاحية تشغيل أوامر Docker. يستغرق البناء الأول وقتًا لأنه يترجم مكوّنات الخادم ويبني لوحة التحكم. نفّذ الأوامر التالية في Bash. [تثبيت Docker على Ubuntu](https://docs.docker.com/engine/install/ubuntu/) · [دمج ملفات Compose](https://docs.docker.com/reference/compose-file/merge/)

```bash
docker version
docker compose version
docker buildx version

git clone https://github.com/H07739/appwrite.git
cd appwrite
```

## 2. إعداد بيئة التثبيت الأول

أنشئ ملف الإعدادات خارج المستودع. عند إعادة البناء أو التحديث، استخدم الملف نفسه حتى تبقى مفاتيح التشفير وكلمات مرور قواعد البيانات متوافقة مع البيانات الموجودة.

```bash
umask 077
config_dir="$HOME/.config/appwrite-fork"
mkdir -p "$config_dir"

if [ ! -e "$config_dir/appwrite.env" ]; then
  git show HEAD:.env > "$config_dir/appwrite.env"
  sed -i \
    -e 's/^_APP_ENV=.*/_APP_ENV=production/' \
    -e 's/^_APP_DOMAIN=.*/_APP_DOMAIN=localhost/' \
    -e 's/^_APP_CONSOLE_DOMAIN=.*/_APP_CONSOLE_DOMAIN=localhost/' \
    -e 's/^_APP_CONSOLE_HOSTNAMES=.*/_APP_CONSOLE_HOSTNAMES=localhost/' \
    -e 's|^_APP_CONSOLE_URL=.*|_APP_CONSOLE_URL=http://localhost:8080|' \
    -e 's/^_APP_CONSOLE_WHITELIST_ROOT=.*/_APP_CONSOLE_WHITELIST_ROOT=enabled/' \
    -e 's/^_APP_SMTP_HOST=.*/_APP_SMTP_HOST=/' \
    "$config_dir/appwrite.env"

  for name in _APP_OPENSSL_KEY_V1 _APP_EXECUTOR_SECRET _APP_JOBS_SECRET \
      _APP_NOTIFICATIONS_TRACKING_SECRET _APP_DB_PASS _APP_DB_ROOT_PASS _APP_USAGE_PASS; do
    value="$(openssl rand -hex 32)"
    sed -i "s/^${name}=.*/${name}=${value}/" "$config_dir/appwrite.env"
  done

  printf '\n_APP_IMAGE=appwrite-fork/backend\n_APP_VERSION=local\n' \
    >> "$config_dir/appwrite.env"
fi
```

## 3. بناء الصور وتشغيل Appwrite

من جذر المستودع أنشئ ملف Compose التالي. يستخدم الملف صورًا مبنية من ملفات هذه النسخة للخادم ولوحة التحكم والعمال التابعين لها، ويحتفظ بإعدادات الشبكة والتخزين من [ملف Compose الأساسي](../docker-compose.yml). يبدأ الوصول من جهاز الخادم نفسه عبر المنفذ 8080.

```bash
cat > compose.fork.yml <<'YAML'
services:
  traefik:
    ports: !override
      - "127.0.0.1:8080:80"

  appwrite:
    build:
      context: .
      target: production
      args:
        VERSION: dev

  appwrite-console:
    image: appwrite-fork/console:local
    build:
      context: ./apps/console
      args:
        SITES_PRERENDER_SCOPE: none

  appwrite-task-stats-resources:
    build:
      context: .
      dockerfile: apps/task-stats-resources/Dockerfile
      target: production

  appwrite-worker-executions:
    build:
      context: .
      dockerfile: apps/worker-executions/Dockerfile
      target: production

  appwrite-worker-functions:
    build:
      context: .
      dockerfile: apps/worker-functions/Dockerfile
      target: production

  appwrite-worker-mails:
    build:
      context: .
      dockerfile: apps/worker-mails/Dockerfile
      target: production

  appwrite-worker-webhooks:
    build:
      context: .
      dockerfile: apps/worker-webhooks/Dockerfile
      target: production
YAML
```

عرّف أمر `aw` في الجلسة الحالية. يستخدم الأمر ملفَي Compose المذكورين لتحميل إعدادات البناء والتشغيل في هذا الدليل.

```bash
aw() {
  docker compose --env-file "$HOME/.config/appwrite-fork/appwrite.env" \
    -p appwrite -f docker-compose.yml -f compose.fork.yml "$@"
}

aw config --quiet

aw --parallel 1 build appwrite appwrite-console appwrite-task-stats-resources \
  appwrite-worker-executions appwrite-worker-functions appwrite-worker-mails \
  appwrite-worker-webhooks
```

بعد نجاح بناء كل الصور، شغّل الخدمات وتحقّق من جاهزية الخادم.

```bash
aw up -d --wait --wait-timeout 300
aw ps
curl -fsS http://localhost:8080/v1/health/version
```

افتح `http://localhost:8080/console` وأنشئ حساب الإدارة الأول ثم مشروعًا جديدًا. لتغيير لغة الواجهة اختر **Language ← العربية** من قائمة الحساب. إذا كان Docker يعمل على خادم بعيد وتريد الوصول إليه من جهازك عبر SSH، افتح النفق التالي واتركه يعمل، ثم استخدم عنوان `http://localhost:8080/console` نفسه في متصفحك. يحتاج النفق إلى منفذ 8080 شاغر على جهازك. [توجيه المنافذ عبر SSH](https://man.openbsd.org/ssh#L)

```bash
ssh -N -L 8080:127.0.0.1:8080 ubuntu@SERVER_IP
```

### الوصول المباشر إلى لوحة التحكم عبر IP عام

جهّز شهادة TLS موثوقة تشمل عنوان IP العام نفسه. إذا استخدمت Let's Encrypt، رتّب تجديد الشهادة القصيرة الصلاحية وتحديث الملفات التي يقرأها Traefik. [إصدار شهادات IP باستخدام Certbot](https://letsencrypt.org/2026/03/11/shorter-certs-certbot)

1. اضبط `_APP_DOMAIN` و`_APP_CONSOLE_DOMAIN` و`_APP_CONSOLE_HOSTNAMES` في ملف البيئة على عنوان IP. اضبط أيضًا `_APP_CONSOLE_URL=https://SERVER_IP` و`_APP_OPTIONS_FORCE_HTTPS=enabled`، مع استبدال `SERVER_IP` بعنوان خادمك.
2. ضع `fullchain.pem` و`privkey.pem` داخل `$HOME/.config/appwrite-fork/tls`، وأنشئ بجانب مجلد `tls` ملفًا اسمه `ip-tls.yml` بالمحتوى التالي. تستخدم Traefik الشهادة الافتراضية أيضًا عندما لا يرسل العميل اسم مضيف أثناء الاتصال. [إعداد TLS في Traefik](https://doc.traefik.io/traefik/reference/dynamic-configuration/file/)

   ```yaml
   tls:
     stores:
       default:
         defaultCertificate:
           certFile: /run/appwrite-ip-tls/fullchain.pem
           keyFile: /run/appwrite-ip-tls/privkey.pem
   ```

3. استبدل قسم `traefik` في `compose.fork.yml` بالمقطع التالي، واترك بقية الخدمات كما هي.

   ```yaml
   traefik:
     ports: !override
       - "443:443"
     volumes:
       - "${HOME}/.config/appwrite-fork/tls:/run/appwrite-ip-tls:ro"
       - "${HOME}/.config/appwrite-fork/ip-tls.yml:/storage/config/ip-tls.yml:ro"
   ```

4. افتح TCP 443 في جدار الحماية أو قواعد مزوّد الخادم، ثم نفّذ `aw up -d` وافتح `https://SERVER_IP/console`. أبقِ قواعد البيانات وخدمة واتساب على شبكة Docker الداخلية.

### نطاق المؤسسة ونطاقات المشاريع

من **المؤسسة ← النطاقات** احفظ نطاق المؤسسة، مثل `example.com`. أضف سجل TXT المعروض في لوحة التحكم عند مزوّد DNS ثم اضغط **تحقّق**.

من **المشروع ← الإعدادات ← النطاقات ← إضافة نطاق** اختر **نطاق مخصّص** وأدخل اسمًا كاملًا مثل `api.example.net`، أو اختر **نطاق فرعي من المؤسسة** وأدخل اسمًا مثل `api` ليصبح عنوان المشروع `api.example.com`. يحتاج كل عنوان إلى سجلات التوجيه التي يعرضها Appwrite، وإلى شهادة HTTPS تغطيه عند استخدام وكيل عكسي خارجي. تغيير نطاق المؤسسة يؤثر على النطاقات الفرعية التي تضيفها بعد التغيير.

لعرض تعليمات سجل `A` في لوحة التحكم، اضبط `_APP_DOMAIN_TARGET_A` على IPv4 العام لخادمك، واترك `_APP_DOMAIN_TARGET_CNAME` فارغًا إذا كنت تستخدم التوجيه المباشر إلى IP. اترك `_APP_DOMAIN_TARGET_AAAA` فارغًا إذا كان خادمك بلا IPv6 عام. أعد إنشاء خدمات Appwrite بعد تعديل ملف البيئة.

عند استخدام Let's Encrypt، اضبط `_APP_DOMAIN_TARGET_CAA=letsencrypt.org` حتى تعرض لوحة التحكم الجهة الصحيحة. إذا كان DNS يقيّد جهات الإصدار بسجلات CAA، أضف `0 issue "letsencrypt.org"` إلى السجل الأقرب الذي يطبَّق على النطاق. يمكن إضافة سجل عند `@` للسماح بإصدار شهادات للنطاق الأساسي ونطاقاته الفرعية التي ترثه، أو إضافة سجل باسم النطاق الفرعي لتخصيص الإذن له. [إعداد CAA في Let’s Encrypt](https://letsencrypt.org/docs/caa/)

إذا كان Nginx وCertbot على مضيف Docker يديران شهادة نطاق المشروع، مرّر `/v1` إلى خدمة Appwrite و`/v1/realtime` إلى خدمة Realtime مع الاحتفاظ باسم المضيف. بعد إصدار الشهادة، شغّل `sudo sh docker/console-domain/sync-project-certificate.sh api.example.com` لنقل الشهادة العامة إلى Appwrite وتحديث حالة التحقق من شاشة نطاقات المشروع. شغّل السكربت من `deploy-hook` الخاص بالنطاق بعد كل تجديد، وأعد تحميل Nginx ليقرأ الشهادة الجديدة. [خطافات تجديد Certbot](https://eff-certbot.readthedocs.io/en/stable/using.html#renewing-certificates)

### فتح لوحة التحكم عبر نطاق مع Nginx خارجي

1. وجّه سجل `A` للنطاق إلى عنوان الخادم العام. أضف في Nginx مضيفًا باسم النطاق على المنفذ 80، ووجّه المسار `/.well-known/acme-challenge/` إلى مجلد التحقق إذا كنت تستخدم Certbot بوضع `webroot`. [التحقق عبر Webroot في Certbot](https://eff-certbot.readthedocs.io/en/stable/using.html#webroot)
2. أصدر شهادة للنطاق واستخدمها في مضيف HTTPS على المنفذ 443. مرّر المسار `/v1/realtime` إلى خدمة Realtime مع ترويسات ترقية WebSocket، ومرّر باقي `/v1` إلى Appwrite ومسارات الويب إلى لوحة التحكم. مرّر اسم المضيف وبروتوكول الطلب الأصلي إلى الخدمات.
3. اضبط `_APP_CONSOLE_URL=https://console.example.com` في خدمتي Appwrite وRealtime على عنوان اللوحة الفعلي. تستخدمه الخدمتان لقبول طلبات المتصفح من النطاق عند تسجيل الدخول والوصول إلى المشروع.
4. وجّه طلبات HTTP إلى HTTPS مع إبقاء مسار التحقق متاحًا على المنفذ 80. اضبط التجديد الدوري للشهادة وإعادة تحميل Nginx بعد التجديد، ثم جرّب فتح اللوحة وتسجيل الدخول من النطاق.

إذا أردت فتح مشروع محدّد من نطاقه الفرعي، اضبط `_APP_CONSOLE_WEB_ALIASES` في خدمتي Appwrite وRealtime على اسم النطاق الكامل، مثل `project.example.com`. استخدم فقط أسماء المضيفين التي تخدم لوحة التحكم فعلاً. في مضيف Nginx الخاص بالنطاق، وجّه `/` و`/console` إلى المسار النسبي `/projects/PROJECT_ID/overview`، ومرّر بقية مسارات اللوحة إلى واجهة Appwrite. أبقِ توجيه `/v1` و`/v1/realtime` إلى خدمتيهما حتى تعمل اللوحة وواجهات API على النطاق الفرعي نفسه.

### إدارة HTTPS من إعدادات نطاق المؤسسة

جهّز Nginx وCertbot على مضيف Docker مرة واحدة، واترك منفذي 80 و443 لـ Nginx. احتفظ بعنوان تثبيت اللوحة الأولي للوصول إلى الإعدادات عند تبديل النطاق. إذا كان العنوان الأولي هو IP عام بشهادة مخصصة، عيّن مضيف HTTPS الخاص به كمضيف Nginx الافتراضي باستخدام `listen 443 ssl default_server`. اربط منافذ الخدمات على loopback فقط، مثلاً `127.0.0.1:3001:3000` للوحة، و`127.0.0.1:9501:80` لخادم Appwrite، و`127.0.0.1:9502:80` لـ Realtime. إذا استخدمت Traefik للتهيئة الأولية، انشره على منفذ محلي مختلف عن منافذ Nginx العامة.

1. ضع `_APP_CONSOLE_DOMAIN_TEAM` في ملف البيئة على معرّف المؤسسة التي تدير عنوان اللوحة، ثم أعد إنشاء خدمتي `appwrite` و`appwrite-realtime` من ملفات Compose المحدّثة. يتحكّم مالك هذه المؤسسة في عنوان اللوحة.
2. ثبّت `docker/console-domain/reconcile.py` تحت `/usr/local/lib/appwrite-console-domain/` وثبّت ملفي الخدمة والموقت من المجلد نفسه تحت `/etc/systemd/system/`. عرّف مسار تخزين الإعدادات الفعلي من `docker inspect appwrite` عبر السطر التالي.

   ```bash
   docker inspect appwrite --format '{{range .Mounts}}{{if eq .Destination "/storage/config"}}{{.Source}}{{end}}{{end}}'
   ```

3. أنشئ `/etc/appwrite-console-domain.conf` واضبط القيم التالية بحسب خادمك، ثم شغّل الموقت.

   ```ini
   APPWRITE_DOMAIN_STATE_DIR=/var/lib/docker/volumes/appwrite_appwrite-config/_data
   APPWRITE_DOMAIN_EMAIL=admin@example.com
   APPWRITE_DOMAIN_CERTBOT=/usr/bin/certbot
   APPWRITE_DOMAIN_WEBROOT=/var/www/appwrite-acme
   APPWRITE_DOMAIN_CONSOLE_PORT=3001
   APPWRITE_DOMAIN_API_PORT=9501
   APPWRITE_DOMAIN_REALTIME_PORT=9502
   ```

   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now appwrite-console-domain.timer
   ```

4. وجّه نطاق المؤسسة إلى الخادم وأضف سجل TXT الذي يظهر في **المؤسسة ← النطاقات**. اضغط **تحقّق** ثم **تفعيل HTTPS للوحة**. تعرض اللوحة حالة الطلب، وتتولى الخدمة إصدار الشهادة وتجديدها وتحديث Nginx. يمكن إيقاف HTTPS من الصفحة نفسها قبل تغيير النطاق.

## 4. إرسال البريد من Gmail الشخصي

1. فعّل التحقّق بخطوتين في حساب Google وأنشئ [كلمة مرور للتطبيق](https://myaccount.google.com/apppasswords).
2. في مشروعك افتح **المراسلة ← المزوّدون ← إضافة مزوّد ← البريد الإلكتروني ← Gmail**.
3. أدخل عنوان Gmail وكلمة مرور التطبيق ثم احفظ. يجهّز الخيار SMTP على `smtp.gmail.com:465` باستخدام TLS ويستخدم عنوان Gmail نفسه في حقل المرسل. يحتاج الخادم إلى اتصال صادر بالمنفذ 465. [كلمات مرور التطبيقات في Google](https://support.google.com/accounts/answer/185833) · [إعداد SMTP في Gmail](https://developers.google.com/workspace/gmail/imap/imap-smtp)
4. أضف مستلمًا لديه عنوان بريد، وأنشئ رسالة من **المراسلة ← الرسائل** عبر قناة البريد الإلكتروني. راقب حالة الرسالة بعد إرسالها.

### إرسال رموز تسجيل الدخول من Gmail

1. من **إعدادات المشروع ← SMTP** فعّل SMTP المخصّص. أدخل `smtp.gmail.com` والمنفذ `465` واختر `SSL`. استخدم عنوان Gmail في اسم المستخدم وعنوان المرسل، وأدخل كلمة مرور التطبيق في حقل كلمة مرور SMTP.
2. من **المصادقة ← الإعدادات** فعّل **Email OTP**. في تطبيقك استدعِ `createEmailToken` لإرسال الرمز، ثم مرّر `token.$id` والرمز الذي أدخله المستخدم إلى `createSession`.
3. تأكد من أن خدمة Docker `appwrite-worker-mails` تعمل. إعداد SMTP المخصّص في المشروع يحدد مرسل رسائل المصادقة ويمكن استخدامه لإرسال رمز تسجيل الدخول حتى إذا كان `_APP_SMTP_HOST` العام فارغًا.

### اختيار مزوّد الإرسال الافتراضي

من **المراسلة ← المزوّدون ← المزوّد ← الإعدادات ← مزوّد الإرسال الافتراضي** اضغط **تعيين كافتراضي** بعد تفعيل المزوّد. يدعم المشروع مزوّدًا افتراضيًا للبريد وآخر لـ SMS. يستخدم Appwrite الاختيار لرموز تسجيل الدخول بالبريد أو الهاتف ولرسائل المراسلة التي لم يُعيَّن مزوّد لمستلميها.

إذا غيّرت بيانات المزوّد، اضغط **تحديث بيانات المزوّد للمصادقة** لاعتمادها لرموز الدخول. يعيد **إلغاء التعيين الافتراضي** استخدام إعداد الإرسال السابق للقناة. إذا عطّلت المزوّد المختار، عيّن مزوّدًا آخر أو ألغِ التعيين حتى يستأنف النظام الإرسال الافتراضي.

## 5. ربط واتساب الشخصي

شغّل خدمة واتساب ويب على خادم Docker نفسه بعد تشغيل Appwrite. تنضم إلى شبكة `appwrite` وتحفظ جلسة الجهاز المرتبط في وحدة تخزين Docker. يحدد مدير الخادم المشروع الذي يستخدم جلسة واتساب.

```bash
umask 077
config_dir="$HOME/.config/appwrite-fork"

if [ ! -e "$config_dir/whatsapp.env" ]; then
  printf 'WHATSAPP_SEND_TOKEN=%s\n' "$(openssl rand -hex 32)" \
    > "$config_dir/whatsapp.env"
fi

read -r -p 'Appwrite project ID: ' whatsapp_project_id
whatsapp_token="$(sed -n 's/^WHATSAPP_SEND_TOKEN=//p' "$config_dir/whatsapp.env")"

# Run once per installation. If both settings already exist, edit them in place.
printf '\n_APP_WHATSAPP_WEB_PROJECT_ID=%s\n_APP_WHATSAPP_WEB_TOKEN=%s\n' \
  "$whatsapp_project_id" "$whatsapp_token" >> "$config_dir/appwrite.env"
unset whatsapp_token

docker compose --env-file "$config_dir/whatsapp.env" \
  -f apps/whatsapp-web/compose.yml up -d --build
aw up -d --wait appwrite
```

1. في المشروع المحدد افتح **المراسلة ← المزوّدون ← إضافة مزوّد ← SMS ← WhatsApp Web** واضغط **إنشاء QR**.
2. في واتساب على هاتفك اختر **الأجهزة المرتبطة ← ربط جهاز** وامسح الرمز. يفعّل Appwrite المزوّد بعد تأكيد الربط. [الأجهزة المرتبطة في واتساب](https://faq.whatsapp.com/378279804439436/)
3. أنشئ هدفًا من نوع SMS للمستخدم برقم دولي يبدأ بـ `+` واختر مزوّد WhatsApp Web للهدف. بعدها أنشئ رسالة عبر قناة SMS داخل Appwrite. تصل الرسالة النصية إلى محادثة واتساب.

يعمل هذا الربط عبر واجهة واتساب ويب، وقد يحتاج إلى إعادة الربط أو إلى تحديث الخدمة إذا تغيّرت الواجهة. عند ظهور حالة إرسال غير مؤكدة، راجع المحادثة قبل إرسال نسخة ثانية. [تفاصيل خدمة الربط](../apps/whatsapp-web/README.md)

### استخدام واتساب لرمز الدخول OTP

اضبط `_APP_WHATSAPP_WEB_PHONE_AUTH=enabled` في ملف بيئة Appwrite، ثم أعد تشغيل حاويتَي API وعامل المراسلة حتى يقرآ الإعداد. في تثبيت هذا الدليل استخدم `aw up -d --wait appwrite appwrite-worker`. إذا كنت تستخدم عمّالًا منفصلين، أعد تشغيل `appwrite-worker-messaging` أيضًا.

في المشروع المحدد بـ `_APP_WHATSAPP_WEB_PROJECT_ID`، فعّل تسجيل الدخول بالهاتف من إعدادات **Auth**، واربط واتساب ويب وتحقّق أن المزوّد **مفعّل**. يستخدم التطبيق مسار Appwrite المعتاد لإرسال الرمز والتحقق منه.

```ts
import { Account, Client, ID } from 'appwrite'

const client = new Client()
  .setEndpoint('https://SERVER_IP/v1')
  .setProject('PROJECT_ID')
const account = new Account(client)

const token = await account.createPhoneToken({
  userId: ID.unique(),
  phone: phoneNumber,
})

// Submit the code received on WhatsApp from your login form.
await account.createSession({ tokenId: token.$id, secret: codeFromTheUser })
```

أدخل رقم الهاتف بالصيغة الدولية. تُنشأ الجلسة بعد قبول الرمز، وتبقى أرقام الاختبار في إعدادات Auth محاكاةً محلية لهذا المسار. [توثيق تسجيل الدخول بالهاتف](https://appwrite.io/docs/products/auth/phone-sms)

### تخصيص رسالة رمز تسجيل الدخول

افتح **المصادقة ← القوالب**. اختر **قوالب البريد ← رمز تسجيل الدخول بالبريد** لتعديل العنوان والنص، أو **قالب رمز الهاتف** لتعديل الرسالة التي تصل عبر SMS أو واتساب ويب. احفظ القالب للغة التي يطلبها تطبيقك عبر `X-Appwrite-Locale` أو `client.setLocale()`.

اترك `{{otp}}` داخل نص الرسالة حتى يستبدله Appwrite بالرمز. وتقدر تستخدم `{{project}}` لإضافة اسم المشروع، مثل «رمز تسجيل الدخول إلى {{project}} هو {{otp}}». لتعديل قالب البريد فعّل SMTP للمشروع أو عيّن مزوّد بريد افتراضيًّا في المراسلة.

## 6. تحديث الكود وتشخيص المشاكل

بعد تعديل ملفات الخادم أو لوحة التحكم، أعد بناء الصور ثم أعد تشغيل الخدمات. تحتفظ Compose بوحدات التخزين الموجودة عند إعادة إنشاء الحاويات.

```bash
aw build appwrite appwrite-console
aw up -d --wait --wait-timeout 300
aw logs --tail 100 appwrite appwrite-console appwrite-worker
```

| المشكلة | ما تتحقّق منه |
| --- | --- |
| تظهر صفحة فارغة أو تختفي الإضافات | نفّذ `aw images` وتحقّق أن صورتي الخادم والواجهة تحملان اسم `appwrite-fork`. افتح اللوحة من نفس عنوان API وأعد تحميل الصفحة. |
| Gmail يرفض تسجيل الدخول | راجع عنوان Gmail وكلمة مرور التطبيق والاتصال الصادر بالمنفذ 465. |
| رمز واتساب غائب | تحقّق من تشغيل خدمة `whatsapp-web` واتصالها بشبكة `appwrite`، ثم افتح إعدادات المزوّد واضغط زر التحقّق. |
| رسالة واتساب لا تصل | تحقّق من حالة ربط الهاتف، وتفعيل المزوّد، ورقم الهدف بالصيغة الدولية. راجع تفاصيل الرسالة وسجل العامل `appwrite-worker`. |

## دعم العملاء تحت Build

من **Build ← دعم العملاء** أنشئ مراكز بأسماء مثل الدعم الفني والفوترة. شارك رابط **فتح صفحة دعم العملاء** من موقعك. المستخدم يسجّل دخوله بحساب المشروع بكلمة المرور أو برمز البريد أو الهاتف، حسب الطرق المفعّلة في Auth، ثم يختار المركز ويرسل رسالته. إذا تستخدم واجهة خاصة في موقعك، تقدر تستدعي واجهات `/v1/support` من جلسة Appwrite للمستخدم أو من JWT مرتبط بها بعد تسجيل موقعك ضمن منصّات المشروع.

من **دعم العملاء ← حسابات الكول سنتر** ينشئ مالك المشروع أو أدمن المؤسسة حساب الموظف ويحدد اسمه ومركزه وبريده أو رقم هاتفه. استخدم بريدًا أو رقمًا غير مرتبط بحساب سابق في المشروع. شارك رابط **فتح رابط دخول الموظفين** مع فريقك. الموظف يدخل برمز لمرة واحدة عن طريق البريد أو الهاتف حسب الإعدادات المفعّلة في Auth. يقدر يشوف محادثات مركزه، يرد باسمه، ويبدأ مكالمة صوتية أو فيديو بعد موافقة العميل. إذا عطّلت الموظف، تنتهي جلساته وتعود محادثاته للطابور.

تحتاج صفحة الدعم إلى HTTPS لاستخدام أجهزة الصوت والفيديو. يستخدم WebRTC الاتصال المباشر عندما تسمح الشبكة بذلك. لتمرير المكالمات عبر الشبكات التي تحجب الاتصال المباشر، اضبط القيم التالية في ملف بيئة Appwrite وأعد إنشاء حاوية API. يستخدم خادم coturn الخيار `use-auth-secret` بنفس السر، وتُصدر واجهة الدعم بيانات TURN مؤقتة لحسابات المشروع.

```dotenv
_APP_SUPPORT_STUN_URL=stun:stun.l.google.com:19302
_APP_SUPPORT_TURN_URL=turns:turn.example.com:5349
_APP_SUPPORT_TURN_SECRET=replace-with-your-coturn-shared-secret
```
