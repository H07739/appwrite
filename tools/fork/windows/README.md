# Freesfox Appwrite على Windows 11 x64

يشغّل المثبّت نسخة Freesfox من Appwrite على جهازك في بيئة WSL 2 مستقلة باسم `Freesfox-Appwrite`. يحفظ البيانات في مساحة WSL الخاصة بحساب ويندوز الحالي. تفتح اللوحة على `http://localhost:8080/console` وتبقى منافذها محلية.

## استخدام المثبّت

- افتح `Freesfox-Appwrite-Windows-x64.exe` مرتين بالنقر لتشغيله. النسخة الصغيرة تنزّل Ubuntu وتثبّت الاعتماديات وتبني Appwrite أول مرة. تحتاج اتصالًا بالإنترنت في هذه الخطوة.
- يحتوي المثبّت المسمّى `Freesfox-Appwrite-Windows-x64-Offline.exe` على Ubuntu وملفات المشروع وصور Appwrite المثبتة مسبقًا وملف تثبيت Microsoft WSL. تستخدم هذه النسخة الصور الموجودة داخل الملف للتثبيت الأول دون سحبها من الإنترنت.
- إذا طلب Windows صلاحية المسؤول لتفعيل WSL 2، وافق. إذا طلب إعادة التشغيل، أعد تشغيل Windows ثم افتح الملف نفسه. يحتاج WSL 2 إلى تفعيل المحاكاة الافتراضية في الجهاز.
- بعد إكمال الإعداد، يفتح الزر نفسه النسخة المخزنة محليًا. أنشئ حساب مسؤولك الأول عند فتح اللوحة. الخدمات التي تتصل بمزوّد خارجي، مثل البريد أو واتساب، تحتاج اتصالًا بخدمتها.

من PowerShell، وإنت داخل مجلد الملف:

```powershell
.\Freesfox-Appwrite-Windows-x64.exe status
.\Freesfox-Appwrite-Windows-x64.exe stop
.\Freesfox-Appwrite-Windows-x64.exe start
```

أمر الإيقاف يوقف الحاويات وبيئة WSL المخصصة ويحافظ على البيانات. استخدم `setup-wsl` لبدء خطوة تفعيل WSL إذا كانت ميزات Windows المطلوبة معطلة.

## بناء الملف في Linux

لبناء الملف الصغير، استخدم Go من هذا المجلد:

```bash
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath \
  -ldflags="-s -w -X main.revision=$(git rev-parse HEAD)" \
  -o Freesfox-Appwrite-Windows-x64.exe .
```

لبناء ملف التثبيت بدون إنترنت، استعمل نسخة Git نظيفة وDocker Compose. ضع ملف Microsoft الرسمي الخاص بـ WSL x64 باسم `wsl-x64.msi` في مجلد تجهيز الحزمة، ثم نفّذ:

```bash
./build-offline.sh /path/to/clean-appwrite /path/to/work /path/to/Freesfox-Appwrite-Windows-x64-Offline.exe
```

تُبنى الصور من الشيفرة المسجّلة في Git. ينشئ المثبّت مفاتيح التشفير وكلمات مرور الخدمات داخل بيئة Windows عند الإعداد. يستعمل البناء صورًا من نسخة المشروع النظيفة، ويفحص المثبّت توقيع ملف WSL قبل تثبيته.

[تثبيت WSL من Microsoft](https://learn.microsoft.com/en-us/windows/wsl/install/) · [تثبيت خادم Appwrite](https://appwrite.io/docs/advanced/self-hosting/installation)
