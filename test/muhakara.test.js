/**
 * 🔱 MUSASHI BOT · test/muhakara.test.js
 * اختبار مستخرجات أمر البحث عن التطبيقات المهكرة (ترايد مود) دون شبكة.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { parseSearchResults, parsePostDetails } from "../modules/search/muhakara.js";

const SEARCH_HTML = `
<div class="flex flex-wrap">
<div class="xl:w-2/12">
<div class="post-item bg-white rounded-[18px]" onclick="window.location.href = 'https://traidsmod.com/secure-vpn/'">
<div class="post-content block">
<div class="relative">
<img src="https://traidsmod.com/wp-content/uploads/2024/11/Secure-VPN.webp" alt="تحميل تطبيق Secure VPN مهكرة" width="122px">
</div>
<div class="content text-center my-5">
<h3 class="font-semibold">
<a href="https://traidsmod.com/secure-vpn/" class="text-gray-800">Secure VPN مهكرة</a>
</h3>
<p>أدوات مساعدة</p>
</div>
</div>
<ul>
<li><span class="text-xs">v.4.3.11</span></li>
<li><span class="text-xs">12 MB</span></li>
</ul>
</div>
</div>
<div class="xl:w-2/12">
<div class="post-item bg-white rounded-[18px]" onclick="window.location.href = 'https://traidsmod.com/category/apps/vpn/'">
<h3><a href="https://traidsmod.com/category/apps/vpn/">قسم</a></h3>
</div>
</div>
</div>`;

const POST_HTML = `
<meta property="og:title" content="تحميل تطبيق Secure VPN مهكرة مدفوع 2026 للاندرويد APK مجاناً" />
<meta property="og:image" content="https://traidsmod.com/wp-content/uploads/2024/11/Secure-VPN.webp" />
<table>
<tr><th>اسم التطبيق</th><td>Secure VPN مهكرة</td></tr>
<tr><th>النسخة</th><td>4.3.11</td></tr>
<tr><th>الحجم</th><td>12 MB</td></tr>
<tr><th>المطور</th><td>غير معروف</td></tr>
</table>
<a href="https://traidsmod.com/secure-vpn/download">تحميل</a>`;

const DOWNLOAD_HTML = `
<a href="https://traidsmod.com/secure-vpn/get/?urls=https%3A%2F%2Fapp.apkg2a.com%2FSecure%20VPN%20v4.3.9%20%28Premium%29.apk">تحميل مباشر</a>`;

test("parseSearchResults يستخرج بطاقات التطبيقات ويتجاهل الأقسام", () => {
  const items = parseSearchResults(SEARCH_HTML, "https://traidsmod.com");
  assert.equal(items.length, 1);
  const item = items[0];
  assert.equal(item.url, "https://traidsmod.com/secure-vpn/");
  assert.equal(item.title, "Secure VPN مهكرة");
  assert.equal(item.icon, "https://traidsmod.com/wp-content/uploads/2024/11/Secure-VPN.webp");
  assert.equal(item.version, "4.3.11");
  assert.equal(item.size, "12 MB");
});

test("parsePostDetails يستخرج بيانات التطبيق من جدول التفاصيل", () => {
  const details = parsePostDetails(POST_HTML, "https://traidsmod.com");
  assert.equal(details.name, "Secure VPN مهكرة");
  assert.equal(details.version, "4.3.11");
  assert.equal(details.size, "12 MB");
  assert.equal(details.developer, "غير معروف");
  assert.equal(details.icon, "https://traidsmod.com/wp-content/uploads/2024/11/Secure-VPN.webp");
});

test("parsePostDetails يستخرج رابط APK من صفحة التحميل", () => {
  const details = parsePostDetails(DOWNLOAD_HTML, "https://traidsmod.com");
  assert.equal(details.directUrl, "https://app.apkg2a.com/Secure VPN v4.3.9 (Premium).apk");
});

test("parsePostDetails يتعامل مع HTML فارغ دون انهيار", () => {
  const details = parsePostDetails("", "https://traidsmod.com");
  assert.equal(details.directUrl, "");
  assert.equal(details.name, "");
});
