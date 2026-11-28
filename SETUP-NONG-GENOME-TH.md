# คู่มือเชื่อมต่อ **น้อง Genome (Nong Genome)** กับ Gemini API

หน้าผลงานวิจัย (`publication/`, `th/publications/`, `en/publications/`) ติดตั้ง UI และระบบค้นหาของ **น้อง Genome** เรียบร้อยแล้ว โดยระหว่างที่ยังไม่ใส่ Gemini API Key น้อง Genomeจะทำงานในโหมด **ค้นหาคลังแล็บอัตโนมัติ (Smart Lab Catalog Mode)** ให้ใช้งานได้ทันที

## 1. เชื่อมต่อ Gemini API (3 ขั้นตอน)

เพื่อความปลอดภัยของ API Key (ไม่เปิดเผยในโค้ดหน้าเว็บ) ให้ Deploy Supabase Edge Function ที่สร้างไว้ที่ `supabase/functions/nong-genome/index.ts` ไปยังโปรเจกต์ Supabase เดิม (`nmzwvxdegtfartbhoixx`):

```bash
# 1. ล็อกอินและเชื่อมโปรเจกต์ Supabase
supabase login
supabase link --project-ref nmzwvxdegtfartbhoixx

# 2. บันทึก Gemini API Key ลงใน Supabase Secrets (เก็บฝั่งเซิร์ฟเวอร์อย่างปลอดภัย)
supabase secrets set GEMINI_API_KEY="ใส่_GEMINI_API_KEY_ของคุณที่นี่"

# (ตัวเลือกเสริม) เปลี่ยนรุ่นโมเดลได้ ค่าเริ่มต้นคือ gemini-2.5-flash
# supabase secrets set GEMINI_MODEL="gemini-2.5-flash"

# 3. Deploy Edge Function
supabase functions deploy nong-genome --no-verify-jwt
```

เมื่อ Deploy เสร็จ หน้าเว็บจะเชื่อมต่อไปยัง `https://nmzwvxdegtfartbhoixx.supabase.co/functions/v1/nong-genome` อัตโนมัติ และป้ายสถานะในแชทจะเปลี่ยนเป็น **"เชื่อมต่อ Gemini AI แล้ว"**

## 2. เปลี่ยนโลโก้น้อง Genome

- โลโก้ปัจจุบันอยู่ที่ `assets/nong-genome-logo.svg`
- เมื่อคุณมีโลโก้น้อง Genomeแล้ว สามารถส่งไฟล์มาเปลี่ยนได้เลย หรือวางทับไฟล์และปรับชื่อไฟล์ที่บรรทัด `logo:` ใน `assets/nong-genome.js` (รองรับ `.png`, `.webp`, `.svg`)

## 3. การอัปเดตฐานข้อมูลเปเปอร์

- ไม่ต้องเทรนใหม่ทุกครั้งที่เพิ่มเปเปอร์! เมื่อบันทึกเปเปอร์ใหม่ผ่าน **Manager** ขึ้น Supabase (`aclab_cms_public_pages`) น้อง Genomeจะดึงข้อมูลเปเปอร์ล่าสุดมาใช้ตอบคำถามโดยอัตโนมัติ และอ้างอิงเฉพาะงานวิจัยที่มีอยู่จริงในคลังเท่านั้น
