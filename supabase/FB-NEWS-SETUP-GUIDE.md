# คู่มือเชื่อมต่อแถบข่าวสาร Facebook โดย "น้อง Genome" (Real-time)

ระบบนี้เชื่อมต่อเพจ Facebook ของ **The AC Lab** (`https://www.facebook.com/profile.php?id=61596337405692`) เข้ากับ **Supabase + Gemini AI (น้อง Genome)** โดยอัตโนมัติ:
- คัดกรองเฉพาะโพสต์ข่าว/กิจกรรม/งานวิจัย/รางวัล (ตัดโพสต์ที่ไม่ใช่ข่าวหรือแฮชแท็กรกๆ ออก)
- สรุปพาดหัว + เนื้อหาย่อ **2 ภาษา (ไทย–อังกฤษ)** อัตโนมัติ
- ดูดภาพโพสต์มาเก็บถาวรใน **Supabase Storage (`aclab-fb-news`)** เพื่อให้รูปไม่แตกเมื่อลิงก์ Facebook หมดอายุ
- อัปเดตทั้งแถบข่าวสารหน้าแรก และฐานความรู้ของ **น้อง Genome** ในแชททันที

---

## ขั้นที่ 1: สร้างตารางฐานข้อมูล & ที่เก็บรูปบน Supabase (ทำครั้งเดียว)

1. เปิด **Supabase Dashboard** → เมนูซ้ายเลือก **SQL Editor** → กด **New query**
2. ก๊อปปี้โค้ดทั้งหมดจากไฟล์ `supabase/migrations/20261128_aclab_fb_news.sql` มาวาง
3. กดปุ่ม **Run** (ต้องขึ้น `Success`)

---

## ขั้นที่ 2: ขอ Facebook Page Access Token (แบบถาวร ไม่หมดอายุ)

> ทำโดยบัญชี Facebook ที่เป็น **Admin** ของเพจ `61596337405692` เท่านั้น

1. เข้า https://developers.facebook.com/apps/ → กด **Create App** → เลือกประเภท **Other → Business** → ตั้งชื่อ เช่น `The AC Lab Website`
2. เปิดเครื่องมือ **Graph API Explorer**: https://developers.facebook.com/tools/explorer/
3. ด้านขวาเลือก:
   - **Meta App:** แอป `The AC Lab Website` ที่เพิ่งสร้าง
   - **User or Page:** เลือก **Get User Access Token**
   - **Permissions:** เพิ่มสิทธิ์ 2 ตัว:
     - `pages_read_engagement`
     - `pages_show_list`
   - กด **Generate Access Token** แล้วกดอนุญาตเพจของแล็บ
4. **แปลงเป็น Token ระยะยาว (ทำ 2 คลิกเพื่อให้ไม่หมดอายุ):**
   - เปิด **Access Token Debugger**: https://developers.facebook.com/tools/debug/accesstoken/
   - วาง User Access Token จากข้อ 3 → กด **Debug** → กดปุ่มสีน้ำเงินล่างสุด **Extend Access Token** (จะได้ Long-Lived User Token)
5. กลับไปที่ **Graph API Explorer**:
   - วาง Long-Lived User Token ลงในช่อง **Access Token**
   - พิมพ์ช่อง URL ด้านบนเป็น `me/accounts?fields=id,name,access_token` แล้วกด **Submit**
   - ในผลลัพธ์ JSON ของเพจ The AC Lab คุณจะได้ค่า 2 อย่าง:
     - **`id`** → คือ `FB_PAGE_ID` (เช็กว่าตรงกับ `61596337405692` หรือเป็น ID ที่ Meta แสดง ให้ใช้ค่า `id` จากตรงนี้เลย!)
     - **`access_token`** → คือ **Never-Expiring Page Access Token** (`FB_PAGE_ACCESS_TOKEN`) *(ตรวจใน Access Token Debugger จะขึ้น `Expires: Never`)*

---

## ขั้นที่ 3: ใส่ Secrets และ Deploy Edge Function บน Supabase

1. ไปที่ **Supabase Dashboard → Edge Functions → Secrets** แล้วเพิ่มค่าต่อไปนี้:
   - `FB_PAGE_ID` = ค่า `id` ของเพจที่ได้จากขั้นที่ 2 (เช่น `61596337405692`)
   - `FB_PAGE_ACCESS_TOKEN` = ค่า `access_token` ของเพจจากขั้นที่ 2
   - `FB_WEBHOOK_VERIFY_TOKEN` = `aclab_genome_news_2026` *(ตั้งเป็นอะไรก็ได้ ถ้าจะใช้ Webhook)*
   - *(ส่วน `GEMINI_API_KEY` มีอยู่แล้วจากน้อง Genome ไม่ต้องเพิ่มซ้ำ)*

2. สร้าง Edge Function ใหม่:
   - เมนู **Edge Functions → Deploy a new function → Via Editor**
   - ตั้งชื่อฟังก์ชันว่า **`fb-news-sync`** *(สะกดตรงตัว ไม่มีขีดท้าย)*
   - ก๊อปปี้โค้ดทั้งหมดจากไฟล์ `supabase/functions/fb-news-sync/index.ts` มาวาง → กด **Deploy**
   - ไปที่แท็บ **Settings** ของ `fb-news-sync` → **ปิด (Turn OFF) "Verify JWT"** → กด **Save**

3. *(แนะนำ)* อัปเดตฟังก์ชัน **`nong-genome-`** เดิมด้วยโค้ดล่าสุดจาก `supabase/functions/nong-genome/index.ts` เพื่อให้น้อง Genome ในแชทรู้ข่าวจากเพจ Facebook ล่าสุดด้วย

---

## ขั้นที่ 4: ทดสอบดึงข่าวครั้งแรก!

เปิดลิงก์นี้บนเบราว์เซอร์ (1 ครั้ง):
```
https://nmzwvxdegtfartbhoixx.supabase.co/functions/v1/fb-news-sync?action=sync
```
หากสำเร็จจะเห็นผลลัพธ์ JSON เช่น:
```json
{ "ok": true, "configured": true, "fetched": 12, "processed": 12, "skipped": 0 }
```
แล้วลองรีเฟรชหน้าแรก `https://theaclab.in.th` — แถบข่าวสารคัดสรรโดย **น้อง Genome** จะขึ้นพร้อมรูปภาพ พาดหัว และสรุป 2 ภาษาทันที!

---

## ขั้นที่ 5: อัปเดตแบบเรียลไทม์ (เลือกได้ 2 แบบ หรือใช้คู่กัน)

- **ทำงานอัตโนมัติทันทีโดยไม่ต้องตั้งค่าเพิ่ม:** หน้าเว็บจะสั่ง `fb-news-sync?auto=1` แบบเงียบๆ เบื้องหลังทุก 5 นาทีเมื่อมีผู้เข้าชมเว็บ (และอัปเดตสดทุก 3 นาที)
- **แบบ Real-time ทันทีในไม่กี่วินาที (Meta Webhook — ทางเลือกเสริม):**
  1. ใน Meta Developer App → เพิ่มผลิตภัณฑ์ **Webhooks** → เลือก Object **Page** → กด **Subscribe to this object**
  2. **Callback URL:** `https://nmzwvxdegtfartbhoixx.supabase.co/functions/v1/fb-news-sync`
  3. **Verify Token:** `aclab_genome_news_2026` (ตรงกับ `FB_WEBHOOK_VERIFY_TOKEN`)
  4. กด Subscribe ฟิลด์ **`feed`** → ต่อไปนี้พอโพสต์ลงเพจปุ๊บ น้อง Genome จะคัดและอัปขึ้นเว็บทันที!
