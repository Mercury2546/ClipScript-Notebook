# คู่มือ Deploy ClipScript Notebook (Vercel + Railway/Render + Neon)

## 1. สร้างฐานข้อมูลฟรี (Neon / Supabase)
1. สมัครฟรีที่ [neon.tech](https://neon.tech) (หรือ Supabase) แล้วสร้างโปรเจกต์ใหม่
2. คัดลอก **Connection String (`DATABASE_URL`)** เก็บไว้ (เช่น `postgresql://user:pass@ep-xxx.neon.tech/neondb?sslmode=require`)

## 2. Deploy Backend (Railway หรือ Render)
1. Push โฟลเดอร์ `clipscript_web` ขึ้น GitHub
2. ไปที่ **Render** (มี `render.yaml` พร้อมให้ใช้แล้ว) หรือ **Railway** > เลือก Repo > ตั้ง Root Directory เป็น `backend` (ใช้ `Dockerfile`)
3. ใส่ Environment Variables:
   - `GEMINI_API_KEY` = คีย์ Gemini ของคุณ
   - `DATABASE_URL` = Connection String จาก Neon/Supabase
   - `CORS_ORIGINS` = `https://your-app.vercel.app` (ใส่หลังจาก Deploy Vercel เสร็จ)
4. คัดลอก URL ของ Backend ที่ได้ (เช่น `https://clipscript-backend.onrender.com`)

## 3. Deploy Frontend บน Vercel
1. ไปที่ [vercel.com](https://vercel.com) > **Add New Project** > เลือก Repo เดียวกัน
2. ตั้ง **Root Directory** เป็น `frontend`
3. เพิ่ม Environment Variable 1 ตัว:
   - `BACKEND_URL` = URL ของ Backend จากข้อ 2 (เช่น `https://clipscript-backend.onrender.com`)
4. กด **Deploy** แล้วเปิดใช้งานจากที่ไหนก็ได้บนโลกเลยครับ!
