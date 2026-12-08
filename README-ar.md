# Smart Home Dashboard — نسخة الويب للاستضافة المجانية و Google AI Studio

دي نسخة الويب الكاملة من مشروع **Smart Home Dashboard** — بتشتغل مباشرة في البراوزر وبتتصل **لايف** بالـESP32 اللي شغّال على `wokwi.com` عبر **MQTT over WebSockets (`wss://test.mosquitto.org:8081`)**، وكمان فيها **وضع محاكاة مدمج** عشان الموقع يفضل شغّال حتى لو Wokwi مقفول.

## ليه النسخة دي مختلفة عن Docker Stack؟
- **Google AI Studio Build** و**الاستضافات المجانية** (Vercel / Netlify / Cloudflare Pages / GitHub Pages) بيشغّلوا تطبيقات ويب (React/Vite/HTML)، ومش بيشغّلوا `docker-compose.yml` (Mosquitto TCP / InfluxDB / Grafana).
- فبدل السيرفر المحلي، المتصفح نفسه بيتصل بالبروكر عبر **WSS (بورت 8081)**، والـESP32 في Wokwi بيتصل بنفس البروكر عبر **TCP (بورت 1883)** — وبيكلموا بعض لحظيًا مجانًا 100%!

```
Wokwi ESP32 (wokwi.com)
    ↕  MQTT TCP :1883
test.mosquitto.org  (أو HiveMQ Cloud مجاني)
    ↕  MQTT WebSockets (WSS :8081)
تطبيق الويب (Google AI Studio / Cloud Run / Netlify / Vercel / GitHub Pages)
```

---

## طرق التشغيل والرفع المجاني (اختار أسهل واحدة)

### الطريقة 1: على Google AI Studio (Build + Deploy)
1. افتح **Google AI Studio → Build** (`https://aistudio.google.com/apps`).
2. ارفع المشروع كـ**ZIP** (`smart-home-ai-studio.zip`) أو اربطه بـGitHub repo بعد ما ترفع مجلد `smart-home-ai-studio/` — أو الصق محتوى ملف `AI-STUDIO-PROMPT.md`.
3. شوف المعاينة لايف في AI Studio، ودوس **Deploy app** لرفعه مباشرة على Google Cloud Run (معاه `Dockerfile` و`nginx.conf` جاهزين على بورت `8080`).

### الطريقة 2: استضافة مجانية فورية في 10 ثواني (بدون أي حساب مطوّر) — Netlify Drop
1. خد الملف الواحد الجاهز **`smart-home-standalone.html`** وسمّيه `index.html` جوه أي فولدر فاضي.
2. افتح `https://app.netlify.com/drop` واسحب الفولدر عليه.
3. هتاخد رابط HTTPS مجاني شغّال فورًا!

### الطريقة 3: Vercel / Cloudflare Pages / GitHub Pages (مجاني 100%)
1. ارفع فولدر `smart-home-ai-studio/` على GitHub.
2. اربطه بـ**Vercel** أو **Cloudflare Pages** — الإعدادات أوتوماتيك (`Build command: npm run build`، `Output directory: dist`).

---

## إزاي توصّل الموقع بالـESP32 في Wokwi لايف؟
1. افتح الموقع اللي رفعته وادخل على تاب **"إعدادات البروكر والـPrefix"** واختار `MQTT_PREFIX` خاص بيك (أو دوس *"توليد Prefix عشوائي آمن"*) ثم **حفظ**.
2. ادخل على تاب **"ملفات Wokwi جاهزة للنسخ (6 ملفات)"** — هتلاقي ملف `config.h` متحدّث تلقائيًا بالـprefix بتاعك!
3. افتح `https://wokwi.com/projects/new/esp32` والصق الـ6 ملفات ودوس **Start**.
4. ارجع للموقع وخليه على وضع **"اتصال حي بـWokwi"** — خلال ثواني هتلاقي الـLCD والقراءات والجرافات شغّالين لايف، وأي زرار تدوسه في الموقع هينفّذ فورًا على الـESP32 في Wokwi!

---

## التشغيل المحلي للتطوير
```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # يطلع مجلد dist/ الجاهز للنشر
```
