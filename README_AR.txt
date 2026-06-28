# AhmadSoft Debt Book - Capacitor SQLite

هذه حزمة مشروع جاهزة لفكرة تحويل دفتر الديون إلى APK باستخدام Capacitor و SQLite.

## الملفات المهمة
- index.html: الواجهة
- src/main.js: منطق البرنامج مع SQLite
- src/style.css: التنسيق
- schema.sql: قاعدة البيانات
- package.json: الحزم المطلوبة
- capacitor.config.ts: إعدادات التطبيق

## أوامر البناء عند المطور أو منصة Cloud Build
npm install
npm run build
npx cap add android
npx cap sync android

بعدها يتم بناء APK من مجلد android.

## ملاحظة
هذه الحزمة لا تحتوي node_modules ولا ملف APK.
هي مشروع مصدر Source Code يرفعه المطور أو منصة البناء السحابي.
